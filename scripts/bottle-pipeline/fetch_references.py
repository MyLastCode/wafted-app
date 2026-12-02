"""Download the reference photos listed in a filled-in chrome-handover/bottles.json.

    python scripts/bottle-pipeline/fetch_references.py scripts/bottle-pipeline/chrome-handover/bottles.json

Saves each photo as references/<key>-<n>.<ext> (the names draw_bottles.py looks
for), checks that it really is an image of a usable size, and writes
references/sources.json recording where each one came from. Anything that fails
is reported and skipped. The photos stay local (gitignored).
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image

HERE = Path(__file__).resolve().parent
REFERENCES = HERE / "references"
MAX_BYTES = 12_000_000
MIN_HEIGHT = 250
EXT = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


def fetch(url: str, page: str) -> bytes:
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (reference-photo fetcher)",
        "Accept": "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5",
        # Some image CDNs only serve images to their own pages.
        **({"Referer": page} if page.startswith("http") else {}),
    })
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("larger than 12 MB")
    return data


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("handover", type=Path)
    ap.add_argument("--skip-host", action="append", default=["fimgs.net"],
                    help="image hosts not to download from (default: fimgs.net, Fragrantica's "
                         "image server, whose terms don't allow automated downloads)")
    args = ap.parse_args()
    skip = set(args.skip_host)

    items = json.loads(args.handover.read_text(encoding="utf-8"))
    REFERENCES.mkdir(parents=True, exist_ok=True)
    sources_path = REFERENCES / "sources.json"
    sources = json.loads(sources_path.read_text(encoding="utf-8")) if sources_path.exists() else {}
    saved = missing = 0

    for item in items:
        key = item["key"]
        n = 0
        for img in item.get("images") or []:
            url, page = img.get("url", ""), img.get("page", "")
            if not url.startswith(("http://", "https://")):
                print(f"  {key}: skipped a non-web URL")
                continue
            if urlparse(url).netloc in skip:
                continue
            try:
                data = fetch(url, page)
                with Image.open(io.BytesIO(data)) as im:
                    fmt, (w, h) = im.format, im.size
                    im.verify()  # a real, complete image file, not a page or an error
                if fmt not in EXT:
                    raise ValueError(f"unsupported format {fmt}")
                if h < MIN_HEIGHT:
                    raise ValueError(f"too small ({w}x{h})")
            except Exception as e:
                print(f"  {key}: couldn't use {url[:80]} ({e})")
                continue
            n += 1
            name = f"{key}-{n}.{EXT[fmt]}"
            (REFERENCES / name).write_bytes(data)
            sources[name] = {"url": url, "page": page, "size": [w, h]}
            saved += 1
        if n == 0:
            missing += 1
            print(f"  {key}: no usable photo{' - ' + item['note'] if item.get('note') else ''}")

    sources_path.write_text(json.dumps(sources, indent=1), encoding="utf-8")
    print(f"Saved {saved} photos to {REFERENCES}; {missing} bottles have none.")
    sys.exit(0)


if __name__ == "__main__":
    main()
