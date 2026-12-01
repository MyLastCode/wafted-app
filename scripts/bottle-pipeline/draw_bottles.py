"""Draw wafted bottle illustrations from reference photos, in a loop.

For each fragrance: find a few reference photos, ask Claude to draw the bottle
as an SVG in the house style (the same flat 120x165 style as assets/bottles),
validate it, and record the result. Output goes to a review folder, never
straight into the app: look at the contact sheet, then copy the ones you like.

    pip install -r scripts/bottle-pipeline/requirements.txt
    set BRAVE_API_KEY=...         (image search; or drop photos in references/)
    # Claude credentials: ANTHROPIC_API_KEY, or `ant auth login`

    # See what would run and roughly what it costs, without calling anything:
    python scripts/bottle-pipeline/draw_bottles.py --catalog catalog.json --limit 20 --dry-run
    # Draw them (resumable: finished ones are skipped on the next run):
    python scripts/bottle-pipeline/draw_bottles.py --catalog catalog.json --limit 20
    # Build the review page:
    python scripts/bottle-pipeline/draw_bottles.py --sheet

Input: a JSON list of {"brand": ..., "name": ...} objects, or a CSV with
brand,name columns. Reference photos are only used to draw from: they're cached
locally (gitignored) and never shipped. Drawings are stylized, with wavy lines
instead of wordmarks, and no logos.
"""

from __future__ import annotations

import argparse
import base64
import csv
import html
import json
import os
import re
import sys
import threading
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
BOTTLES = REPO / "assets" / "bottles"
REFERENCES = HERE / "references"  # your own photos: references/<slug>.jpg (optional)
CACHE = HERE / ".cache" / "references"  # downloaded search results
OUT = HERE / "out"
MANIFEST = OUT / "manifest.json"

MODEL = "claude-opus-5-5"
# $ per million tokens (input, output, cache write, cache read). Update if prices change.
PRICES = {
    "claude-opus-5-5": (4.00, 20.00, 5.00, 0.20),
    "claude-sonnet-5-5": (2.00, 10.00, 2.50, 0.10),
}
# Rough per-bottle token use, for --dry-run estimates only.
EST_INPUT, EST_CACHED, EST_OUTPUT = 2_500, 9_000, 4_000

BRAVE_URL = "https://api.search.brave.com/res/v1/images/search"
EXAMPLES = ["dior-sauvage", "mfk-baccarat-rouge-540", "vr-spicebomb"]

ALLOWED_TAGS = {
    "svg", "defs", "linearGradient", "radialGradient", "stop", "clipPath",
    "g", "path", "rect", "circle", "ellipse", "line", "polygon", "polyline",
}
SVG_NS = "{http://www.w3.org/2000/svg}"
MAX_BYTES = 8_000


# ---------- names ----------

def slugify(text: str) -> str:
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def slug_for(brand: str, name: str) -> str:
    b, n = slugify(brand), slugify(name)
    # "Dior | Dior Homme" -> "dior-homme", not "dior-dior-homme".
    if n.startswith(b + "-"):
        n = n[len(b) + 1 :]
    return f"{b}-{n}"[:80]


@dataclass
class Fragrance:
    brand: str
    name: str

    @property
    def slug(self) -> str:
        return slug_for(self.brand, self.name)


def load_catalog(path: Path) -> list[Fragrance]:
    if path.suffix.lower() == ".csv":
        with path.open(newline="", encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
    else:
        rows = json.loads(path.read_text(encoding="utf-8"))
    seen, out = set(), []
    for row in rows:
        brand, name = (row.get("brand") or "").strip(), (row.get("name") or "").strip()
        if not brand or not name:
            continue
        frag = Fragrance(brand, name)
        if frag.slug not in seen:
            seen.add(frag.slug)
            out.append(frag)
    return out


# ---------- what already has art ----------
# Mirrors bottleArtFor() in src/lib/bottleArt.ts, reading its tables straight
# from that file so the two never drift apart.

BOTTLE_ART_TS = REPO / "src" / "lib" / "bottleArt.ts"


def _normalize(text: str) -> str:
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]", "", text.lower().replace("&", "and"))


class ArtIndex:
    def __init__(self, ts_path: Path = BOTTLE_ART_TS):
        src = ts_path.read_text(encoding="utf-8")
        self.lookup: set[str] = set()
        for m in re.finditer(r'brand: "([^"]+)",\s*names: \[([^\]]+)\]', src):
            for name in re.findall(r'"([^"]+)"', m.group(2)):
                self.lookup.add(f"{m.group(1)}|{name}")
        aliases = src[src.index("BRAND_ALIASES"): src.index("CONCENTRATION_SUFFIXES")]
        self.aliases = dict(re.findall(r'^\s+(\w+): "(\w+)",$', aliases, re.M))
        start = src.index("const CONCENTRATION_SUFFIXES")
        self.suffixes = re.findall(r'"(\w+)"', src[start: src.index("];", start)])
        if not self.lookup or not self.suffixes:
            raise RuntimeError(f"couldn't read the art tables from {ts_path}")

    def covers(self, brand: str, name: str) -> bool:
        raw = _normalize(brand)
        b = self.aliases.get(raw, raw)
        n = _normalize(name)
        names = [n] + ([n[len(b):]] if b and n.startswith(b) and len(n) > len(b) else [])
        for c in names:
            if f"{b}|{c}" in self.lookup:
                return True
            for suf in self.suffixes:
                if c.endswith(suf) and len(c) > len(suf) and f"{b}|{c[:-len(suf)]}" in self.lookup:
                    return True
        return False


# ---------- manifest (resumable) ----------

class Manifest:
    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.Lock()
        self.entries: dict[str, dict] = {}
        if path.exists():
            self.entries = {e["slug"]: e for e in json.loads(path.read_text(encoding="utf-8"))}

    def done(self, slug: str) -> bool:
        return self.entries.get(slug, {}).get("status") in {"ok", "no_match"}

    def record(self, entry: dict) -> None:
        with self.lock:
            self.entries[entry["slug"]] = entry
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(list(self.entries.values()), indent=1), encoding="utf-8")
            tmp.replace(self.path)


# ---------- reference photos ----------

@dataclass
class Reference:
    data: bytes
    media_type: str
    source: str  # where it came from, for the manifest


def _media_type(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    return None


def _get(url: str, headers: dict[str, str] | None = None, timeout: int = 20) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "bottle-art-pipeline/1.0", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def local_references(slug: str) -> list[Reference]:
    refs = []
    for p in sorted(REFERENCES.glob(f"{slug}*")):
        data = p.read_bytes()
        mt = _media_type(data)
        if mt:
            refs.append(Reference(data, mt, f"local:{p.name}"))
    return refs[:3]


def search_references(frag: Fragrance, api_key: str, want: int = 3) -> list[Reference]:
    """Up to `want` photos from Brave image search, cached per slug."""
    folder = CACHE / frag.slug
    cached = sorted(folder.glob("*.img")) if folder.exists() else []
    if cached:
        meta = json.loads((folder / "sources.json").read_text(encoding="utf-8"))
        return [Reference(p.read_bytes(), meta[p.name]["type"], meta[p.name]["page"]) for p in cached]

    query = f'{frag.brand} {frag.name} perfume bottle'
    params = urllib.parse.urlencode({"q": query, "count": 20, "safesearch": "strict"})
    raw = _get(f"{BRAVE_URL}?{params}", {"X-Subscription-Token": api_key, "Accept": "application/json"})
    results = json.loads(raw).get("results", [])

    refs: list[Reference] = []
    meta: dict[str, dict] = {}
    folder.mkdir(parents=True, exist_ok=True)
    for r in results:
        if len(refs) >= want:
            break
        thumb = (r.get("thumbnail") or {}).get("src")  # Brave-proxied, 500px wide
        if not thumb:
            continue
        try:
            data = _get(thumb)
        except Exception:
            continue
        mt = _media_type(data)
        if not mt or len(data) < 4_000:
            continue
        name = f"{len(refs)}.img"
        (folder / name).write_bytes(data)
        meta[name] = {"type": mt, "page": r.get("url") or r.get("source") or ""}
        refs.append(Reference(data, mt, meta[name]["page"]))
    (folder / "sources.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    return refs


# ---------- prompt ----------

STYLE_GUIDE = """You draw perfume bottle illustrations for wafted, a fragrance-collection app.
They appear wherever a fragrance has no real photo, at sizes from 48px to 240px, on
white and on dark grey (#2A2D31) cards.

House style (match the examples exactly in spirit):
- <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 165" width="240" height="330">.
- Flat vector, front view, centred, bottle standing on y~150. Fill most of the canvas.
- Build it from simple shapes: cap, collar/neck, glass body (with outline stroke 0.8-1.4),
  the liquid or coloured glass as an inner shape, then details.
- One or two soft linearGradients at most. A vertical white highlight strip on the glass
  (fill-opacity 0.15-0.9). No drop shadows, no blur filters, no perspective.
- Labels: never write letters, words or logos. Show label text as gentle wavy lines
  (paths using Q curves, stroke-linecap="round"). A signature shape that IS the bottle
  (a lightning bolt, a torso, a grenade) is fine; a brand monogram or emblem is not -
  simplify emblems to a plain circle, line or diamond.
- Allowed elements only: svg, defs, linearGradient, radialGradient, stop, clipPath, g,
  path, rect, circle, ellipse, line, polygon, polyline. No text, image, use, style,
  filter, mask, foreignObject or script. No external references.
- Paths: use M, L, H, V, C, Q, S, T, Z only. Never A/a (arc) commands.
- Every id must start with the prefix you are given (e.g. id="{prefix}-g").
- Keep it under 6 KB. Dark caps need a light edge (stroke ~#6b7078) so they stay visible
  on the dark grey card.

Recognisability matters most: the silhouette, cap shape, glass colour and one or two
signature details should let a fan name the fragrance at a glance. Draw the bottle of
the exact fragrance named, not a flanker or a different concentration that looks
different. If none of the reference photos clearly shows that bottle, reply with only
NO_MATCH: <short reason>.

Reply with only the SVG (or NO_MATCH line). No markdown fences, no commentary."""


def system_blocks() -> list[dict]:
    examples = "\n\n".join(
        f"Example ({name}):\n{(BOTTLES / f'{name}.svg').read_text(encoding='utf-8').strip()}"
        for name in EXAMPLES
        if (BOTTLES / f"{name}.svg").exists()
    )
    # Identical on every request, so it's cached after the first call.
    return [{"type": "text", "text": f"{STYLE_GUIDE}\n\n{examples}", "cache_control": {"type": "ephemeral"}}]


def user_content(frag: Fragrance, refs: list[Reference]) -> list[dict]:
    content: list[dict] = []
    for i, ref in enumerate(refs, 1):
        content.append({"type": "text", "text": f"Reference photo {i}:"})
        content.append({
            "type": "image",
            "source": {"type": "base64", "media_type": ref.media_type,
                       "data": base64.standard_b64encode(ref.data).decode("ascii")},
        })
    prefix = frag.slug[:24]
    content.append({
        "type": "text",
        "text": (f"Draw: {frag.brand} - {frag.name}.\nId prefix: {prefix}\n"
                 "Some photos may show other bottles (flankers, gift sets, ads); use the ones "
                 "that show this fragrance."),
    })
    return content


# ---------- validation ----------

ARC = re.compile(r"[Aa]")


def validate_svg(svg: str, prefix: str) -> list[str]:
    problems = []
    if len(svg.encode("utf-8")) > MAX_BYTES:
        problems.append(f"too large ({len(svg)} bytes, max {MAX_BYTES})")
    try:
        root = ET.fromstring(svg)
    except ET.ParseError as e:
        return problems + [f"not valid XML: {e}"]
    if root.tag != f"{SVG_NS}svg":
        problems.append("root element must be <svg> with the SVG namespace")
    if (root.get("viewBox") or "").split() != ["0", "0", "120", "165"]:
        problems.append('viewBox must be "0 0 120 165"')
    for el in root.iter():
        tag = el.tag.replace(SVG_NS, "")
        if tag not in ALLOWED_TAGS:
            problems.append(f"<{tag}> isn't allowed")
        if tag == "path" and ARC.search(el.get("d", "")):
            problems.append("path uses an arc (A/a) command")
        for attr, value in el.attrib.items():
            if "href" in attr or (value.startswith("url(") and not value.startswith("url(#")):
                problems.append(f"external reference in {attr}")
        el_id = el.get("id")
        if el_id and not el_id.startswith(prefix):
            problems.append(f'id "{el_id}" must start with "{prefix}"')
    return sorted(set(problems))


def extract_reply(message) -> str:
    text = "".join(b.text for b in message.content if b.type == "text").strip()
    text = re.sub(r"^```(?:svg|xml)?\s*|\s*```$", "", text)
    start = text.find("<svg")
    if start == -1:
        return text
    end = text.rfind("</svg>")
    return text[start : end + len("</svg>")] if end != -1 else text[start:]


# ---------- drawing ----------

@dataclass
class Usage:
    input: int = 0
    output: int = 0
    cache_write: int = 0
    cache_read: int = 0

    def add(self, u) -> None:
        self.input += u.input_tokens or 0
        self.output += u.output_tokens or 0
        self.cache_write += getattr(u, "cache_creation_input_tokens", 0) or 0
        self.cache_read += getattr(u, "cache_read_input_tokens", 0) or 0

    def cost(self, model: str) -> float:
        pi, po, pw, pr = PRICES.get(model, PRICES[MODEL])
        return (self.input * pi + self.output * po + self.cache_write * pw + self.cache_read * pr) / 1e6


@dataclass
class Result:
    status: str  # ok | no_match | invalid | refused | no_reference | error
    svg: str | None = None
    detail: str = ""
    usage: Usage = field(default_factory=Usage)


def draw(client, frag: Fragrance, refs: list[Reference], model: str, effort: str) -> Result:
    import anthropic  # imported here so --dry-run and --sheet work without the SDK

    usage = Usage()
    prefix = frag.slug[:24]
    messages: list[dict] = [{"role": "user", "content": user_content(frag, refs)}]

    for attempt in range(2):  # one draw, plus one repair turn if validation fails
        try:
            message = client.beta.messages.create(
                model=model,
                max_tokens=16_000,
                system=system_blocks(),
                messages=messages,
                output_config={"effort": effort},
                # If a request is ever declined, retry it on a fallback model server-side.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except anthropic.RateLimitError:
            raise  # let the caller back off and retry the whole item
        except anthropic.APIStatusError as e:
            return Result("error", detail=f"API {e.status_code}: {e.message}", usage=usage)
        except anthropic.APIConnectionError as e:
            return Result("error", detail=f"connection: {e}", usage=usage)

        usage.add(message.usage)
        if message.stop_reason == "refusal":
            return Result("refused", detail=str(message.stop_details), usage=usage)
        if message.stop_reason == "max_tokens":
            return Result("error", detail="hit max_tokens", usage=usage)

        reply = extract_reply(message)
        if reply.startswith("NO_MATCH"):
            return Result("no_match", detail=reply, usage=usage)
        problems = validate_svg(reply, prefix)
        if not problems:
            return Result("ok", svg=reply.strip() + "\n", usage=usage)
        if attempt == 0:
            # Keep the assistant turn as returned and ask for a fix.
            messages.append({"role": "assistant", "content": message.content})
            messages.append({"role": "user", "content": "That SVG breaks these rules: "
                             + "; ".join(problems) + ". Reply with the corrected SVG only."})
    return Result("invalid", svg=reply, detail="; ".join(problems), usage=usage)


class Budget:
    """Shared spend counter: jobs check it before calling Claude."""

    def __init__(self, limit: float | None):
        self.limit, self.spent, self.lock = limit, 0.0, threading.Lock()

    def exhausted(self) -> bool:
        with self.lock:
            return self.limit is not None and self.spent >= self.limit

    def add(self, dollars: float) -> None:
        with self.lock:
            self.spent += dollars


def process(client, frag: Fragrance, args, manifest: Manifest, brave_key: str | None,
            budget: Budget) -> dict:
    if budget.exhausted():
        return {"slug": frag.slug, "status": "skipped", "detail": "budget reached"}
    refs = local_references(frag.slug)
    if not refs and brave_key:
        try:
            refs = search_references(frag, brave_key)
        except Exception as e:
            refs = []
            print(f"  ! image search failed for {frag.slug}: {e}", file=sys.stderr)
    entry = {"slug": frag.slug, "brand": frag.brand, "name": frag.name,
             "references": [r.source for r in refs], "time": time.strftime("%Y-%m-%dT%H:%M:%S")}
    if not refs:
        entry |= {"status": "no_reference"}
        manifest.record(entry)
        return entry

    for wait in (0, 20, 60, 120):  # back off on rate limits
        if wait:
            time.sleep(wait)
        try:
            result = draw(client, frag, refs, args.model, args.effort)
            break
        except Exception as e:  # RateLimitError re-raised from draw(): back off and retry
            print(f"  ~ {frag.slug}: {type(e).__name__}, retrying", file=sys.stderr)
            result = Result("error", detail=f"{type(e).__name__}: {e}")
    budget.add(result.usage.cost(args.model))
    if result.svg:
        OUT.mkdir(parents=True, exist_ok=True)
        suffix = "" if result.status == "ok" else ".invalid"
        (OUT / f"{frag.slug}{suffix}.svg").write_text(result.svg, encoding="utf-8")
    entry |= {"status": result.status, "detail": result.detail,
              "tokens": vars(result.usage), "cost_usd": round(result.usage.cost(args.model), 4)}
    manifest.record(entry)
    return entry


# ---------- review sheet ----------

def build_sheet() -> Path:
    manifest = Manifest(MANIFEST)
    cards = []
    for e in sorted(manifest.entries.values(), key=lambda x: (x["status"] != "ok", x["slug"])):
        svg_path = OUT / f"{e['slug']}.svg"
        svg = svg_path.read_text(encoding="utf-8") if svg_path.exists() else ""
        refs = []
        for p in sorted((CACHE / e["slug"]).glob("*.img"))[:3]:
            b64 = base64.standard_b64encode(p.read_bytes()).decode("ascii")
            refs.append(f'<img src="data:image/jpeg;base64,{b64}">')
        cards.append(
            f'<figure class="{e["status"]}"><div class="row"><div class="art">{svg or "—"}</div>'
            f'<div class="refs">{"".join(refs)}</div></div>'
            f'<figcaption><b>{html.escape(e["brand"])}</b> {html.escape(e["name"])}'
            f'<br><code>{e["slug"]}</code> · {e["status"]} {html.escape(e.get("detail") or "")[:120]}</figcaption></figure>'
        )
    total = sum(e.get("cost_usd", 0) for e in manifest.entries.values())
    page = f"""<!doctype html><meta charset="utf-8"><title>Bottle review</title><style>
body{{font:13px system-ui;margin:16px;background:#f2f4f3}} h1{{font-size:18px}}
main{{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:12px}}
figure{{margin:0;background:#fff;border-radius:12px;padding:10px}} figure:not(.ok){{opacity:.75}}
.row{{display:flex;gap:8px;align-items:center}} .art{{width:120px;background:#2A2D31;border-radius:8px;padding:4px}}
.art svg{{width:100%;height:auto;display:block}} .refs img{{height:110px;border-radius:6px;margin-right:4px}}
</style><h1>{len(manifest.entries)} bottles · ${total:.2f} spent</h1><main>{"".join(cards)}</main>"""
    out = OUT / "review.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page, encoding="utf-8")
    return out


# ---------- main ----------

def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--catalog", type=Path, help="JSON or CSV list of fragrances (brand, name)")
    ap.add_argument("--only", help='draw just these, e.g. "Dior|Fahrenheit;Chanel|Chance"')
    ap.add_argument("--brand", help='only these houses, e.g. "Dior,Chanel,Tom Ford"')
    ap.add_argument("--limit", type=int, default=10, help="max fragrances this run (default 10)")
    ap.add_argument("--workers", type=int, default=3, help="drawings in parallel (default 3)")
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--effort", default="high", choices=["low", "medium", "high", "xhigh", "max"])
    ap.add_argument("--budget", type=float, default=None, help="stop once this many dollars are spent")
    ap.add_argument("--redo", action="store_true", help="redraw ones already in the manifest")
    ap.add_argument("--dry-run", action="store_true", help="list what would run and estimate cost")
    ap.add_argument("--sheet", action="store_true", help="build out/review.html and exit")
    args = ap.parse_args()

    if args.sheet:
        print(f"Review sheet: {build_sheet()}")
        return

    if args.only:
        todo = [Fragrance(*part.split("|", 1)) for part in args.only.split(";") if "|" in part]
    elif args.catalog:
        todo = load_catalog(args.catalog)
    else:
        ap.error("give --catalog or --only")

    if args.brand:
        wanted = {_normalize(b) for b in args.brand.split(",")}
        todo = [f for f in todo if _normalize(f.brand) in wanted]

    manifest = Manifest(MANIFEST)
    art = ArtIndex()
    covered = [f for f in todo if art.covers(f.brand, f.name)]
    todo = [f for f in todo if not art.covers(f.brand, f.name)
            and (args.redo or not manifest.done(f.slug))]
    if covered:
        print(f"Skipping {len(covered)} that already have art in the app.")
    todo = todo[: args.limit]

    pi, po, _, pr = PRICES.get(args.model, PRICES[MODEL])
    est = (EST_INPUT * pi + EST_OUTPUT * po + EST_CACHED * pr) / 1e6
    print(f"{len(todo)} to draw with {args.model} (effort {args.effort}), "
          f"roughly ${est:.3f} each, ~${est * len(todo):.2f} total (estimate).")
    if args.dry_run:
        for f in todo:
            src = "local photo" if local_references(f.slug) else "image search"
            print(f"  {f.slug:50s} {f.brand} | {f.name}  [{src}]")
        return

    brave_key = os.environ.get("BRAVE_API_KEY")
    if not brave_key:
        print("No BRAVE_API_KEY: only fragrances with photos in references/ will be drawn.")

    import anthropic
    client = anthropic.Anthropic(max_retries=4)

    budget = Budget(args.budget)
    counts: dict[str, int] = {}
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futures = [pool.submit(process, client, f, args, manifest, brave_key, budget) for f in todo]
        for fut in as_completed(futures):
            entry = fut.result()
            counts[entry["status"]] = counts.get(entry["status"], 0) + 1
            print(f"  {entry['status']:12s} {entry['slug']}  ${entry.get('cost_usd', 0):.3f}  {entry.get('detail', '')[:80]}")

    print(f"Done: {counts}. Spent ${budget.spent:.2f}. Review with --sheet; drawings are in {OUT}.")


if __name__ == "__main__":
    main()
