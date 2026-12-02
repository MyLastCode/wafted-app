"""Draw wafted bottle illustrations from reference photos, in a loop.

For each fragrance: find a few reference photos, measure their colours, ask
Claude to draw the bottle as an SVG in the house style (flat, 120x165, like
assets/bottles), validate it, then render the drawing and have Claude compare
it with the photos and correct it (cap shape, proportions, colours). Results go
to a review folder, never straight into the app: look at the review page, then
promote the ones you approve.

    pip install -r scripts/bottle-pipeline/requirements.txt
    set BRAVE_API_KEY=...         (image search; or drop photos in references/)
    set ANTHROPIC_API_KEY=...

    # What would run, and roughly what it costs (no calls made):
    python scripts/bottle-pipeline/draw_bottles.py --catalog catalog.json --limit 20 --dry-run
    # Redraw the bottles the app already has, from real photos:
    python scripts/bottle-pipeline/draw_bottles.py --catalog catalog.json --redraw-existing --limit 55
    # Draw new ones (resumable: finished ones are skipped next run):
    python scripts/bottle-pipeline/draw_bottles.py --catalog catalog.json --limit 20 --budget 5
    # Review page (now in app | first draft | final | photos):
    python scripts/bottle-pipeline/draw_bottles.py --sheet
    # Copy approved drawings into the app (and register new ones in bottleArt.ts):
    python scripts/bottle-pipeline/draw_bottles.py --promote dior-sauvage,chanel-no-5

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
import io
import json
import os
import re
import shutil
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
BOTTLE_ART_TS = REPO / "src" / "lib" / "bottleArt.ts"
REFERENCES = HERE / "references"  # your own photos: references/<name>*.jpg (optional)
CACHE = HERE / ".cache" / "references"  # downloaded search results
OUT = HERE / "out"
MANIFEST = OUT / "manifest.json"

MODEL = "claude-opus-5-5"
# $ per million tokens (input, output, cache write, cache read). Update if prices change.
PRICES = {
    "claude-opus-5-5": (4.00, 20.00, 5.00, 0.20),
    "claude-sonnet-5-5": (2.00, 10.00, 2.50, 0.10),
}
# Rough token use per call, for --dry-run estimates only.
EST_INPUT, EST_CACHED, EST_OUTPUT = 2_800, 9_000, 4_000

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
        n = n[len(b) + 1:]
    return f"{b}-{n}"[:80]


def normalize(text: str) -> str:
    """Same as normalize() in src/lib/bottleArt.ts."""
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]", "", text.lower().replace("&", "and"))


@dataclass
class Fragrance:
    brand: str
    name: str
    # Set when redrawing art the app already has: the existing file's name.
    file_stem: str | None = None

    @property
    def key(self) -> str:
        """File name (without .svg) for the drawing, and the manifest key."""
        return self.file_stem or slug_for(self.brand, self.name)

    @property
    def id_prefix(self) -> str:
        return self.key[:24]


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
        if frag.key not in seen:
            seen.add(frag.key)
            out.append(frag)
    return out


# ---------- the app's existing art ----------
# Mirrors bottleArtFor() in src/lib/bottleArt.ts, reading its tables straight
# from that file so the two never drift apart.

ENTRY_RE = re.compile(
    r'brand: "([^"]+)",\s*names: \[([^\]]+)\],\s*art: require\("\.\./\.\./assets/bottles/([^"]+)\.svg"\)')


class ArtIndex:
    def __init__(self, ts_path: Path | None = None):
        self.ts_path = ts_path or BOTTLE_ART_TS
        src = self.ts_path.read_text(encoding="utf-8")
        self.files: dict[str, str] = {}  # "brand|name" -> file stem
        for brand, names, stem in ENTRY_RE.findall(src):
            for name in re.findall(r'"([^"]+)"', names):
                self.files[f"{brand}|{name}"] = stem
        aliases = src[src.index("BRAND_ALIASES"): src.index("CONCENTRATION_SUFFIXES")]
        self.aliases = dict(re.findall(r'^\s+(\w+): "(\w+)",$', aliases, re.M))
        start = src.index("const CONCENTRATION_SUFFIXES")
        self.suffixes = re.findall(r'"(\w+)"', src[start: src.index("];", start)])
        if not self.files or not self.suffixes:
            raise RuntimeError(f"couldn't read the art tables from {self.ts_path}")

    def brand_key(self, brand: str) -> str:
        raw = normalize(brand)
        return self.aliases.get(raw, raw)

    def name_key(self, brand: str, name: str) -> str:
        b, n = self.brand_key(brand), normalize(name)
        return n[len(b):] if b and n.startswith(b) and len(n) > len(b) else n

    def file_for(self, brand: str, name: str) -> str | None:
        b, n = self.brand_key(brand), normalize(name)
        names = [n] + ([n[len(b):]] if b and n.startswith(b) and len(n) > len(b) else [])
        for c in names:
            if f"{b}|{c}" in self.files:
                return self.files[f"{b}|{c}"]
            for suf in self.suffixes:
                if c.endswith(suf) and len(c) > len(suf) and f"{b}|{c[:-len(suf)]}" in self.files:
                    return self.files[f"{b}|{c[:-len(suf)]}"]
        return None

    def covers(self, brand: str, name: str) -> bool:
        return self.file_for(brand, name) is not None


def existing_as_todo(catalog: list[Fragrance], art: ArtIndex) -> list[Fragrance]:
    """One catalog entry per existing drawing (the plainest name), to redraw it."""
    best: dict[str, Fragrance] = {}
    for f in catalog:
        stem = art.file_for(f.brand, f.name)
        if stem and (stem not in best or len(f.name) < len(best[stem].name)):
            best[stem] = Fragrance(f.brand, f.name, file_stem=stem)
    return [best[s] for s in sorted(best)]


# ---------- manifest (resumable) ----------

class Manifest:
    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.Lock()
        self.entries: dict[str, dict] = {}
        if path.exists():
            self.entries = {e["key"]: e for e in json.loads(path.read_text(encoding="utf-8"))}

    def done(self, key: str) -> bool:
        return self.entries.get(key, {}).get("status") in {"ok", "no_match"}

    def record(self, entry: dict) -> None:
        with self.lock:
            self.entries[entry["key"]] = entry
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(list(self.entries.values()), indent=1), encoding="utf-8")
            # Windows can briefly lock the file (antivirus, indexing): retry a few times.
            for attempt in range(10):
                try:
                    tmp.replace(self.path)
                    break
                except PermissionError:
                    if attempt == 9:
                        raise
                    time.sleep(0.2)


# ---------- reference photos ----------

@dataclass
class Reference:
    data: bytes
    media_type: str
    source: str  # where it came from, for the manifest


def media_type_of(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    return None


def http_get(url: str, headers: dict[str, str] | None = None, timeout: int = 20) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "bottle-art-pipeline/1.0", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def local_references(frag: Fragrance) -> list[Reference]:
    refs = []
    for stem in dict.fromkeys([frag.key, slug_for(frag.brand, frag.name)]):
        for p in sorted(REFERENCES.glob(f"{stem}*")):
            data = p.read_bytes()
            mt = media_type_of(data)
            if mt:
                refs.append(Reference(data, mt, f"local:{p.name}"))
    return refs[:3]


def search_references(frag: Fragrance, api_key: str, want: int = 3) -> list[Reference]:
    """Up to `want` photos from Brave image search, cached per fragrance."""
    folder = CACHE / frag.key
    cached = sorted(folder.glob("*.img")) if folder.exists() else []
    if cached:
        meta = json.loads((folder / "sources.json").read_text(encoding="utf-8"))
        return [Reference(p.read_bytes(), meta[p.name]["type"], meta[p.name]["page"]) for p in cached]

    query = f"{frag.brand} {frag.name} perfume bottle"
    params = urllib.parse.urlencode({"q": query, "count": 20, "safesearch": "strict"})
    raw = http_get(f"{BRAVE_URL}?{params}", {"X-Subscription-Token": api_key, "Accept": "application/json"})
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
            data = http_get(thumb)
        except Exception:
            continue
        mt = media_type_of(data)
        if not mt or len(data) < 4_000:
            continue
        name = f"{len(refs)}.img"
        (folder / name).write_bytes(data)
        meta[name] = {"type": mt, "page": r.get("url") or r.get("source") or ""}
        refs.append(Reference(data, mt, meta[name]["page"]))
    (folder / "sources.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    return refs


def palette(refs: list[Reference], colours: int = 8) -> list[tuple[str, int]]:
    """Dominant colours across the photos, as (hex, percent), near-white/grey backdrop dropped."""
    from PIL import Image

    counts: dict[tuple[int, int, int], int] = {}
    for ref in refs:
        try:
            img = Image.open(io.BytesIO(ref.data)).convert("RGB")
        except Exception:
            continue
        img.thumbnail((96, 96))
        q = img.quantize(colors=colours, method=Image.Quantize.MEDIANCUT)
        pal = q.getpalette()
        for count, idx in q.getcolors() or []:
            rgb = tuple(pal[idx * 3: idx * 3 + 3])
            # Studio backdrops: very light and nearly colourless.
            if min(rgb) > 225 and max(rgb) - min(rgb) < 18:
                continue
            counts[rgb] = counts.get(rgb, 0) + count
    total = sum(counts.values()) or 1
    top = sorted(counts.items(), key=lambda kv: -kv[1])[:colours]
    return [("#%02x%02x%02x" % rgb, round(100 * n / total)) for rgb, n in top]


# ---------- prompt ----------

STYLE_GUIDE = """You draw perfume bottle illustrations for wafted, a fragrance-collection app.
They appear wherever a fragrance has no real photo, at sizes from 48px to 240px, on
white and on dark grey (#2A2D31) cards.

Accuracy comes first. Someone who owns the fragrance should recognise the bottle at a
glance. Before drawing, study the photos and get these right, in this order:
1. Silhouette: the body's outline and its width-to-height ratio, shoulders, base.
2. Cap: its shape, its height relative to the body, its material and colour; the
   collar/neck between cap and body.
3. Colours: the glass, the liquid, the cap, the label. Use the measured colours you're
   given (pick the ones that belong to the bottle, not the backdrop or props).
4. One or two signature details (facets, ribs, a plaque, studs, a ring, a band).
Don't invent details that aren't in the photos.

House style (match the examples in spirit):
- <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 165" width="240" height="330">.
- Flat vector, straight-on front view, centred, bottle standing on y~150, filling most of
  the canvas height while keeping the real proportions.
- Simple shapes: cap, collar, glass body (outline stroke 0.8-1.4), the liquid or coloured
  glass as an inner shape, then details. At most two soft linearGradients. A vertical
  white highlight strip on the glass (fill-opacity 0.15-0.9). No drop shadows, blur,
  filters or perspective.
- Labels: never write letters, words, numbers or logos. Show label text as gentle wavy
  lines (paths with Q curves, stroke-linecap="round"). A shape that IS the bottle (a
  lightning bolt, a torso, a grenade, a star) is fine; a monogram or emblem is not -
  reduce emblems to a plain circle, line or diamond.
- Allowed elements only: svg, defs, linearGradient, radialGradient, stop, clipPath, g,
  path, rect, circle, ellipse, line, polygon, polyline. No text, image, use, style,
  filter, mask, foreignObject or script, and no external references.
- Paths use M, L, H, V, C, Q, S, T, Z only - never A/a (arc) commands.
- Every id starts with the prefix you're given (e.g. id="{prefix}-g").
- Under 6 KB. Dark caps need a light edge (stroke ~#6b7078) so they stay visible on the
  dark grey card.

Draw the bottle of the exact fragrance named, not a flanker, gift set or a different
concentration that looks different. If no photo clearly shows that bottle, reply with
only: NO_MATCH: <short reason>.

Reply with only the SVG (or the NO_MATCH line). No markdown fences, no commentary."""

REVIEW_PROMPT = """Above is your drawing, rendered. Compare it with the reference photos as
a fan of this fragrance would: silhouette and proportions, cap shape and height, collar,
glass/liquid/cap colours, signature details.

If it already matches the real bottle well, reply with only: APPROVED
Otherwise reply with the corrected SVG only (same rules, same id prefix)."""


def system_blocks() -> list[dict]:
    examples = "\n\n".join(
        f"Example ({name}):\n{(BOTTLES / f'{name}.svg').read_text(encoding='utf-8').strip()}"
        for name in EXAMPLES
        if (BOTTLES / f"{name}.svg").exists()
    )
    # Identical on every request, so it's cached after the first call.
    return [{"type": "text", "text": f"{STYLE_GUIDE}\n\n{examples}", "cache_control": {"type": "ephemeral"}}]


def image_block(data: bytes, media_type: str) -> dict:
    return {"type": "image", "source": {"type": "base64", "media_type": media_type,
                                         "data": base64.standard_b64encode(data).decode("ascii")}}


def user_content(frag: Fragrance, refs: list[Reference]) -> list[dict]:
    content: list[dict] = []
    for i, ref in enumerate(refs, 1):
        content.append({"type": "text", "text": f"Reference photo {i}:"})
        content.append(image_block(ref.data, ref.media_type))
    colours = palette(refs)
    measured = ", ".join(f"{hx} ({pct}%)" for hx, pct in colours) or "n/a"
    content.append({
        "type": "text",
        "text": (f"Draw: {frag.brand} - {frag.name}.\nId prefix: {frag.id_prefix}\n"
                 f"Colours measured in the photos (share of non-backdrop pixels; may include "
                 f"props or packaging): {measured}\n"
                 "Some photos may show other bottles (flankers, gift sets, ads); use the ones "
                 "that show this fragrance."),
    })
    return content


# ---------- validation & rendering ----------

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


def render_png(svg: str, background: str = "#ffffff") -> bytes:
    import resvg_py
    return bytes(resvg_py.svg_to_bytes(svg_string=svg, width=360, height=495, background=background))


def extract_reply(message) -> str:
    text = "".join(b.text for b in message.content if b.type == "text").strip()
    text = re.sub(r"^```(?:svg|xml)?\s*|\s*```$", "", text)
    start = text.find("<svg")
    if start == -1:
        return text
    end = text.rfind("</svg>")
    return text[start: end + len("</svg>")] if end != -1 else text[start:]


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
    first_draft: str | None = None
    detail: str = ""
    reviews: list[str] = field(default_factory=list)
    usage: Usage = field(default_factory=Usage)


class Stop(Exception):
    """Ends one fragrance early with a final status."""

    def __init__(self, status: str, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def ask(client, messages: list[dict], model: str, effort: str, usage: Usage):
    import anthropic  # imported here so --dry-run, --sheet and --promote work without the SDK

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
        raise  # the caller backs off and retries the whole fragrance
    except anthropic.APIStatusError as e:
        raise Stop("error", f"API {e.status_code}: {e.message}")
    except anthropic.APIConnectionError as e:
        raise Stop("error", f"connection: {e}")
    usage.add(message.usage)
    if message.stop_reason == "refusal":
        raise Stop("refused", str(message.stop_details))
    if message.stop_reason == "max_tokens":
        raise Stop("error", "hit max_tokens")
    # Keep the assistant turn exactly as returned for follow-ups.
    messages.append({"role": "assistant", "content": message.content})
    return extract_reply(message)


def valid_svg(client, messages, reply: str, frag: Fragrance, args, usage: Usage) -> str:
    """The reply as a valid SVG, after at most one repair turn."""
    problems = validate_svg(reply, frag.id_prefix)
    if not problems:
        return reply.strip() + "\n"
    messages.append({"role": "user", "content": "That SVG breaks these rules: "
                     + "; ".join(problems) + ". Reply with the corrected SVG only."})
    reply = ask(client, messages, args.model, args.effort, usage)
    problems = validate_svg(reply, frag.id_prefix)
    if problems:
        raise Stop("invalid", "; ".join(problems))
    return reply.strip() + "\n"


def draw(client, frag: Fragrance, refs: list[Reference], args) -> Result:
    usage = Usage()
    messages: list[dict] = [{"role": "user", "content": user_content(frag, refs)}]
    result = Result("ok", usage=usage)
    try:
        reply = ask(client, messages, args.model, args.effort, usage)
        if reply.startswith("NO_MATCH"):
            raise Stop("no_match", reply)
        svg = valid_svg(client, messages, reply, frag, args, usage)
        result.first_draft = svg

        # Look at the drawing next to the photos and correct it.
        for _ in range(args.review_rounds):
            messages.append({"role": "user", "content": [
                {"type": "text", "text": "Your drawing, rendered on white:"},
                image_block(render_png(svg), "image/png"),
                {"type": "text", "text": REVIEW_PROMPT},
            ]})
            reply = ask(client, messages, args.model, args.effort, usage)
            if reply.strip().startswith("APPROVED"):
                result.reviews.append("approved")
                break
            svg = valid_svg(client, messages, reply, frag, args, usage)
            result.reviews.append("revised")
        result.svg = svg
    except Stop as stop:
        result.status, result.detail = stop.status, stop.detail
        result.svg = result.svg or result.first_draft
    return result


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
        return {"key": frag.key, "status": "skipped", "detail": "budget reached"}
    refs = local_references(frag)
    if not refs and brave_key:
        try:
            refs = search_references(frag, brave_key)
        except Exception as e:
            print(f"  ! image search failed for {frag.key}: {e}", file=sys.stderr)
    entry = {"key": frag.key, "brand": frag.brand, "name": frag.name,
             "replaces": frag.file_stem, "references": [r.source for r in refs],
             "time": time.strftime("%Y-%m-%dT%H:%M:%S")}
    if not refs:
        entry |= {"status": "no_reference"}
        manifest.record(entry)
        return entry

    result = Result("error", detail="not run")
    for wait in (0, 20, 60, 120):  # back off on rate limits
        if wait:
            time.sleep(wait)
        try:
            result = draw(client, frag, refs, args)
            break
        except Exception as e:  # RateLimitError from ask(): back off and retry
            print(f"  ~ {frag.key}: {type(e).__name__}, retrying", file=sys.stderr)
            result = Result("error", detail=f"{type(e).__name__}: {e}")
    budget.add(result.usage.cost(args.model))

    OUT.mkdir(parents=True, exist_ok=True)
    if result.first_draft:
        (OUT / f"{frag.key}.draft.svg").write_text(result.first_draft, encoding="utf-8")
    if result.svg:
        suffix = "" if result.status == "ok" else ".invalid"
        (OUT / f"{frag.key}{suffix}.svg").write_text(result.svg, encoding="utf-8")
    entry |= {"status": result.status, "detail": result.detail, "reviews": result.reviews,
              "tokens": vars(result.usage), "cost_usd": round(result.usage.cost(args.model), 4)}
    manifest.record(entry)
    return entry


# ---------- review & promote ----------

def build_sheet() -> Path:
    manifest = Manifest(MANIFEST)

    def art(path: Path) -> str:
        return path.read_text(encoding="utf-8") if path.exists() else "<span>—</span>"

    cards = []
    order = sorted(manifest.entries.values(), key=lambda x: (x["status"] != "ok", x["key"]))
    for e in order:
        refs = []
        folder = CACHE / e["key"]
        for p in sorted(folder.glob("*.img"))[:3] + sorted(REFERENCES.glob(f"{e['key']}*"))[:3]:
            data = p.read_bytes()
            refs.append(f'<img src="data:{media_type_of(data) or "image/jpeg"};base64,'
                        f'{base64.standard_b64encode(data).decode("ascii")}">')
        old = art(BOTTLES / f"{e['replaces']}.svg") if e.get("replaces") else "<span>new</span>"
        cols = [("now in app", old), ("first draft", art(OUT / f"{e['key']}.draft.svg")),
                ("final", art(OUT / f"{e['key']}.svg"))]
        cells = "".join(f'<div class="art"><small>{t}</small>{s}</div>' for t, s in cols)
        cards.append(
            f'<figure class="{e["status"]}"><div class="row">{cells}<div class="refs">{"".join(refs)}</div></div>'
            f'<figcaption><b>{html.escape(e["brand"])}</b> {html.escape(e["name"])} · <code>{e["key"]}</code> · '
            f'{e["status"]} {" ".join(e.get("reviews") or [])} · ${e.get("cost_usd", 0):.3f} '
            f'{html.escape(e.get("detail") or "")[:140]}</figcaption></figure>')
    total = sum(e.get("cost_usd", 0) for e in manifest.entries.values())
    page = f"""<!doctype html><meta charset="utf-8"><title>Bottle review</title><style>
body{{font:13px system-ui;margin:16px;background:#f2f4f3}} h1{{font-size:18px}}
main{{display:grid;gap:12px}} figure{{margin:0;background:#fff;border-radius:12px;padding:10px}}
figure:not(.ok){{opacity:.7}} .row{{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap}}
.art{{width:110px;text-align:center}} .art svg{{width:100%;height:auto;display:block;background:#2A2D31;border-radius:8px}}
.art small{{color:#6b7275}} .refs img{{height:150px;border-radius:6px;margin-right:4px}}
</style><h1>{len(manifest.entries)} bottles · ${total:.2f} spent ·
promote with: --promote key1,key2</h1><main>{"".join(cards)}</main>"""
    out = OUT / "review.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page, encoding="utf-8")
    return out


def promote(keys: list[str]) -> None:
    """Copy approved drawings into assets/bottles; register new ones in bottleArt.ts."""
    manifest = Manifest(MANIFEST)
    art = ArtIndex()
    ts = art.ts_path.read_text(encoding="utf-8")
    new_lines = []
    for key in keys:
        e = manifest.entries.get(key)
        src = OUT / f"{key}.svg"
        if not e or e.get("status") != "ok" or not src.exists():
            print(f"  skip {key}: no approved drawing in {OUT}")
            continue
        target = e.get("replaces") or key
        shutil.copyfile(src, BOTTLES / f"{target}.svg")
        if e.get("replaces"):
            print(f"  replaced assets/bottles/{target}.svg")
            continue
        brand, name = art.brand_key(e["brand"]), art.name_key(e["brand"], e["name"])
        if f"{brand}|{name}" in art.files:
            print(f"  updated assets/bottles/{target}.svg (already registered)")
            continue
        new_lines.append(f'  {{ brand: "{brand}", names: ["{name}"], '
                         f'art: require("../../assets/bottles/{target}.svg") }},')
        print(f"  added assets/bottles/{target}.svg as {brand} | {name}")
    if new_lines:
        end = ts.index("\n];", ts.index("const ENTRIES"))
        ts = ts[:end] + "\n" + "\n".join(new_lines) + ts[end:]
        art.ts_path.write_text(ts, encoding="utf-8")
        print(f"Registered {len(new_lines)} new bottles in {art.ts_path.name}.")


# ---------- main ----------

def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--catalog", type=Path, help="JSON or CSV list of fragrances (brand, name)")
    ap.add_argument("--only", help='draw just these, e.g. "Dior|Fahrenheit;Chanel|Chance"')
    ap.add_argument("--brand", help='only these houses, e.g. "Dior,Chanel,Tom Ford"')
    ap.add_argument("--redraw-existing", action="store_true",
                    help="redraw the bottles the app already has (needs --catalog)")
    ap.add_argument("--limit", type=int, default=10, help="max fragrances this run (default 10)")
    ap.add_argument("--workers", type=int, default=3, help="drawings in parallel (default 3)")
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--effort", default="high", choices=["low", "medium", "high", "xhigh", "max"])
    ap.add_argument("--review-rounds", type=int, default=2,
                    help="times Claude checks its render against the photos (default 2, 0 to skip)")
    ap.add_argument("--budget", type=float, default=None, help="stop once this many dollars are spent")
    ap.add_argument("--redo", action="store_true", help="redraw ones already in the manifest")
    ap.add_argument("--dry-run", action="store_true", help="list what would run and estimate cost")
    ap.add_argument("--sheet", action="store_true", help="build out/review.html and exit")
    ap.add_argument("--promote", help="comma-separated keys to copy into the app, then exit")
    args = ap.parse_args()

    if args.sheet:
        print(f"Review sheet: {build_sheet()}")
        return
    if args.promote:
        promote([k.strip() for k in args.promote.split(",") if k.strip()])
        return

    art = ArtIndex()
    if args.only:
        todo = [Fragrance(*part.split("|", 1)) for part in args.only.split(";") if "|" in part]
    elif args.catalog:
        todo = load_catalog(args.catalog)
    else:
        ap.error("give --catalog or --only")

    if args.brand:
        wanted = {normalize(b) for b in args.brand.split(",")}
        todo = [f for f in todo if normalize(f.brand) in wanted]

    manifest = Manifest(MANIFEST)
    if args.redraw_existing:
        todo = existing_as_todo(todo, art)
    else:
        covered = [f for f in todo if art.covers(f.brand, f.name)]
        todo = [f for f in todo if not art.covers(f.brand, f.name)]
        if covered:
            print(f"Skipping {len(covered)} that already have art (use --redraw-existing to redo them).")
    todo = [f for f in todo if args.redo or not manifest.done(f.key)][: args.limit]

    calls = 1 + 0.8 * args.review_rounds  # reviews often stop early with APPROVED
    pi, po, _, pr = PRICES.get(args.model, PRICES[MODEL])
    est = calls * (EST_INPUT * pi + EST_OUTPUT * po + EST_CACHED * pr) / 1e6
    print(f"{len(todo)} to draw with {args.model} (effort {args.effort}, {args.review_rounds} review "
          f"rounds), roughly ${est:.2f} each, ~${est * len(todo):.2f} total (estimate).")
    if args.dry_run:
        for f in todo:
            src = "local photo" if local_references(f) else "image search"
            note = f" (replaces {f.file_stem}.svg)" if f.file_stem else ""
            print(f"  {f.key:46s} {f.brand} | {f.name}  [{src}]{note}")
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
            print(f"  {entry['status']:12s} {entry['key']}  ${entry.get('cost_usd', 0):.3f}  "
                  f"{' '.join(entry.get('reviews') or [])} {entry.get('detail', '')[:80]}")

    print(f"Done: {counts}. Spent ${budget.spent:.2f}. Review with --sheet; drawings are in {OUT}.")


if __name__ == "__main__":
    main()
