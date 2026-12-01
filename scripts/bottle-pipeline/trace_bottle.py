"""Free, no-AI bottle drawing: trace a product photo into the house style.

Separates the bottle from a plain backdrop, measures its outline row by row,
splits it into cap / collar / body from the width profile, samples each part's
real colours, finds a bright label block, and writes a flat 120x165 SVG in the
same style as assets/bottles (wavy lines instead of label text: nothing is
copied from the label).

Works best on clean product shots (one bottle, plain or gradient backdrop,
straight-on). Fine details such as facets or studs aren't recovered; the
silhouette, proportions and colours are.

    python scripts/bottle-pipeline/trace_bottle.py photo.jpg out.svg --key dior-sauvage
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

from PIL import Image

H = 400  # working height in pixels
TOP, BOTTOM, CENTER_X, MAX_W = 10, 152, 60, 100  # canvas placement


def load(path: Path) -> Image.Image:
    img = Image.open(path)
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
        img = Image.alpha_composite(bg, img)
    img = img.convert("RGB")
    return img.resize((max(1, round(img.width * H / img.height)), H))


def dist(a, b) -> int:
    return abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2])


def foreground(img: Image.Image, step_tol: int = 14, bg_tol: int = 90) -> list[list[bool]]:
    """True where the bottle is: everything the backdrop flood-fill can't reach."""
    w, h = img.size
    px = img.load()
    border = [px[x, 0] for x in range(w)] + [px[x, h - 1] for x in range(w)] + \
             [px[0, y] for y in range(h)] + [px[w - 1, y] for y in range(h)]
    bg = tuple(sorted(c[i] for c in border)[len(border) // 2] for i in range(3))
    seen = [[False] * w for _ in range(h)]
    q = deque()
    for x in range(w):
        q.extend([(x, 0), (x, h - 1)])
    for y in range(h):
        q.extend([(0, y), (w - 1, y)])
    for x, y in q:
        seen[y][x] = True
    while q:
        x, y = q.popleft()
        c = px[x, y]
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny][nx]:
                n = px[nx, ny]
                if dist(n, c) < step_tol and dist(n, bg) < bg_tol:
                    seen[ny][nx] = True
                    q.append((nx, ny))
    return [[not s for s in row] for row in seen]


def profile(mask) -> dict[int, tuple[int, int]]:
    """Row -> (left, right) of the widest solid run (ignores specks and shadows)."""
    rows = {}
    for y, row in enumerate(mask):
        best, run_start = None, None
        for x, v in enumerate(row + [False]):
            if v and run_start is None:
                run_start = x
            elif not v and run_start is not None:
                if best is None or x - run_start > best[1] - best[0]:
                    best = (run_start, x - 1)
                run_start = None
        if best and best[1] - best[0] >= 3:
            rows[y] = best
    # Smooth each edge with a running median, so JPEG noise doesn't wobble the outline.
    ys = sorted(rows)
    smooth = {}
    for i, y in enumerate(ys):
        win = [rows[v] for v in ys[max(0, i - 3): i + 4]]
        smooth[y] = (sorted(l for l, _ in win)[len(win) // 2], sorted(r for _, r in win)[len(win) // 2])
    return smooth


def segments(prof):
    """Split rows into cap, collar and body from the width profile."""
    ys = sorted(prof)
    width = {y: prof[y][1] - prof[y][0] for y in ys}
    body_w = sorted(width.values())[int(len(ys) * 0.9)]
    # Body: from the bottom up, while the bottle stays at least 60% of its full width.
    y = ys[-1]
    while y - 1 in width and width[y - 1] >= 0.6 * body_w:
        y -= 1
    body = (y, ys[-1])
    above = [v for v in ys if v < body[0]]
    if not above:
        return None, None, body
    cap_w = max(width[v] for v in above)
    cap_rows = [v for v in above if width[v] >= 0.8 * cap_w]
    cap = (min(cap_rows), max(cap_rows))
    collar = (cap[1] + 1, body[0] - 1) if body[0] - cap[1] > 2 else None
    return cap, collar, body


def median_colour(img, prof, rows, inset=0.2, skip_bright=False):
    px = img.load()
    vals = []
    for y in range(rows[0], rows[1] + 1):
        if y not in prof:
            continue
        l, r = prof[y]
        m = round((r - l) * inset)
        for x in range(l + m, r - m + 1, 2):
            c = px[x, y]
            if skip_bright and min(c) > 215:
                continue
            vals.append(c)
    if not vals:
        return (200, 200, 200)
    return tuple(sorted(v[i] for v in vals)[len(vals) // 2] for i in range(3))


def label_box(img, prof, body):
    """Bounding box of a bright, near-white block in the middle of the body."""
    px = img.load()
    hits = []
    for y in range(body[0], body[1] + 1):
        l, r = prof.get(y, (0, 0))
        cx, half = (l + r) / 2, (r - l) * 0.4
        xs = [x for x in range(int(cx - half), int(cx + half)) if min(px[x, y]) > 222]
        if len(xs) > (r - l) * 0.25:
            hits.append((y, min(xs), max(xs)))
    if not hits or len(hits) < (body[1] - body[0]) * 0.12:
        return None
    ys = [h[0] for h in hits]
    return min(h[1] for h in hits), min(ys), max(h[2] for h in hits), max(ys)


def hexc(c) -> str:
    return "#%02x%02x%02x" % c


def shade(c, f) -> tuple[int, int, int]:
    return tuple(max(0, min(255, round(v * f))) for v in c)


def outline_path(prof, rows, tx, every=4) -> str:
    ys = [y for y in range(rows[0], rows[1] + 1, every) if y in prof] + [rows[1]]
    ys = [y for y in dict.fromkeys(ys) if y in prof]
    left = [f"{tx(prof[y][0], y)}" for y in ys]
    right = [f"{tx(prof[y][1], y)}" for y in reversed(ys)]
    pts = left + right
    return "M" + " L".join(pts) + " Z"


def wave(x1, x2, y, colour, sw, amp=1.0, step=4.0) -> str:
    d, x, up = f"M{x1:.1f} {y:.1f}", x1, True
    while x + step <= x2 + 0.01:
        d += f" Q{x + step / 2:.1f} {y - amp if up else y + amp:.1f} {x + step:.1f} {y:.1f}"
        x, up = x + step, not up
    return f'<path d="{d}" fill="none" stroke="{colour}" stroke-width="{sw}" stroke-linecap="round"/>'


def trace(photo: Path, key: str) -> str:
    img = load(photo)
    mask = foreground(img)
    prof = profile(mask)
    if len(prof) < 40:
        raise SystemExit("couldn't find a bottle: is it on a plain backdrop?")
    cap, collar, body = segments(prof)
    ys = sorted(prof)
    top, bottom = ys[0], ys[-1]
    xs = [v for y in ys for v in prof[y]]
    scale = min((BOTTOM - TOP) / (bottom - top), MAX_W / (max(xs) - min(xs)))
    mid = (min(xs) + max(xs)) / 2

    def tx(x, y):
        return f"{CENTER_X + (x - mid) * scale:.1f} {BOTTOM - (bottom - y) * scale:.1f}"

    def X(x):
        return CENTER_X + (x - mid) * scale

    def Y(y):
        return BOTTOM - (bottom - y) * scale

    p = key[:24]
    glass = median_colour(img, prof, body, inset=0.06)
    liquid = median_colour(img, prof, body, inset=0.25, skip_bright=True)
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 165" width="240" height="330">',
             f'<defs><linearGradient id="{p}-b" x1="0" y1="0" x2="1" y2="0">'
             f'<stop offset="0" stop-color="{hexc(shade(liquid, 0.85))}"/>'
             f'<stop offset="0.5" stop-color="{hexc(liquid)}"/>'
             f'<stop offset="1" stop-color="{hexc(shade(liquid, 0.85))}"/></linearGradient></defs>']
    if cap:
        cc = median_colour(img, prof, cap, inset=0.15)
        parts.append(f'<path d="{outline_path(prof, cap, tx)}" fill="{hexc(cc)}" '
                     f'stroke="{hexc(shade(cc, 0.7))}" stroke-width="0.9"/>')
    if collar:
        kc = median_colour(img, prof, collar, inset=0.15)
        parts.append(f'<path d="{outline_path(prof, collar, tx)}" fill="{hexc(kc)}" '
                     f'stroke="{hexc(shade(kc, 0.7))}" stroke-width="0.7"/>')
    parts.append(f'<path d="{outline_path(prof, body, tx)}" fill="url(#{p}-b)" '
                 f'stroke="{hexc(shade(glass, 0.72))}" stroke-width="1.1"/>')
    box = label_box(img, prof, body)
    ink = "#2a2a2c" if sum(liquid) > 360 or box else "#f4f4f2"
    if box:
        l, t, r, b = box
        parts.append(f'<rect x="{X(l):.1f}" y="{Y(t):.1f}" width="{(r - l) * scale:.1f}" '
                     f'height="{(b - t) * scale:.1f}" fill="#fbfbfa" stroke="#b8b8b8" stroke-width="0.4"/>')
        lx1, lx2 = X(l) + (r - l) * scale * 0.15, X(r) - (r - l) * scale * 0.15
        for i, f in enumerate((0.3, 0.55, 0.78)):
            parts.append(wave(lx1, lx2 if i != 1 else lx2, Y(t) + (b - t) * scale * f, ink,
                              2.2 if i == 1 else 1.1, 1.2 if i == 1 else 0.7))
    else:
        cy = Y(body[0]) + (Y(body[1]) - Y(body[0])) * 0.4
        bl, br = prof[(body[0] + body[1]) // 2]
        x1, x2 = X(bl) + (br - bl) * scale * 0.22, X(br) - (br - bl) * scale * 0.22
        parts.append(wave(x1, x2, cy, ink, 1.4, 0.9))
        parts.append(wave(x1 + 3, x2 - 3, cy + 9, ink, 2.6, 1.5))
    bl, _ = prof[body[0] + (body[1] - body[0]) // 4]
    parts.append(f'<rect x="{X(bl) + 4:.1f}" y="{Y(body[0]) + 6:.1f}" width="3" '
                 f'height="{(body[1] - body[0]) * scale * 0.8:.1f}" rx="1.5" fill="#ffffff" fill-opacity="0.45"/>')
    parts.append("</svg>")
    return "\n".join(parts) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("photo", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--key", required=True, help="file stem, also the id prefix")
    args = ap.parse_args()
    args.out.write_text(trace(args.photo, args.key), encoding="utf-8")
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
