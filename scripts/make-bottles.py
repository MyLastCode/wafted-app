"""Writes the bottle illustrations added in 2026-12 (120x165, flat style matching
the hand-drawn ones in assets/bottles). The older 20 bottles were drawn by hand
and aren't generated here.

    python scripts/make-bottles.py assets/bottles

Then register new files in src/lib/bottleArt.ts.

No SVG arc commands (iOS's decoder misreads compact arc flags), gradient ids are
unique per bottle, and labels are wavy lines, never real wordmarks or logos.
"""
import sys
from pathlib import Path

OUT = Path(sys.argv[1])

HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 165" width="240" height="330">'


def r(x, y, w, h, fill, rx=0, stroke=None, sw=1, op=None):
    s = f'<rect x="{x}" y="{y}" width="{w}" height="{h}"'
    if rx:
        s += f' rx="{rx}"'
    s += f' fill="{fill}"'
    if op is not None:
        s += f' fill-opacity="{op}"'
    if stroke:
        s += f' stroke="{stroke}" stroke-width="{sw}"'
    return s + "/>"


def p(d, fill="none", stroke=None, sw=1, op=None, cap=None, sop=None):
    s = f'<path d="{d}" fill="{fill}"'
    if op is not None:
        s += f' fill-opacity="{op}"'
    if stroke:
        s += f' stroke="{stroke}" stroke-width="{sw}"'
        if cap:
            s += f' stroke-linecap="{cap}"'
        if sop is not None:
            s += f' stroke-opacity="{sop}"'
    return s + "/>"


def c(cx, cy, rad, fill, op=None, stroke=None, sw=1):
    s = f'<circle cx="{cx}" cy="{cy}" r="{rad}" fill="{fill}"'
    if op is not None:
        s += f' fill-opacity="{op}"'
    if stroke:
        s += f' stroke="{stroke}" stroke-width="{sw}"'
    return s + "/>"


def wave(x1, x2, y, color, sw=1.4, amp=1.0, step=4):
    """A line of 'label text': a gentle wave, like the existing art."""
    d = f"M{x1} {y}"
    x = x1
    up = True
    while x + step <= x2 + 0.01:
        mid = x + step / 2
        d += f" Q{mid:.1f} {y - amp if up else y + amp:.1f} {x + step:g} {y}"
        x += step
        up = not up
    return p(d, stroke=color, sw=sw, cap="round")


def hl(x, y, h, w=3, op=0.2):
    return r(x, y, w, h, "#ffffff", rx=w / 2, op=op)


def lg(gid, stops, horizontal=False):
    x2, y2 = ("1", "0") if horizontal else ("0", "1")
    st = "".join(f'<stop offset="{o}" stop-color="{col}"/>' for o, col in stops)
    return f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}">{st}</linearGradient>'


def svg(name, parts, defs=()):
    body = HEAD
    if defs:
        body += "\n<defs>" + "".join(defs) + "</defs>"
    body += "\n" + "\n".join(parts) + "\n</svg>\n"
    (OUT / f"{name}.svg").write_text(body, encoding="utf-8")


TORSO = ("M50 54 C40 56 30 58 26 66 C24 74 28 90 34 100 C38 110 38 122 36 132 "
         "C35 142 38 150 44 152 L76 152 C82 150 85 142 84 132 C82 122 82 110 86 100 "
         "C92 90 96 74 94 66 C90 58 80 56 70 54 Z")


def torso(name, can, can_dark, glass, stroke, stripes=None, gloss=0.6, can_edge=None):
    parts = [
        r(46, 14, 28, 30, can, rx=4, stroke=can_edge, sw=0.8), r(64, 14, 10, 30, can_dark, rx=4),
        r(46, 14, 28, 5, "#e3e6e9", rx=2.5), r(49, 44, 22, 10, can_dark),
        p(TORSO, fill=glass),
    ]
    defs = []
    if stripes:
        cid = f"t-{name}"
        defs.append(f'<clipPath id="{cid}"><path d="{TORSO}"/></clipPath>')
        bars = "".join(f'<rect x="20" y="{y}" width="80" height="5"/>' for y in range(66, 146, 12))
        parts.append(f'<g clip-path="url(#{cid})" fill="{stripes}">{bars}</g>')
    parts += [
        p(TORSO, stroke=stroke, sw=1.2),
        p("M33 70 C31 80 34 92 39 100", stroke="#ffffff", sw=3, cap="round", sop=gloss),
    ]
    svg(name, parts, defs)


def creed(name, glass, glass_stroke, liquid_top, liquid_bottom, cap, label_band, ink):
    gid = f"g-{name}"
    svg(name, [
        p("M46 50 L48 30 C49 18 53 12 60 12 C67 12 71 18 72 30 L74 50 Z", fill=cap),
        p("M51 47 L52 30 C53 21 55 17 58 15 C56 20 55 26 55 31 L55 47 Z", fill="#ffffff", op=0.3),
        r(46, 50, 28, 5, "#d6dadd"),
        r(22, 55, 76, 97, glass, rx=13, stroke=glass_stroke),
        r(26, 60, 68, 82, f"url(#{gid})", rx=10),
        wave(40, 80, 77, ink, sw=3, amp=2.2),
        r(22, 99, 76, 27, label_band),
        r(37, 103, 46, 19, "#f3f3f1", stroke="#a3a3a3", sw=0.6),
        wave(48, 72, 112.5, "#2a2a2c", sw=1.4, amp=1.1),
        hl(28, 61, 34, w=4, op=0.85),
        r(27, 134, 66, 13, "#d7dce0", rx=6),
    ], [lg(gid, [("0", liquid_top), ("1", liquid_bottom)])])


def private_blend(name, glass_top, glass_bottom, stroke):
    gid = f"g-{name}"
    svg(name, [
        r(42, 16, 36, 30, "#17171a", rx=2),
        r(42, 40, 36, 6, "#c9a45a"),
        hl(45, 19, 18, op=0.15),
        r(46, 46, 28, 8, "#c9a45a"),
        r(24, 54, 72, 96, f"url(#{gid})", rx=6, stroke=stroke, sw=1.2),
        r(38, 84, 44, 28, "#d8b56b", rx=1.5, stroke="#9d7c3a", sw=0.8),
        wave(45, 75, 93, "#3a2b12", sw=1.6, amp=1.1),
        wave(49, 71, 102, "#3a2b12", sw=1.1, amp=0.8),
        hl(28, 59, 82, w=3, op=0.22),
        r(24, 140, 72, 10, "#000000", rx=4, op=0.18),
    ], [lg(gid, [("0", glass_top), ("1", glass_bottom)])])


def replica(name, liquid_top, liquid_bottom):
    gid = f"g-{name}"
    svg(name, [
        r(44, 14, 32, 30, "#e7e3dc", rx=3, stroke="#b8b2a6", sw=0.8),
        hl(47, 17, 24, op=0.6),
        r(47, 44, 26, 8, "#cfcac0"),
        r(26, 52, 68, 98, "#f4f2ee", rx=5, stroke="#a9a49a", sw=1),
        r(29, 56, 62, 90, f"url(#{gid})", rx=3),
        r(35, 74, 50, 46, "#f8f6f1", rx=1),
        r(37.5, 76.5, 45, 41, "none", stroke="#b9b2a5", sw=0.6),
        wave(42, 74, 86, "#2e2b26", sw=1.5, amp=0.9),
        wave(42, 66, 95, "#2e2b26", sw=1.1, amp=0.7),
        wave(42, 78, 103, "#5a564d", sw=1, amp=0.6),
        wave(42, 62, 110, "#5a564d", sw=1, amp=0.6),
        hl(31, 58, 80, w=3, op=0.45),
    ], [lg(gid, [("0", liquid_top), ("1", liquid_bottom)])])


def born_in_roma(name, glass_top, glass_bottom, stud, stud_light, cap):
    gid = f"g-{name}"
    studs = []
    for row, y in enumerate(range(66, 146, 10)):
        offset = 5 if row % 2 else 0
        for x in range(32 + offset, 90, 10):
            studs.append(p(f"M{x} {y - 3} L{x + 3} {y} L{x} {y + 3} L{x - 3} {y} Z", fill=stud))
            studs.append(p(f"M{x} {y - 3} L{x + 3} {y} L{x} {y} Z", fill=stud_light, op=0.7))
    svg(name, [
        r(43, 12, 34, 34, cap, rx=4),
        hl(46, 15, 26, op=0.18),
        r(46, 46, 28, 6, stud),
        r(26, 52, 68, 98, f"url(#{gid})", rx=8, stroke=stud, sw=1),
        *studs,
        hl(29, 56, 88, w=3, op=0.2),
    ], [lg(gid, [("0", glass_top), ("1", glass_bottom)])])


def main():
    OUT.mkdir(parents=True, exist_ok=True)

    # --- Jean Paul Gaultier: the torso, recoloured.
    torso("jpg-ultra-male", "#161a22", "#0e1118", "#2c3d5c", "#0f1a2e", stripes="#11151d", gloss=0.35, can_edge="#6b7380")
    torso("jpg-le-beau", "#c8a96b", "#a88a4f", "#4f8a4e", "#2e5a2f", stripes=None, gloss=0.45)

    # --- Creed: same silhouette as Aventus.
    creed("creed-green-irish-tweed", "#eef1f3", "#8e979e", "#c9e2c4", "#7fae78", "#c8ccd0", "#2f5a35", "#1f3d24")
    creed("creed-silver-mountain-water", "#eef1f3", "#8e979e", "#e6edf3", "#b8c8d6", "#c8ccd0", "#5d6f80", "#4a5866")

    # --- Tom Ford Private Blend.
    private_blend("tom-ford-oud-wood", "#6b4a33", "#3c271a", "#2a1a10")
    private_blend("tom-ford-lost-cherry", "#9a1f2c", "#5c0e17", "#3d0a10")

    # --- Maison Margiela Replica.
    replica("margiela-jazz-club", "#d7a35a", "#a8692b")
    replica("margiela-by-the-fireplace", "#b06a32", "#6e3a17")

    # --- Valentino Born in Roma (studded).
    born_in_roma("valentino-born-in-roma-uomo", "#2a2a2e", "#111114", "#3c3c42", "#8b8b95", "#18181b")
    born_in_roma("valentino-born-in-roma-donna", "#f3cfd3", "#e3a8b0", "#d48f99", "#fbe6e9", "#e7b3bb")

    # --- YSL Y: tall dark glass, metal chevron plate.
    svg("ysl-y", [
        r(38, 14, 44, 22, "#c7ccd1", rx=2), r(38, 14, 44, 5, "#e2e5e8", rx=2), r(72, 14, 10, 22, "#a9afb5", rx=2),
        r(42, 36, 36, 8, "#9aa1a8"),
        r(32, 44, 56, 106, "url(#g-ysly)", rx=4, stroke="#0d1420", sw=1.2),
        p("M45 70 L60 92 L75 70 L69 70 L60 83 L51 70 Z", fill="#d3d7db"),
        r(57, 90, 6, 34, "#d3d7db"),
        hl(36, 48, 96, op=0.18),
    ], [lg("g-ysly", [("0", "#26344a"), ("1", "#0f1724")])])

    # --- YSL Black Opium: glossy black, glitter.
    sparkles = [c(x, y, s, col) for x, y, s, col in [
        (40, 70, 1.2, "#f2a7c3"), (52, 84, 0.9, "#e8c37a"), (70, 66, 1.1, "#f2a7c3"), (78, 92, 0.8, "#ffffff"),
        (44, 104, 1, "#e8c37a"), (62, 112, 1.3, "#f2a7c3"), (80, 124, 1, "#e8c37a"), (48, 132, 0.9, "#ffffff"),
        (66, 136, 1.1, "#f2a7c3"), (36, 120, 0.8, "#ffffff"), (58, 74, 0.7, "#ffffff"), (74, 108, 0.9, "#ffffff")]]
    svg("ysl-black-opium", [
        r(46, 16, 28, 26, "#111113", rx=3), r(46, 38, 28, 4, "#e58fb1"), hl(49, 19, 18, op=0.15),
        r(48, 42, 24, 8, "#2a2a2e"),
        r(28, 50, 64, 100, "url(#g-bo)", rx=12, stroke="#000000", sw=1),
        *sparkles,
        wave(44, 76, 98, "#e58fb1", sw=1.6, amp=1.1),
        hl(32, 56, 84, op=0.22),
    ], [lg("g-bo", [("0", "#2b2a30"), ("1", "#08080a")])])

    # --- Prada Luna Rossa Carbon: gunmetal with the red line.
    svg("prada-luna-rossa-carbon", [
        r(40, 12, 40, 30, "#5b6066", rx=2), *[r(40, 16 + i * 6, 40, 2, "#3e4247") for i in range(4)],
        r(44, 42, 32, 8, "#8b9096"),
        r(30, 50, 60, 100, "url(#g-lrc)", rx=3, stroke="#2a2d31", sw=1),
        wave(44, 76, 78, "#d9dcdf", sw=1.6, amp=1),
        r(30, 132, 60, 3, "#d0242b"),
        hl(34, 54, 74, op=0.2),
    ], [lg("g-lrc", [("0", "#4a4f55"), ("1", "#1f2226")], horizontal=True)])

    # --- Armani Code: black stone, silver collar.
    svg("armani-code", [
        r(44, 18, 32, 26, "#151517", rx=6), hl(47, 21, 18, op=0.15),
        r(42, 44, 36, 7, "#c3c8cd"),
        p("M30 51 L90 51 C96 51 98 56 98 62 L98 138 C98 146 94 150 86 150 L34 150 C26 150 22 146 22 138 L22 62 C22 56 24 51 30 51 Z",
          fill="url(#g-ac)", stroke="#000000", sw=1),
        r(50, 98, 20, 2, "#c3c8cd"),
        wave(46, 74, 106, "#c3c8cd", sw=1.3, amp=0.8),
        hl(27, 58, 82, op=0.2),
    ], [lg("g-ac", [("0", "#2d2e33"), ("1", "#0b0b0d")])])

    # --- Emporio Armani Stronger With You: rounded grey bottle, red band.
    svg("armani-stronger-with-you", [
        r(46, 18, 28, 24, "#9aa1a8", rx=4), r(46, 18, 28, 5, "#c7ccd1", rx=2.5),
        r(48, 42, 24, 8, "#6b7178"),
        r(28, 50, 64, 100, "url(#g-swy)", rx=26, stroke="#3b3f45", sw=1),
        r(28, 92, 64, 12, "#8e2b2b"),
        wave(44, 76, 120, "#e9ecef", sw=1.4, amp=0.9),
        hl(34, 60, 76, op=0.25),
    ], [lg("g-swy", [("0", "#6f767e"), ("1", "#3b3f45")], horizontal=True)])

    # --- Miss Dior: square bottle, pink juice, the bow.
    svg("dior-miss-dior", [
        p("M48 8 L72 8 L78 18 L72 34 L48 34 L42 18 Z", fill="#e9d8dc", stroke="#b89aa2", sw=0.8),
        p("M48 8 L60 8 L58 34 L48 34 L42 18 Z", fill="#ffffff", op=0.35),
        r(48, 34, 24, 10, "#cfd3d7"),
        p("M60 44 C52 36 40 38 42 46 C44 52 54 50 60 46 Z", fill="#7c8590"),
        p("M60 44 C68 36 80 38 78 46 C76 52 66 50 60 46 Z", fill="#7c8590"),
        p("M58 46 L54 58 L58 57 Z M62 46 L66 58 L62 57 Z", fill="#6a737d"),
        c(60, 45, 3, "#5f6770"),
        r(26, 52, 68, 98, "#f7e3e7", rx=4, stroke="#c9a1aa", sw=1),
        r(30, 56, 60, 90, "url(#g-md)", rx=2),
        r(40, 86, 40, 12, "#ffffff", op=0.55),
        wave(45, 75, 92, "#7a3b4a", sw=1.4, amp=0.8),
        hl(31, 58, 82, op=0.5),
    ], [lg("g-md", [("0", "#f5c3cc"), ("1", "#e48b9c")])])

    # --- Dior Homme Intense: tall slim grey column.
    svg("dior-homme-intense", [
        r(46, 10, 28, 30, "#141518", rx=2, stroke="#6b7078", sw=0.8), r(46, 10, 28, 4, "#4a4d53", rx=2), hl(49, 14, 22, op=0.14),
        r(48, 40, 24, 7, "#b3b8be"),
        r(36, 47, 48, 103, "url(#g-dhi)", rx=3, stroke="#3d4045", sw=1),
        r(40, 51, 40, 95, "#2e3136", op=0.35),
        wave(46, 74, 104, "#eef0f2", sw=1.5, amp=0.9),
        hl(39, 52, 92, op=0.22),
    ], [lg("g-dhi", [("0", "#7d8289"), ("1", "#3f4349")])])

    # --- Chanel Coco Mademoiselle: Chanel rectangle, faceted cap, amber.
    svg("chanel-coco-mademoiselle", [
        p("M48 14 L72 14 L80 22 L80 38 L72 46 L48 46 L40 38 L40 22 Z", fill="#edf0f2", stroke="#a9b0b6", sw=1.4),
        p("M48 14 L53 46 M72 14 L67 46 M40 30 L80 30", stroke="#c3c9ce", sw=0.8),
        r(48, 46, 24, 6, "#d7dbdf"),
        r(22, 52, 76, 98, "#f6ede2", rx=3, stroke="#b8a68f", sw=1.2),
        r(26, 56, 68, 90, "url(#g-ccm)", rx=2),
        r(38, 82, 44, 30, "#fbfaf7", stroke="#2b2b2b", sw=0.6),
        wave(44, 76, 92, "#1c1c1c", sw=1.6, amp=0.9),
        wave(48, 72, 102, "#1c1c1c", sw=1.1, amp=0.7),
        hl(27, 58, 82, op=0.55),
    ], [lg("g-ccm", [("0", "#f0c79b"), ("1", "#d4935f")])])

    # --- Chanel Allure Homme Sport: slim, white cap.
    svg("chanel-allure-homme-sport", [
        r(44, 12, 32, 30, "#f4f5f6", rx=5, stroke="#c3c8cd", sw=0.8), hl(47, 15, 22, op=0.8),
        r(47, 42, 26, 7, "#c9ced3"),
        r(32, 49, 56, 101, "#eef3f7", rx=10, stroke="#a7b0b9", sw=1),
        r(35, 52, 50, 94, "url(#g-ahs)", rx=8),
        r(40, 88, 40, 20, "#ffffff", rx=1, op=0.85),
        wave(45, 75, 97, "#1c1c1c", sw=1.4, amp=0.8),
        hl(37, 55, 86, op=0.6),
    ], [lg("g-ahs", [("0", "#e6f0f8"), ("1", "#b9cfe1")])])

    # --- Azzaro The Most Wanted: metallic red, ridged like a lighter.
    svg("azzaro-the-most-wanted", [
        r(42, 14, 36, 30, "#c9ced3", rx=3), r(42, 14, 36, 5, "#e3e6e9", rx=2.5), r(68, 14, 10, 30, "#a7adb3", rx=3),
        r(46, 44, 28, 7, "#8d939a"),
        r(28, 51, 64, 99, "url(#g-tmw)", rx=6, stroke="#5a1411", sw=1),
        *[r(28, y, 64, 1.6, "#000000", op=0.18) for y in range(60, 146, 7)],
        r(40, 92, 40, 14, "#2a0e0c", op=0.7, rx=1),
        wave(46, 74, 99, "#f2d3c8", sw=1.3, amp=0.8),
        hl(32, 55, 90, op=0.3),
    ], [lg("g-tmw", [("0", "#d94b2b"), ("0.5", "#b52a1d"), ("1", "#7a1712")], horizontal=True)])

    # --- Rabanne Invictus: the trophy.
    svg("rabanne-invictus", [
        r(48, 12, 24, 22, "#c9ced3", rx=3), r(48, 12, 24, 4, "#e6e9ec", rx=2),
        r(44, 34, 32, 8, "#a8aeb5", rx=2),
        p("M30 42 L90 42 L84 112 C82 122 72 126 60 126 C48 126 38 122 36 112 Z", fill="url(#g-inv)", stroke="#4d5a68", sw=1),
        p("M30 50 C18 52 16 72 32 80", stroke="#b7bec6", sw=4, cap="round"),
        p("M90 50 C102 52 104 72 88 80", stroke="#b7bec6", sw=4, cap="round"),
        r(52, 126, 16, 10, "#a8aeb5"),
        r(38, 136, 44, 14, "#c9ced3", rx=3), r(38, 136, 44, 4, "#e6e9ec", rx=2),
        wave(46, 74, 76, "#f4f7fa", sw=1.6, amp=1),
        hl(38, 48, 60, op=0.35),
    ], [lg("g-inv", [("0", "#d9e3ec"), ("1", "#8ea4ba")])])

    # --- Dolce&Gabbana Light Blue: frosted glass, sky-blue cap.
    svg("dg-light-blue", [
        r(44, 12, 32, 32, "#9fd0ef", rx=3), r(44, 12, 32, 5, "#c7e5f7", rx=2.5), r(66, 12, 10, 32, "#7fb7dc", rx=3),
        r(47, 44, 26, 7, "#d6e1e8"),
        r(30, 51, 60, 99, "#edf3f6", rx=4, stroke="#b4c3cd", sw=1),
        r(34, 55, 52, 91, "url(#g-dglb)", rx=3),
        r(42, 92, 36, 16, "#ffffff", op=0.7, rx=1),
        wave(47, 73, 100, "#2a4a63", sw=1.3, amp=0.8),
        hl(35, 57, 84, op=0.5),
    ], [lg("g-dglb", [("0", "#f1f6f8"), ("1", "#d9e8ef")])])

    # --- Gucci Bloom: pink lacquer.
    svg("gucci-bloom", [
        r(44, 14, 32, 30, "#e7a3b1", rx=4), r(44, 14, 32, 5, "#f3c7d0", rx=2.5), r(66, 14, 10, 30, "#d28a99", rx=4),
        r(48, 44, 24, 6, "#d8c08f"),
        r(28, 50, 64, 100, "url(#g-gb)", rx=8, stroke="#c27b8b", sw=1),
        r(36, 82, 48, 30, "#fbe9ed", rx=2),
        wave(44, 76, 92, "#7b2f40", sw=1.5, amp=0.9),
        wave(48, 72, 102, "#7b2f40", sw=1.1, amp=0.7),
        hl(32, 56, 86, op=0.4),
    ], [lg("g-gb", [("0", "#f6c9d3"), ("1", "#e29bab")])])

    # --- Hermès Terre d'Hermès: heavy square glass, amber, orange cap.
    svg("hermes-terre-dhermes", [
        r(42, 18, 36, 26, "#e07a2f", rx=2), r(42, 18, 36, 4, "#f0a265", rx=2), r(70, 18, 8, 26, "#b85f20", rx=2),
        r(46, 44, 28, 7, "#c9ced3"),
        r(22, 51, 76, 99, "#f2e6d6", rx=6, stroke="#a88b63", sw=1.4),
        r(28, 57, 64, 87, "url(#g-tdh)", rx=3),
        r(38, 88, 44, 18, "#f8f1e7", op=0.9),
        wave(45, 75, 97, "#5b3415", sw=1.4, amp=0.8),
        hl(29, 59, 80, op=0.45),
    ], [lg("g-tdh", [("0", "#e0a35c"), ("1", "#b8702e")])])

    # --- Viktor&Rolf Spicebomb: the grenade.
    segs = [p(f"M{x} 62 L{x} 146", stroke="#000000", sw=1.2, sop=0.35) for x in (44, 60, 76)]
    rings = [p(f"M26 {y} L94 {y}", stroke="#000000", sw=1.2, sop=0.35) for y in (84, 106, 128)]
    svg("vr-spicebomb", [
        p("M72 26 C86 22 92 30 88 44 L84 44 C86 34 82 29 72 31 Z", fill="#b9bfc5"),
        c(80, 26, 6, "none", stroke="#c9ced3", sw=2.4),
        r(48, 22, 24, 22, "#a9afb5", rx=3), r(48, 22, 24, 4, "#d3d7db", rx=2),
        r(46, 44, 28, 10, "#7d838a"),
        p("M60 54 C84 54 96 72 96 100 C96 130 82 152 60 152 C38 152 24 130 24 100 C24 72 36 54 60 54 Z",
          fill="url(#g-sb)", stroke="#16181b", sw=1.2),
        *segs, *rings,
        hl(32, 72, 54, op=0.22),
    ], [lg("g-sb", [("0", "#4a4f56"), ("1", "#15171a")], horizontal=True)])

    # --- Ariana Grande Cloud: lilac body, cloud cap.
    svg("ariana-grande-cloud", [
        c(48, 34, 11, "#f4f1fb"), c(62, 28, 13, "#f4f1fb"), c(75, 35, 10, "#f4f1fb"),
        r(40, 34, 44, 10, "#f4f1fb", rx=5),
        p("M40 40 C46 44 76 44 84 40", stroke="#d7d0ea", sw=1.2),
        c(57, 25, 4, "#ffffff", op=0.9),
        r(48, 44, 24, 8, "#c9c0e3"),
        r(26, 52, 68, 98, "url(#g-agc)", rx=26, stroke="#a99ccf", sw=1),
        wave(44, 76, 100, "#ffffff", sw=1.6, amp=1),
        hl(34, 62, 72, op=0.5),
    ], [lg("g-agc", [("0", "#d9d3f2"), ("1", "#a8b7e6")])])

    # --- Kayali Vanilla 28: faceted hexagon, gem cap.
    svg("kayali-vanilla-28", [
        p("M60 8 L74 18 L70 38 L50 38 L46 18 Z", fill="#e9b6d6", stroke="#b97da3", sw=0.8),
        p("M60 8 L60 38 M46 18 L74 18", stroke="#ffffff", sw=0.8, sop=0.6),
        r(50, 38, 20, 10, "#d9b26c"),
        p("M40 48 L80 48 L96 72 L96 128 L80 150 L40 150 L24 128 L24 72 Z", fill="url(#g-kv)", stroke="#a7742e", sw=1.2),
        p("M40 48 L46 72 L46 128 L40 150 M80 48 L74 72 L74 128 L80 150 M46 72 L74 72 M46 128 L74 128",
          stroke="#ffffff", sw=0.8, sop=0.35),
        wave(50, 70, 100, "#5a3a12", sw=1.6, amp=1),
        hl(28, 76, 48, op=0.35),
    ], [lg("g-kv", [("0", "#f3d39a"), ("1", "#c98d3f")])])

    # --- Initio Side Effect: tall dark burgundy, heavy black cap.
    svg("initio-side-effect", [
        r(40, 10, 40, 34, "#121214", rx=2), hl(43, 13, 26, op=0.12),
        r(46, 44, 28, 6, "#b8975a"),
        r(34, 50, 52, 100, "url(#g-ise)", rx=3, stroke="#1d0b0e", sw=1),
        r(34, 98, 52, 3, "#b8975a"),
        wave(44, 76, 112, "#d9c08f", sw=1.3, amp=0.8),
        hl(37, 54, 90, op=0.2),
    ], [lg("g-ise", [("0", "#6b1a24"), ("1", "#2a0a0f")])])

    # --- Lattafa Khamrah: cognac glass, gold dome cap.
    svg("lattafa-khamrah", [
        p("M44 44 C44 26 52 14 60 12 C68 14 76 26 76 44 Z", fill="url(#g-khc)"),
        p("M50 40 C50 30 54 22 60 18", stroke="#fff3c4", sw=1.4, cap="round", sop=0.7),
        p("M44 36 C52 32 68 32 76 36", stroke="#8a6421", sw=1),
        r(42, 44, 36, 7, "#b8913e"),
        r(26, 51, 68, 99, "url(#g-kh)", rx=10, stroke="#4a1f0e", sw=1.2),
        p("M40 80 C46 72 74 72 80 80 C74 88 46 88 40 80 Z", fill="none", stroke="#d6b05a", sw=1.2),
        wave(46, 74, 104, "#e8cf8e", sw=1.5, amp=0.9),
        hl(31, 58, 84, op=0.25),
    ], [lg("g-kh", [("0", "#a24a22"), ("1", "#5e2410")]),
        lg("g-khc", [("0", "#e9c46a"), ("1", "#a77d2c")], horizontal=True)])

    # --- Armaf Club de Nuit Intense Man: black, ribbed silver cap.
    svg("armaf-club-de-nuit-intense-man", [
        r(42, 12, 36, 32, "#c4c9ce", rx=3), *[r(42, y, 36, 1.4, "#8f959c") for y in range(17, 43, 5)],
        r(46, 44, 28, 7, "#2a2b2f"),
        r(28, 51, 64, 99, "url(#g-cdn)", rx=4, stroke="#000000", sw=1),
        r(38, 90, 44, 22, "#c4c9ce", rx=1.5),
        wave(45, 75, 101, "#1d1e21", sw=1.4, amp=0.8),
        hl(32, 55, 88, op=0.18),
    ], [lg("g-cdn", [("0", "#2e3034"), ("1", "#0c0c0e")])])

    # --- Byredo Gypsy Water: clear cylinder, black knob.
    svg("byredo-gypsy-water", [
        c(60, 26, 15, "#121214"), c(55, 21, 4, "#ffffff", op=0.18),
        r(50, 40, 20, 10, "#e8e5df"),
        r(30, 50, 60, 100, "#f6f4ef", rx=8, stroke="#b5b0a6", sw=1),
        r(34, 54, 52, 92, "url(#g-bgw)", rx=6),
        r(30, 88, 60, 24, "#ffffff"),
        wave(42, 78, 96, "#121214", sw=1.6, amp=0.8),
        wave(48, 72, 104, "#121214", sw=1, amp=0.6),
        hl(35, 56, 28, op=0.6), hl(35, 116, 26, op=0.6),
    ], [lg("g-bgw", [("0", "#f8f1e2"), ("1", "#ecdcbb")])])

    # --- Parfums de Marly Delina: pink ribbed glass, gold cap.
    ribs = [r(x, 54, 2.2, 92, "#ffffff", op=0.3) for x in range(33, 88, 7)]
    svg("pdm-delina", [
        r(44, 14, 32, 30, "url(#g-pdmc)", rx=3), r(44, 14, 32, 4, "#f6e3b4", rx=2),
        c(60, 29, 6, "none", stroke="#8a6a2a", sw=1),
        r(47, 44, 26, 8, "#e9d2a0"),
        r(28, 52, 64, 98, "url(#g-pdm)", rx=8, stroke="#c98aa2", sw=1),
        *ribs,
        wave(46, 74, 100, "#8a3d5a", sw=1.4, amp=0.8),
    ], [lg("g-pdm", [("0", "#f9d3e0"), ("1", "#e8a0bb")]),
        lg("g-pdmc", [("0", "#e9c97a"), ("1", "#b8913e")], horizontal=True)])

    # --- Carolina Herrera Bad Boy: the lightning bolt.
    svg("ch-bad-boy", [
        r(52, 10, 16, 18, "#c9ced3", rx=2), r(52, 10, 16, 3, "#e6e9ec", rx=1.5),
        p("M56 28 L80 28 L66 72 L84 72 L44 152 L54 98 L36 98 Z", fill="url(#g-bb)", stroke="#0b1324", sw=1.2),
        p("M60 34 L72 34 L62 66", stroke="#ffffff", sw=2, cap="round", sop=0.35),
        p("M52 84 L60 84", stroke="#c9ced3", sw=1.4, cap="round"),
    ], [lg("g-bb", [("0", "#24324d"), ("1", "#0b1220")], horizontal=True)])

    # --- Montblanc Explorer: round flask, leather brown, compass ring.
    svg("montblanc-explorer", [
        r(46, 14, 28, 28, "#c4c9ce", rx=4), r(46, 14, 28, 5, "#e3e6e9", rx=2.5), r(66, 14, 8, 28, "#a2a8ae", rx=4),
        r(49, 42, 22, 10, "#8f959c"),
        p("M60 52 C84 52 98 70 98 98 C98 128 84 150 60 150 C36 150 22 128 22 98 C22 70 36 52 60 52 Z",
          fill="url(#g-mbe)", stroke="#3a2412", sw=1.2),
        c(60, 100, 18, "none", stroke="#d7c3a1", sw=1.4),
        p("M60 86 L64 100 L60 114 L56 100 Z", fill="#d7c3a1"),
        hl(30, 74, 46, op=0.25),
    ], [lg("g-mbe", [("0", "#8a5a33"), ("1", "#4e2f17")], horizontal=True)])

    # --- Burberry Her: square glass, lilac juice, check-pattern cap.
    check = [r(44, y, 32, 1.4, "#5a4636", op=0.6) for y in (20, 28, 36)] + \
            [r(x, 14, 1.4, 30, "#5a4636", op=0.6) for x in (52, 60, 68)] + \
            [r(44, 31.5, 32, 1, "#c2342f", op=0.7), r(63.5, 14, 1, 30, "#c2342f", op=0.7)]
    svg("burberry-her", [
        r(44, 14, 32, 30, "#d8c29d", rx=3), *check,
        r(47, 44, 26, 8, "#e2e2e2"),
        r(24, 52, 72, 98, "#f6eef4", rx=6, stroke="#b9a3b8", sw=1.2),
        r(29, 57, 62, 88, "url(#g-bh)", rx=3),
        r(38, 90, 44, 16, "#ffffff", op=0.7),
        wave(46, 74, 98, "#4a2f4a", sw=1.4, amp=0.8),
        hl(30, 59, 82, op=0.5),
    ], [lg("g-bh", [("0", "#efc5dc"), ("1", "#c890c8")])])


main()
