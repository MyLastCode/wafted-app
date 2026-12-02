"""The 55 app bottles, redrawn from reference photos (2026-12).

Each bottle is a short spec built on shared helpers. Proportions come from the
photos: `ratio` is the bottle's height / width, and organic outlines (torsos,
amphoras, trophies, grenades) use the width profile measured at 20 heights.
Colours are sampled from the photos. Labels are wavy lines, never real text.

    python scripts/bottle-pipeline/redraw_from_refs.py          # all, into out/
    python scripts/bottle-pipeline/redraw_from_refs.py ysl-y    # just these
"""

from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 165" width="240" height="330">'


# ---------- primitives ----------

def f(v: float) -> str:
    return f"{v:.1f}".rstrip("0").rstrip(".")


def rect(x, y, w, h, fill, rx=0, stroke=None, sw=1.0, op=None):
    s = f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}"'
    if rx:
        s += f' rx="{f(rx)}"'
    s += f' fill="{fill}"'
    if op is not None:
        s += f' fill-opacity="{op}"'
    if stroke:
        s += f' stroke="{stroke}" stroke-width="{sw}"'
    return s + "/>"


def path(d, fill="none", stroke=None, sw=1.0, op=None, cap=None, sop=None):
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


def circle(cx, cy, r, fill, stroke=None, sw=1.0, op=None):
    s = f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="{fill}"'
    if op is not None:
        s += f' fill-opacity="{op}"'
    if stroke:
        s += f' stroke="{stroke}" stroke-width="{sw}"'
    return s + "/>"


def ellipse(cx, cy, rx, ry, fill, stroke=None, sw=1.0, op=None):
    s = f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}" fill="{fill}"'
    if op is not None:
        s += f' fill-opacity="{op}"'
    if stroke:
        s += f' stroke="{stroke}" stroke-width="{sw}"'
    return s + "/>"


def wave(x1, x2, y, colour, sw=1.4, amp=1.0, step=4.0):
    """A line of 'label text'."""
    n = max(1, round((x2 - x1) / step))
    step = (x2 - x1) / n
    d, x, up = f"M{f(x1)} {f(y)}", x1, True
    for _ in range(n):
        d += f" Q{f(x + step / 2)} {f(y - amp if up else y + amp)} {f(x + step)} {f(y)}"
        x, up = x + step, not up
    return path(d, stroke=colour, sw=sw, cap="round")


def hl(x, y, h, w=3.0, op=0.3):
    return rect(x, y, w, h, "#ffffff", rx=w / 2, op=op)


def grad(gid, stops, horizontal=False):
    x2, y2 = ("1", "0") if horizontal else ("0", "1")
    st = "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
    return f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}">{st}</linearGradient>'


class Frame:
    """Places a bottle of a given height/width ratio on the 120x165 canvas."""

    def __init__(self, ratio: float, max_w: float = 100, max_h: float = 142, bottom: float = 152):
        h = min(max_h, max_w * ratio)
        self.h, self.w = h, h / ratio
        self.x0, self.top, self.bottom = 60 - self.w / 2, bottom - h, bottom

    def y(self, t):  # fraction of the bottle's height from the top
        return self.top + t * self.h

    def x(self, t):  # fraction of the bottle's width from the left
        return self.x0 + t * self.w

    def cx(self, wfrac):  # left edge of a centred part this wide
        return 60 - wfrac * self.w / 2

    def part(self, t0, t1, wfrac, fill, rx=0, stroke=None, sw=1.0, op=None):
        """A centred rectangle from height t0 to t1, wfrac of the bottle's width."""
        return rect(self.cx(wfrac), self.y(t0), wfrac * self.w, (t1 - t0) * self.h,
                    fill, rx=rx, stroke=stroke, sw=sw, op=op)

    def outline(self, widths, t0=0.0, t1=1.0):
        """Smooth symmetric outline from widths (% of bottle width) at evenly spaced heights."""
        n = len(widths)
        pts = [(self.y(t0 + (t1 - t0) * (i + 0.5) / n), widths[i] / 100 * self.w / 2) for i in range(n)]
        pts = [(self.y(t0), pts[0][1] * 0.97)] + pts + [(self.y(t1), pts[-1][1] * 0.97)]
        left = [(60 - hw, y) for y, hw in pts]
        right = [(60 + hw, y) for y, hw in reversed(pts)]

        def smooth(points):
            d = ""
            for i in range(1, len(points) - 1):
                (x0, y0), (x1, y1) = points[i], points[i + 1]
                d += f" Q{f(x0)} {f(y0)} {f((x0 + x1) / 2)} {f((y0 + y1) / 2)}"
            d += f" L{f(points[-1][0])} {f(points[-1][1])}"
            return d

        d = f"M{f(left[0][0])} {f(left[0][1])}" + smooth(left)
        d += f" L{f(right[0][0])} {f(right[0][1])}" + smooth(right) + " Z"
        return d

    def label_lines(self, t, wfrac, colour, rows=((0.0, 2.2, 1.2), (0.06, 1.1, 0.7)), shrink=0.0):
        """Wavy label lines centred at height t: rows of (dy as height fraction, stroke, amp)."""
        out = []
        for i, (dy, sw, amp) in enumerate(rows):
            half = (wfrac - shrink * i) * self.w / 2
            out.append(wave(60 - half, 60 + half, self.y(t + dy), colour, sw, amp))
        return out


BOTTLES: dict[str, callable] = {}


def bottle(key):
    def deco(fn):
        BOTTLES[key] = fn
        return fn
    return deco


def render(key) -> str:
    parts, defs = BOTTLES[key](key)
    body = HEAD
    if defs:
        body += "\n<defs>" + "".join(defs) + "</defs>"
    return body + "\n" + "\n".join(parts) + "\n</svg>\n"


# ---------- recurring bottle families ----------

def chanel_rect(k, ratio, liquid_a, liquid_b, cap_w=0.62, label=True, label_frame="#2b2b2b"):
    """Chanel's rectangle: octagonal clear stopper, collar, thick-walled glass."""
    F = Frame(ratio)
    g = f"{k}-l"
    cx0, cw, ty, th = F.cx(cap_w), cap_w * F.w, F.y(0), 0.17 * F.h
    b = cw * 0.18
    cap = (f"M{f(cx0 + b)} {f(ty)} L{f(cx0 + cw - b)} {f(ty)} L{f(cx0 + cw)} {f(ty + b)} "
           f"L{f(cx0 + cw)} {f(ty + th - b)} L{f(cx0 + cw - b)} {f(ty + th)} L{f(cx0 + b)} {f(ty + th)} "
           f"L{f(cx0)} {f(ty + th - b)} L{f(cx0)} {f(ty + b)} Z")
    parts = [
        path(cap, fill=f"url(#{k}-c)", stroke="#9aa3aa", sw=1),
        F.part(0.04, 0.13, cap_w * 0.7, "#ffffff", rx=2, op=0.55, stroke="#b4bcc2", sw=0.6),
        F.part(0.17, 0.205, 0.22, "#e4e9ec", stroke="#a9b1b7", sw=0.6),
        F.part(0.205, 0.225, 0.34, "#c9a24a"), F.part(0.225, 0.26, 0.34, "#1c1c1e"), F.part(0.26, 0.28, 0.34, "#c9a24a"),
        F.part(0.28, 1.0, 1.0, "#eef1f3", rx=3, stroke="#9aa3aa", sw=1.1),
        F.part(0.305, 0.94, 0.9, f"url(#{g})", rx=2),
        hl(F.x(0.08), F.y(0.31), 0.58 * F.h, op=0.45),
        F.part(0.945, 0.985, 0.9, "#ffffff", rx=1, op=0.7),
    ]
    if label:
        parts += [F.part(0.42, 0.66, 0.46, "#fbfbfa", stroke=label_frame, sw=0.5)]
        parts += F.label_lines(0.5, 0.16, "#1c1c1c", rows=((0, 2.4, 1.3),)) + \
            F.label_lines(0.45, 0.07, "#1c1c1c", rows=((0, 1.2, 0.7),)) + \
            F.label_lines(0.6, 0.15, "#1c1c1c", rows=((0, 1.0, 0.6),))
    defs = [grad(g, [("0", liquid_b), ("0.5", liquid_a), ("1", liquid_b)], horizontal=True),
            grad(f"{k}-c", [("0", "#d9dfe3"), ("0.5", "#f6f8f9"), ("1", "#cfd6db")], horizontal=True)]
    return parts, defs


def torso(k, widths, glass_a, glass_b, stroke, stripes=None, stripe_op=1.0, emblem=None, can="#c9cdd2"):
    F = Frame(2.24)
    body = F.outline(widths[5:], 0.25, 1.0)
    parts = [
        F.part(0.0, 0.03, 0.2, "#e3e6e9", rx=1.5), F.part(0.03, 0.17, 0.22, can, rx=2, stroke="#8d939a", sw=0.6),
        F.part(0.05, 0.08, 0.22, "#ffffff", op=0.35),
        F.part(0.17, 0.25, 0.3, can, stroke="#8d939a", sw=0.6),
        path(body, fill=f"url(#{k}-g)"),
    ]
    defs = [grad(f"{k}-g", [("0", glass_a), ("1", glass_b)])]
    if stripes:
        cid = f"{k}-t"
        defs.append(f'<clipPath id="{cid}"><path d="{body}"/></clipPath>')
        bars = "".join(rect(0, F.y(t), 120, 0.035 * F.h, stripes, op=stripe_op) for t in
                       [0.31 + 0.065 * i for i in range(7)])
        parts.append(f'<g clip-path="url(#{cid})">{bars}</g>')
    if emblem:
        parts.append(path(f"M60 {f(F.y(0.84))} L{f(60 + 0.06 * F.w)} {f(F.y(0.9))} L60 {f(F.y(0.96))} "
                          f"L{f(60 - 0.06 * F.w)} {f(F.y(0.9))} Z", fill=emblem))
    parts += [path(body, stroke=stroke, sw=1.2),
              path(f"M{f(F.x(0.2))} {f(F.y(0.33))} C{f(F.x(0.16))} {f(F.y(0.45))} {f(F.x(0.22))} {f(F.y(0.55))} "
                   f"{f(F.x(0.3))} {f(F.y(0.62))}", stroke="#ffffff", sw=2.6, cap="round", sop=0.45)]
    return parts, defs


def private_blend(k, glass_a, glass_b, cap, label_bg, label_ink, edge):
    F = Frame(2.33)
    parts = [
        F.part(0.0, 0.1, 0.98, cap, rx=1.5, stroke=edge, sw=0.8),
        F.part(0.1, 0.33, 0.63, cap, stroke=edge, sw=0.8),
        hl(F.cx(0.63) + 3, F.y(0.12), 0.18 * F.h, op=0.18),
        F.part(0.33, 1.0, 0.99, f"url(#{k}-g)", rx=2, stroke=edge, sw=1),
        F.part(0.47, 0.72, 0.62, label_bg, stroke=edge, sw=0.4),
        *F.label_lines(0.52, 0.2, label_ink, rows=((0, 1.6, 0.9), (0.05, 2.0, 1.1), (0.1, 1.6, 0.9), (0.16, 1.0, 0.6))),
        hl(F.x(0.07), F.y(0.36), 0.58 * F.h, op=0.25),
    ]
    return parts, [grad(f"{k}-g", [("0", glass_a), ("1", glass_b)], horizontal=True)]


def replica(k, liquid_a, liquid_b):
    F = Frame(2.37)
    parts = [
        F.part(0.0, 0.035, 0.15, "#f3f3f3", rx=1.5, stroke="#b9bcc0", sw=0.6),
        F.part(0.035, 0.1, 0.15, "#c9ccd0", stroke="#8f949a", sw=0.6),
        F.part(0.1, 0.25, 0.44, "#ffffff", rx=2, stroke="#c3c6ca", sw=0.8),
        *[F.part(0.12 + 0.03 * i, 0.135 + 0.03 * i, 0.44, "#e2e4e7") for i in range(4)],
        F.part(0.25, 1.0, 0.99, "#f4f2ee", rx=5, stroke="#a9a49a", sw=1),
        F.part(0.27, 0.975, 0.92, f"url(#{k}-g)", rx=3),
        F.part(0.34, 0.8, 0.78, "#f8f6f1"),
        F.part(0.355, 0.785, 0.72, "none", stroke="#b9b2a5", sw=0.5),
        *F.label_lines(0.4, 0.26, "#2e2b26", rows=((0, 2.0, 1.0),)),
        *F.label_lines(0.46, 0.3, "#2e2b26", rows=((0, 0.9, 0.5), (0.04, 0.9, 0.5), (0.08, 0.9, 0.5)), shrink=0.03),
        *F.label_lines(0.62, 0.3, "#5a564d", rows=((0, 0.9, 0.5), (0.05, 0.9, 0.5), (0.1, 0.9, 0.5)), shrink=0.04),
        hl(F.x(0.07), F.y(0.29), 0.6 * F.h, op=0.45),
    ]
    return parts, [grad(f"{k}-g", [("0", liquid_a), ("1", liquid_b)])]


def creed(k, glass, edge, cap, cap_hi, emboss, band=None):
    F = Frame(1.92)
    w = F.w
    body = (f"M{f(F.x(0.2))} {f(F.y(0.3))} C{f(F.x(0.04))} {f(F.y(0.32))} {f(F.x(0.03))} {f(F.y(0.38))} "
            f"{f(F.x(0.03))} {f(F.y(0.45))} L{f(F.x(0.02))} {f(F.y(0.9))} C{f(F.x(0.02))} {f(F.y(0.95))} "
            f"{f(F.x(0.0))} {f(F.y(0.96))} {f(F.x(0.0))} {f(F.y(0.98))} L{f(F.x(1.0))} {f(F.y(0.98))} "
            f"C{f(F.x(1.0))} {f(F.y(0.96))} {f(F.x(0.98))} {f(F.y(0.95))} {f(F.x(0.98))} {f(F.y(0.9))} "
            f"L{f(F.x(0.97))} {f(F.y(0.45))} C{f(F.x(0.97))} {f(F.y(0.38))} {f(F.x(0.96))} {f(F.y(0.32))} "
            f"{f(F.x(0.8))} {f(F.y(0.3))} Z")
    capd = (f"M{f(F.x(0.32))} {f(F.y(0.03))} Q{f(F.x(0.5))} {f(F.y(-0.01))} {f(F.x(0.68))} {f(F.y(0.03))} "
            f"L{f(F.x(0.64))} {f(F.y(0.25))} L{f(F.x(0.36))} {f(F.y(0.25))} Z")
    parts = [
        path(capd, fill=f"url(#{k}-c)", stroke="#4b4e52", sw=0.7),
        path(f"M{f(F.x(0.44))} {f(F.y(0.03))} L{f(F.x(0.46))} {f(F.y(0.24))} M{f(F.x(0.56))} {f(F.y(0.03))} "
             f"L{f(F.x(0.54))} {f(F.y(0.24))}", stroke=cap_hi, sw=0.8, sop=0.6),
        F.part(0.25, 0.3, 0.3, cap, stroke="#4b4e52", sw=0.6),
        path(body, fill=glass, stroke=edge, sw=1.1),
    ]
    if band:
        parts += [F.part(0.58, 0.83, 0.95, band),
                  F.part(0.62, 0.79, 0.55, "#f3f3f1", stroke="#a3a3a3", sw=0.6),
                  *F.label_lines(0.72, 0.13, "#2a2a2c", rows=((0, 1.2, 0.7),))]
    else:
        parts += F.label_lines(0.72, 0.13, emboss, rows=((0, 1.1, 0.7), (0.04, 1.1, 0.7)))
    parts += [wave(F.x(0.22), F.x(0.78), F.y(0.44), emboss, 3.0, 2.0),
              path(f"M{f(F.x(0.3))} {f(F.y(0.48))} L{f(F.x(0.7))} {f(F.y(0.53))} M{f(F.x(0.3))} {f(F.y(0.53))} "
                   f"L{f(F.x(0.7))} {f(F.y(0.48))}", stroke=emboss, sw=1.2, cap="round"),
              hl(F.x(0.09), F.y(0.36), 0.5 * F.h, op=0.35)]
    return parts, [grad(f"{k}-c", [("0", cap), ("0.5", cap_hi), ("1", cap)], horizontal=True)]


def born_in_roma(k, ratio, glass_a, glass_b, stud, stud_hi, label, label_ink, cap):
    F = Frame(ratio)
    parts = [F.part(0.0, 0.2, 0.38, cap, rx=3, stroke="#4a4a4e", sw=0.7), hl(F.cx(0.38) + 3, F.y(0.03), 0.14 * F.h, op=0.2)]
    for i in range(7):  # the studded collar
        x = F.cx(0.5) + i * 0.5 * F.w / 6
        parts.append(path(f"M{f(x)} {f(F.y(0.2))} L{f(x + 3)} {f(F.y(0.26))} L{f(x)} {f(F.y(0.32))} "
                          f"L{f(x - 3)} {f(F.y(0.26))} Z", fill=cap))
    parts.append(F.part(0.31, 1.0, 0.96, f"url(#{k}-g)", rx=6, stroke=stud, sw=0.9))
    # The studs: one path per row keeps the file small.
    rows = 7
    for r in range(rows):
        t = 0.37 + r * 0.6 / rows
        off = 0.5 if r % 2 else 0
        y, s = F.y(t), 0.04 * F.w
        d = hi = ""
        for c in range(8):
            x = F.x(0.1 + (c + off) * 0.82 / 8)
            if x > F.x(0.93):
                continue
            d += f"M{f(x)} {f(y - s)} L{f(x + s)} {f(y)} L{f(x)} {f(y + s)} L{f(x - s)} {f(y)} Z "
            hi += f"M{f(x)} {f(y - s)} L{f(x + s)} {f(y)} L{f(x)} {f(y)} Z "
        parts.append(path(d.strip(), fill=stud))
        parts.append(path(hi.strip(), fill=stud_hi, op=0.7))
    parts += [F.part(0.57, 0.69, 0.56, label, rx=1), *F.label_lines(0.63, 0.17, label_ink, rows=((0, 1.6, 0.9),))]
    return parts, [grad(f"{k}-g", [("0", glass_a), ("1", glass_b)])]


# ---------- the bottles ----------

@bottle("ariana-grande-cloud")
def _(k):
    F = Frame(1.05)
    X, Y = F.x, F.y
    ring = (f"M{f(X(0.12))} {f(Y(0.72))} C{f(X(0.08))} {f(Y(0.38))} {f(X(0.3))} {f(Y(0.2))} 60 {f(Y(0.2))} "
            f"C{f(X(0.7))} {f(Y(0.2))} {f(X(0.92))} {f(Y(0.38))} {f(X(0.88))} {f(Y(0.72))} L{f(X(0.7))} {f(Y(0.72))} "
            f"C{f(X(0.72))} {f(Y(0.46))} {f(X(0.62))} {f(Y(0.36))} 60 {f(Y(0.36))} C{f(X(0.38))} {f(Y(0.36))} "
            f"{f(X(0.28))} {f(Y(0.46))} {f(X(0.3))} {f(Y(0.72))} Z")
    puffs = [(0.14, 0.82, 0.15), (0.32, 0.72, 0.17), (0.52, 0.68, 0.19), (0.72, 0.72, 0.17), (0.88, 0.82, 0.13)]
    parts = [
        circle(X(0.56), Y(0.08), 0.09 * F.w, "#b9cff0", stroke="#90acd8", sw=0.6),
        circle(X(0.68), Y(0.11), 0.08 * F.w, "#b9cff0", stroke="#90acd8", sw=0.6),
        circle(X(0.47), Y(0.12), 0.07 * F.w, "#b9cff0", stroke="#90acd8", sw=0.6),
        F.part(0.1, 0.17, 0.28, "#b9cff0", rx=3),
        F.part(0.15, 0.22, 0.07, "#c9cfd6", stroke="#8b96a3", sw=0.5),
        path(ring, fill=f"url(#{k}-g)", stroke="#7f9bd0", sw=1),
        path(f"M{f(X(0.18))} {f(Y(0.6))} C{f(X(0.18))} {f(Y(0.4))} {f(X(0.32))} {f(Y(0.27))} {f(X(0.46))} {f(Y(0.25))}",
             stroke="#ffffff", sw=1.6, cap="round", sop=0.6),
        *[circle(F.x(x), F.y(y), r * F.w, "#ffffff", stroke="#d3d8e4", sw=0.8) for x, y, r in puffs],
        F.part(0.8, 0.99, 0.98, "#ffffff", rx=8, stroke="#d3d8e4", sw=0.8),
        F.part(0.79, 0.86, 0.9, "#ffffff"),
        *F.label_lines(0.92, 0.26, "#c4c8d6", rows=((0, 1.4, 0.6),)),
    ]
    return parts, [grad(f"{k}-g", [("0", "#cbd9f6"), ("1", "#8fa9e0")])]


@bottle("armaf-club-de-nuit-intense-man")
def _(k):
    F = Frame(1.88)
    parts = [
        F.part(0.0, 0.24, 0.56, "#111112", rx=2, stroke="#6b7078", sw=0.8),
        hl(F.cx(0.56) + 3, F.y(0.02), 0.2 * F.h, op=0.15),
        circle(F.x(0.27), F.y(0.04), 1.6, "#d9dde1"), circle(F.x(0.27), F.y(0.2), 1.6, "#d9dde1"),
        F.part(0.24, 0.27, 0.4, "#2a2b2f"),
        F.part(0.27, 1.0, 1.0, f"url(#{k}-g)", rx=2, stroke="#6b7078", sw=1),
        path(f"M{f(F.x(0.38))} {f(F.y(0.27))} L{f(F.x(0.34))} {f(F.y(0.6))}", stroke="#c4c9ce", sw=0.9),
        circle(F.x(0.34), F.y(0.66), 0.13 * F.w, "#2b2c30", stroke="#c4c9ce", sw=1.2),
        wave(F.x(0.26), F.x(0.42), F.y(0.66), "#c4c9ce", 1.0, 0.5),
        *F.label_lines(0.92, 0.34, "#c4c9ce", rows=((0, 1.2, 0.6),)),
        hl(F.x(0.06), F.y(0.3), 0.6 * F.h, op=0.15),
    ]
    return parts, [grad(f"{k}-g", [("0", "#26272b"), ("1", "#0a0a0b")], horizontal=True)]


@bottle("armani-acqua-di-gio")
def _(k):
    F = Frame(1.91)
    parts = [
        F.part(0.0, 0.22, 0.46, f"url(#{k}-c)", rx=2, stroke="#6b6d69", sw=0.8),
        F.part(0.0, 0.025, 0.46, "#d4d5d1", rx=1.5),
        F.part(0.22, 0.26, 0.5, "#c9cbc8", stroke="#8d908c", sw=0.6),
        path(f"M{f(F.x(0.1))} {f(F.y(0.26))} L{f(F.x(0.9))} {f(F.y(0.26))} Q{f(F.x(1))} {f(F.y(0.26))} {f(F.x(1))} "
             f"{f(F.y(0.31))} L{f(F.x(1))} {f(F.y(0.97))} Q{f(F.x(1))} {f(F.y(1))} {f(F.x(0.96))} {f(F.y(1))} "
             f"L{f(F.x(0.04))} {f(F.y(1))} Q{f(F.x(0))} {f(F.y(1))} {f(F.x(0))} {f(F.y(0.97))} L{f(F.x(0))} "
             f"{f(F.y(0.31))} Q{f(F.x(0))} {f(F.y(0.26))} {f(F.x(0.1))} {f(F.y(0.26))} Z",
             fill=f"url(#{k}-g)", stroke="#b3b8ad", sw=1),
        *F.label_lines(0.42, 0.22, "#4b4b48", rows=((0, 1.3, 0.8),)),
        *F.label_lines(0.51, 0.26, "#3f3f3c", rows=((0, 3.6, 1.8),)),
        *F.label_lines(0.66, 0.1, "#6b6b67", rows=((0, 0.9, 0.5),)),
        F.part(0.85, 0.93, 0.7, "#ffffff", op=0.55),
        *F.label_lines(0.89, 0.24, "#5a5a56", rows=((0, 1.0, 0.5),)),
        hl(F.x(0.06), F.y(0.3), 0.6 * F.h, op=0.7),
    ]
    return parts, [grad(f"{k}-c", [("0", "#8a8b87"), ("0.5", "#c2c3bf"), ("1", "#8a8b87")], horizontal=True),
                   grad(f"{k}-g", [("0", "#efeadb"), ("0.5", "#fbf8ee"), ("1", "#ebe6d6")], horizontal=True)]


@bottle("armani-code")
def _(k):
    F = Frame(2.51)
    parts = [
        path(f"M{f(F.cx(0.71))} {f(F.y(0.245))} L{f(F.cx(0.71))} {f(F.y(0.08))} Q{f(F.cx(0.71))} {f(F.y(0.0))} "
             f"60 {f(F.y(0.0))} Q{f(60 + 0.71 * F.w / 2)} {f(F.y(0.0))} {f(60 + 0.71 * F.w / 2)} {f(F.y(0.08))} "
             f"L{f(60 + 0.71 * F.w / 2)} {f(F.y(0.245))} Z", fill="#0b0b0d", stroke="#6b7078", sw=0.8),
        hl(F.cx(0.71) + 3, F.y(0.04), 0.17 * F.h, op=0.2),
        F.part(0.245, 0.26, 0.8, "#3b3b3d"),
        F.part(0.26, 1.0, 1.0, f"url(#{k}-g)", rx=4, stroke="#6b7078", sw=0.9),
        *F.label_lines(0.6, 0.3, "#c9cbce", rows=((0, 1.6, 1.0), (0.05, 2.0, 1.1), (0.1, 0.9, 0.5)), shrink=0.08),
        hl(F.x(0.12), F.y(0.3), 0.62 * F.h, op=0.18),
    ]
    return parts, [grad(f"{k}-g", [("0", "#2c2c2f"), ("0.5", "#0c0c0d"), ("1", "#1d1d20")], horizontal=True)]


@bottle("armani-stronger-with-you")
def _(k):
    F = Frame(1.72)
    parts = [
        path(f"M{f(F.cx(0.45))} {f(F.y(0.33))} L{f(F.cx(0.45))} {f(F.y(0.12))} Q{f(F.cx(0.45))} {f(F.y(0.0))} 60 "
             f"{f(F.y(0.0))} Q{f(60 + 0.225 * F.w)} {f(F.y(0.0))} {f(60 + 0.225 * F.w)} {f(F.y(0.12))} "
             f"L{f(60 + 0.225 * F.w)} {f(F.y(0.33))} Z", fill=f"url(#{k}-c)", stroke="#6b7078", sw=0.8),
        ellipse(60, F.y(0.13), 0.13 * F.w, 0.06 * F.h, "#2a2730", stroke="#5c5864", sw=0.8),
        F.part(0.33, 0.36, 0.5, "#cfd2d6"),
        F.part(0.36, 1.0, 1.0, "#f4f2ef", rx=10, stroke="#a8a49c", sw=1),
        F.part(0.38, 0.92, 0.9, f"url(#{k}-g)", rx=8),
        *F.label_lines(0.55, 0.3, "#fff3e3", rows=((0, 1.1, 0.6),)),
        *F.label_lines(0.63, 0.24, "#fff3e3", rows=((0, 3.4, 1.8),)),
        F.part(0.93, 0.99, 0.7, "#ffffff", op=0.8),
        *F.label_lines(0.96, 0.26, "#3b3b3b", rows=((0, 0.9, 0.5),)),
        hl(F.x(0.08), F.y(0.41), 0.46 * F.h, op=0.35),
    ]
    return parts, [grad(f"{k}-c", [("0", "#3a3640"), ("0.5", "#1a171c"), ("1", "#3a3640")], horizontal=True),
                   grad(f"{k}-g", [("0", "#d86400"), ("0.5", "#f69803"), ("1", "#d86e00")], horizontal=True)]


@bottle("azzaro-the-most-wanted")
def _(k):
    F = Frame(1.9)
    parts = [
        F.part(0.0, 0.15, 0.42, "#141518", rx=3, stroke="#6b7078", sw=0.8),
        *[F.part(0.02, 0.14, 0.03, "#2e3036") for _ in range(1)],
        *[rect(F.cx(0.42) + i * 0.42 * F.w / 7, F.y(0.02), 1.2, 0.12 * F.h, "#3a3c43") for i in range(1, 7)],
        F.part(0.15, 0.22, 0.9, "#0d0d0f", rx=2, stroke="#6b7078", sw=0.8),
        *[rect(F.cx(0.9) + i * 0.9 * F.w / 6 - 2, F.y(0.15), 4, 0.035 * F.h, "#3a3c43") for i in range(1, 6)],
        F.part(0.22, 0.97, 1.0, f"url(#{k}-g)", rx=3, stroke="#6b7078", sw=0.9),
        *[rect(F.x(0.03), F.y(0.27 + 0.025 * i), 0.94 * F.w, 0.8, "#4a4c52", op=0.8) for i in range(12)],
        F.part(0.97, 1.0, 0.8, "#202125", rx=1),
        *F.label_lines(0.91, 0.36, "#8b8d93", rows=((0, 1.3, 0.6),)),
        hl(F.x(0.06), F.y(0.26), 0.62 * F.h, op=0.15),
    ]
    return parts, [grad(f"{k}-g", [("0", "#2b2c31"), ("0.5", "#08080a"), ("1", "#1c1d21")], horizontal=True)]


@bottle("burberry-her")
def _(k):
    F = Frame(1.81)
    parts = [
        F.part(0.0, 0.25, 0.36, f"url(#{k}-c)", rx=1.5, stroke="#d7b0b0", sw=0.7),
        F.part(0.03, 0.22, 0.24, "#ffffff", op=0.35),
        F.part(0.25, 0.28, 0.42, "#e9d4d2"),
        F.part(0.28, 1.0, 1.0, "#fbf1f0", rx=3, stroke="#d9b9b6", sw=1),
        F.part(0.31, 0.97, 0.9, f"url(#{k}-g)", rx=2),
        F.part(0.52, 0.56, 0.9, "#ffffff", op=0.4),
        *F.label_lines(0.89, 0.34, "#e7c8c4", rows=((0, 1.8, 0.8),)),
        hl(F.x(0.07), F.y(0.33), 0.58 * F.h, op=0.6),
    ]
    return parts, [grad(f"{k}-c", [("0", "#f4d6d3"), ("1", "#e9b9b6")]),
                   grad(f"{k}-g", [("0", "#f9e9e6"), ("1", "#f4d9d5")])]


@bottle("byredo-gypsy-water")
def _(k):
    F = Frame(1.48)
    parts = [
        path(f"M{f(F.cx(0.62))} {f(F.y(0.37))} L{f(F.cx(0.62))} {f(F.y(0.2))} Q{f(F.cx(0.62))} {f(F.y(0.0))} 60 "
             f"{f(F.y(0.0))} Q{f(60 + 0.31 * F.w)} {f(F.y(0.0))} {f(60 + 0.31 * F.w)} {f(F.y(0.2))} "
             f"L{f(60 + 0.31 * F.w)} {f(F.y(0.37))} Z", fill="#0d0d0f", stroke="#6b7078", sw=0.8),
        ellipse(F.x(0.36), F.y(0.12), 0.06 * F.w, 0.08 * F.h, "#ffffff", op=0.15),
        F.part(0.37, 1.0, 1.0, "#f6f4ef", rx=5, stroke="#b5b0a6", sw=1),
        F.part(0.4, 0.97, 0.92, f"url(#{k}-g)", rx=4),
        F.part(0.48, 0.8, 1.0, "#ffffff"),
        *F.label_lines(0.53, 0.16, "#121214", rows=((0, 1.0, 0.5),)),
        *F.label_lines(0.64, 0.3, "#121214", rows=((0, 2.0, 1.0),)),
        *F.label_lines(0.74, 0.1, "#121214", rows=((0, 0.8, 0.4),)),
        hl(F.x(0.06), F.y(0.41), 0.07 * F.h, op=0.6), hl(F.x(0.06), F.y(0.82), 0.12 * F.h, op=0.6),
    ]
    return parts, [grad(f"{k}-g", [("0", "#efeee8"), ("1", "#e1dfda")])]


@bottle("carolina-herrera-good-girl")
def _(k):
    F = Frame(2.22, max_w=70)
    X, Y = F.x, F.y
    shoe = (f"M{f(X(0.42))} {f(Y(0.0))} C{f(X(0.56))} {f(Y(0.0))} {f(X(0.62))} {f(Y(0.06))} {f(X(0.62))} {f(Y(0.16))} "
            f"C{f(X(0.62))} {f(Y(0.3))} {f(X(0.6))} {f(Y(0.5))} {f(X(0.62))} {f(Y(0.66))} C{f(X(0.64))} {f(Y(0.76))} "
            f"{f(X(0.7))} {f(Y(0.82))} {f(X(0.72))} {f(Y(0.86))} C{f(X(0.6))} {f(Y(0.88))} {f(X(0.46))} {f(Y(0.9))} "
            f"{f(X(0.34))} {f(Y(0.96))} C{f(X(0.24))} {f(Y(1.0))} {f(X(0.06))} {f(Y(1.0))} {f(X(0.02))} {f(Y(0.97))} "
            f"C{f(X(0.0))} {f(Y(0.93))} {f(X(0.14))} {f(Y(0.86))} {f(X(0.22))} {f(Y(0.76))} C{f(X(0.3))} {f(Y(0.64))} "
            f"{f(X(0.32))} {f(Y(0.44))} {f(X(0.3))} {f(Y(0.24))} C{f(X(0.29))} {f(Y(0.1))} {f(X(0.32))} {f(Y(0.01))} "
            f"{f(X(0.42))} {f(Y(0.0))} Z")
    parts = [
        path(f"M{f(X(0.6))} {f(Y(0.14))} L{f(X(0.98))} {f(Y(0.98))} L{f(X(0.93))} {f(Y(0.99))} L{f(X(0.58))} {f(Y(0.2))} Z",
             fill="#d8b46a", stroke="#a07c37", sw=0.6),
        path(shoe, fill=f"url(#{k}-g)", stroke="#05060a", sw=1),
        path(f"M{f(X(0.36))} {f(Y(0.1))} C{f(X(0.37))} {f(Y(0.3))} {f(X(0.38))} {f(Y(0.5))} {f(X(0.36))} {f(Y(0.68))} "
             f"L{f(X(0.52))} {f(Y(0.7))} C{f(X(0.52))} {f(Y(0.5))} {f(X(0.53))} {f(Y(0.3))} {f(X(0.54))} {f(Y(0.12))} Z",
             fill="#3a43a0", op=0.85),
        path(f"M{f(X(0.4))} {f(Y(0.14))} C{f(X(0.41))} {f(Y(0.3))} {f(X(0.42))} {f(Y(0.46))} {f(X(0.4))} {f(Y(0.6))}",
             stroke="#aab4ff", sw=1.6, cap="round", sop=0.5),
        path(f"M{f(X(0.06))} {f(Y(0.96))} C{f(X(0.18))} {f(Y(0.93))} {f(X(0.28))} {f(Y(0.91))} {f(X(0.4))} {f(Y(0.88))}",
             stroke="#d8b46a", sw=1.1, cap="round"),
    ]
    return parts, [grad(f"{k}-g", [("0", "#191b2e"), ("0.5", "#0c0d16"), ("1", "#1e2140")], horizontal=True)]


@bottle("ch-bad-boy")
def _(k):
    F = Frame(2.29, max_w=72)
    X, Y = F.x, F.y
    bolt = (f"M{f(X(0.12))} {f(Y(0.0))} L{f(X(0.98))} {f(Y(0.0))} L{f(X(0.72))} {f(Y(0.4))} L{f(X(0.9))} {f(Y(0.4))} "
            f"L{f(X(0.2))} {f(Y(1.0))} L{f(X(0.38))} {f(Y(0.56))} L{f(X(0.08))} {f(Y(0.56))} Z")
    parts = [
        path(bolt, fill=f"url(#{k}-g)", stroke="#000000", sw=1),
        path(f"M{f(X(0.2))} {f(Y(0.02))} L{f(X(0.84))} {f(Y(0.02))} L{f(X(0.62))} {f(Y(0.36))}",
             stroke="#ffffff", sw=1.6, cap="round", sop=0.3),
        path(f"M{f(X(0.1))} {f(Y(0.55))} L{f(X(0.38))} {f(Y(0.55))}", stroke="#c9a85c", sw=1.2, cap="round"),
        path(f"M{f(X(0.42))} {f(Y(0.42))} L{f(X(0.66))} {f(Y(0.42))}", stroke="#c9a85c", sw=1.0, cap="round"),
    ]
    return parts, [grad(f"{k}-g", [("0", "#30353a"), ("0.6", "#14171a"), ("1", "#26292d")], horizontal=True)]


@bottle("chanel-allure-homme-sport")
def _(k):
    F = Frame(1.53)
    parts = [
        F.part(0.0, 0.22, 0.4, "#141414", rx=2, stroke="#6b7078", sw=0.8),
        F.part(0.17, 0.22, 0.4, "#c6c9cc"),
        hl(F.cx(0.4) + 3, F.y(0.02), 0.14 * F.h, op=0.18),
        F.part(0.22, 0.26, 0.44, "#d9dcdf", stroke="#9aa0a6", sw=0.5),
        F.part(0.26, 1.0, 1.0, f"url(#{k}-g)", rx=5, stroke="#8f9499", sw=1),
        *F.label_lines(0.42, 0.4, "#1c1c1c", rows=((0, 2.2, 1.2),)),
        *F.label_lines(0.52, 0.16, "#3a3a3a", rows=((0, 1.2, 0.6),)),
        *F.label_lines(0.6, 0.18, "#d0021b", rows=((0, 1.8, 0.9),)),
        hl(F.x(0.05), F.y(0.3), 0.64 * F.h, op=0.55),
    ]
    return parts, [grad(f"{k}-g", [("0", "#e2e2e0"), ("1", "#9a9a9a")])]


@bottle("chanel-bleu-de-chanel")
def _(k):
    F = Frame(1.42)
    parts = [
        F.part(0.0, 0.24, 0.38, f"url(#{k}-c)", rx=1.5, stroke="#3d3f44", sw=0.8),
        F.part(0.24, 0.28, 0.44, "#5c5f66"),
        F.part(0.28, 1.0, 1.0, "#2a3042", rx=4, stroke="#0b0d14", sw=1.1),
        F.part(0.31, 0.95, 0.92, f"url(#{k}-g)", rx=3),
        *F.label_lines(0.46, 0.12, "#f1f2f5", rows=((0, 1.6, 0.9),)),
        *F.label_lines(0.52, 0.05, "#f1f2f5", rows=((0, 1.0, 0.5),)),
        *F.label_lines(0.58, 0.16, "#f1f2f5", rows=((0, 1.8, 1.0),)),
        *F.label_lines(0.85, 0.12, "#b8bcc8", rows=((0, 0.9, 0.5),)),
        hl(F.x(0.05), F.y(0.32), 0.6 * F.h, op=0.18),
    ]
    return parts, [grad(f"{k}-c", [("0", "#5a5c61"), ("0.5", "#8e9095"), ("1", "#4c4e53")], horizontal=True),
                   grad(f"{k}-g", [("0", "#1f2232"), ("0.5", "#10121c"), ("1", "#1a1e2d")], horizontal=True)]


@bottle("chanel-coco-mademoiselle")
def _(k):
    return chanel_rect(k, 1.63, "#f2c4ab", "#d99a7f", label_frame="#b88a72")


@bottle("chanel-no-5")
def _(k):
    return chanel_rect(k, 1.64, "#f5ae29", "#c4840f", cap_w=0.55)


@bottle("creed-aventus")
def _(k):
    return creed(k, "#f1f2f2", "#9ba1a6", "#141416", "#4a4d52", "#141416", band="#18181a")


@bottle("creed-green-irish-tweed")
def _(k):
    return creed(k, f"url(#{k}-g)", "#1f2022", "#111113", "#45484d", "#8a8d92")


@bottle("creed-silver-mountain-water")
def _(k):
    return creed(k, "#f7f7f6", "#bfc3c6", "#a8adb2", "#eef0f2", "#cfd3d7")


BOTTLES_EXTRA_DEFS = {"creed-green-irish-tweed": grad("creed-green-irish-tweed-g",
                                                      [("0", "#4a4b4e"), ("0.5", "#2f3033"), ("1", "#3f4043")], horizontal=True)}


@bottle("dg-light-blue")
def _(k):
    F = Frame(2.63)
    parts = [
        F.part(0.0, 0.2, 1.0, f"url(#{k}-c)", rx=2, stroke="#6aa7cf", sw=0.8),
        F.part(0.2, 0.225, 1.0, "#d7dce0", stroke="#a5acb2", sw=0.5),
        F.part(0.225, 1.0, 1.0, f"url(#{k}-g)", rx=2, stroke="#c4c6b4", sw=1),
        *F.label_lines(0.52, 0.3, "#8b8d86", rows=((0, 1.0, 0.5), (0.04, 1.3, 0.6)), shrink=0.08),
        hl(F.x(0.08), F.y(0.25), 0.7 * F.h, op=0.55),
    ]
    return parts, [grad(f"{k}-c", [("0", "#b5dcf3"), ("1", "#8ec4e8")]),
                   grad(f"{k}-g", [("0", "#f3f4e4"), ("1", "#e6e8d0")], horizontal=True)]


@bottle("dior-homme-intense")
def _(k):
    F = Frame(1.94)
    parts = [
        F.part(0.0, 0.17, 1.0, "#0d0d0e", rx=2, stroke="#6b7078", sw=0.8),
        hl(F.x(0.06), F.y(0.02), 0.13 * F.h, op=0.15),
        F.part(0.17, 1.0, 1.0, f"url(#{k}-g)", rx=2, stroke="#5a4206", sw=1),
        F.part(0.17, 0.37, 0.72, "#0d0d0e"),
        *F.label_lines(0.24, 0.2, "#f2f2f2", rows=((0, 1.8, 1.0), (0.06, 1.4, 0.8))),
        F.part(0.37, 0.88, 0.14, "#0d0d0e"),
        *F.label_lines(0.93, 0.16, "#3a2a06", rows=((0, 0.9, 0.5),)),
        hl(F.x(0.06), F.y(0.2), 0.74 * F.h, op=0.25),
    ]
    return parts, [grad(f"{k}-g", [("0", "#b67c00"), ("0.5", "#edbe01"), ("1", "#b67c00")], horizontal=True)]


@bottle("dior-jadore")
def _(k):
    F = Frame(2.9)
    widths = [36, 21, 42, 23, 19, 21, 26, 32, 42, 53, 63, 75, 85, 91, 97, 100, 99, 94, 76, 30]
    body = F.outline(widths[5:], 0.26, 1.0)
    parts = [
        circle(60, F.y(0.04), 0.17 * F.w, "#f8f6f2", stroke="#c9c2b6", sw=0.8),
        circle(60 - 0.05 * F.w, F.y(0.03), 0.05 * F.w, "#ffffff", op=0.9),
        F.part(0.09, 0.27, 0.22, "#c2a36a"),
        *[F.part(0.1 + 0.022 * i, 0.112 + 0.022 * i, 0.26 - 0.006 * i, "#e8d29c") for i in range(8)],
        path(body, fill=f"url(#{k}-g)", stroke="#c9a462", sw=1),
        hl(F.x(0.3), F.y(0.5), 0.36 * F.h, op=0.5),
    ]
    return parts, [grad(f"{k}-g", [("0", "#f6e2b5"), ("1", "#ecc27c")])]


@bottle("dior-miss-dior")
def _(k):
    F = Frame(1.03)
    X, Y = F.x, F.y
    parts = [
        F.part(0.0, 0.16, 0.3, f"url(#{k}-c)", rx=1.5, stroke="#9aa3aa", sw=0.8),
        F.part(0.02, 0.13, 0.18, "#ffffff", op=0.5),
        path(f"M60 {f(Y(0.2))} C{f(X(0.42))} {f(Y(0.06))} {f(X(0.04))} {f(Y(0.05))} {f(X(0.0))} {f(Y(0.16))} "
             f"C{f(X(-0.01))} {f(Y(0.3))} {f(X(0.3))} {f(Y(0.33))} 60 {f(Y(0.23))} Z", fill=f"url(#{k}-b)",
             stroke="#8d9196", sw=0.8),
        path(f"M60 {f(Y(0.2))} C{f(X(0.58))} {f(Y(0.06))} {f(X(0.96))} {f(Y(0.05))} {f(X(1.0))} {f(Y(0.16))} "
             f"C{f(X(1.01))} {f(Y(0.3))} {f(X(0.7))} {f(Y(0.33))} 60 {f(Y(0.23))} Z", fill=f"url(#{k}-b)",
             stroke="#8d9196", sw=0.8),
        path(" ".join(f"M{f(X(x))} {f(Y(y))} L{f(X(x) + 2)} {f(Y(y) + 2)}" for x in (0.08, 0.16, 0.24, 0.32, 0.68, 0.76, 0.84, 0.92)
                      for y in (0.12, 0.17, 0.22)), stroke="#6d7177", sw=1.1, cap="round"),
        rect(X(0.46), Y(0.17), 0.08 * F.w, 0.07 * F.h, "#b9bcc0", rx=1.5, stroke="#8d9196", sw=0.6),
        F.part(0.25, 1.0, 0.98, "#f7eef0", rx=4, stroke="#c3a8ad", sw=1.1),
        F.part(0.28, 0.96, 0.9, f"url(#{k}-g)", rx=3),
        F.part(0.5, 0.7, 0.5, "#fbfbfb", stroke="#b5b5b5", sw=0.5),
        *F.label_lines(0.58, 0.17, "#3a3335", rows=((0, 2.2, 1.2),)),
        *F.label_lines(0.65, 0.08, "#3a3335", rows=((0, 0.9, 0.5),)),
        hl(F.x(0.06), F.y(0.3), 0.6 * F.h, op=0.5),
    ]
    return parts, [grad(f"{k}-c", [("0", "#d9dfe3"), ("0.5", "#f6f8f9"), ("1", "#cfd6db")], horizontal=True),
                   grad(f"{k}-b", [("0", "#f2f2f4"), ("0.5", "#c6c8cc"), ("1", "#e9eaec")]),
                   grad(f"{k}-g", [("0", "#fbb0ab"), ("1", "#f08585")])]


@bottle("dior-sauvage")
def _(k):
    F = Frame(2.17)
    parts = [
        F.part(0.0, 0.29, 0.58, "#1b1c1f", rx=2, stroke="#6b7078", sw=0.8),
        *[F.part(0.03 + 0.045 * i, 0.04 + 0.045 * i, 0.58, "#3c3e44") for i in range(6)],
        F.part(0.29, 0.31, 0.62, "#55585f"),
        F.part(0.31, 1.0, 1.0, f"url(#{k}-g)", rx=3, stroke="#0a0f1c", sw=1),
        *F.label_lines(0.56, 0.32, "#eef1f6", rows=((0, 1.9, 1.0),)),
        *F.label_lines(0.86, 0.14, "#eef1f6", rows=((0, 2.0, 1.1),)),
        hl(F.x(0.07), F.y(0.34), 0.6 * F.h, op=0.2),
    ]
    return parts, [grad(f"{k}-g", [("0", "#03040c"), ("0.45", "#0d1e36"), ("0.8", "#1d5584"), ("1", "#9fb4cf")])]


@bottle("gucci-bloom")
def _(k):
    F = Frame(1.98)
    parts = [
        F.part(0.0, 0.3, 0.58, f"url(#{k}-c)", rx=1.5, stroke="#d49d8a", sw=0.8),
        F.part(0.3, 1.0, 1.0, f"url(#{k}-g)", rx=2, stroke="#d8a796", sw=1),
        F.part(0.4, 0.9, 0.84, "#141012"),
        F.part(0.43, 0.87, 0.7, "#f2ebdc"),
        *F.label_lines(0.62, 0.2, "#141012", rows=((0, 2.0, 1.0),)),
        *F.label_lines(0.68, 0.12, "#141012", rows=((0, 1.1, 0.6),)),
        hl(F.cx(0.58) + 3, F.y(0.03), 0.24 * F.h, op=0.35),
    ]
    return parts, [grad(f"{k}-c", [("0", "#f6cfbf"), ("1", "#efbca8")]),
                   grad(f"{k}-g", [("0", "#f8d2c3"), ("1", "#f1c0ad")])]


@bottle("hermes-terre-dhermes")
def _(k):
    F = Frame(1.81)
    parts = [
        F.part(0.0, 0.2, 0.36, "#241a15", rx=1.5, stroke="#6b7078", sw=0.8),
        hl(F.cx(0.36) + 2.5, F.y(0.02), 0.15 * F.h, op=0.18),
        F.part(0.2, 0.27, 0.3, "#e8a24a", stroke="#a76a22", sw=0.6),
        F.part(0.27, 1.0, 1.0, "#f6efe2", rx=2, stroke="#a88b63", sw=1.2),
        F.part(0.31, 0.94, 0.88, f"url(#{k}-g)", rx=1.5),
        *F.label_lines(0.44, 0.13, "#cf5c3f", rows=((0, 1.6, 0.8), (0.05, 1.6, 0.8))),
        F.part(0.95, 0.99, 0.9, "#ffffff", op=0.6),
        hl(F.x(0.08), F.y(0.32), 0.58 * F.h, op=0.45),
    ]
    return parts, [grad(f"{k}-g", [("0", "#fbf1d9"), ("1", "#f6e2b8")])]


@bottle("initio-side-effect")
def _(k):
    F = Frame(1.62)
    X, Y = F.x, F.y
    parts = [
        F.part(0.0, 0.25, 0.6, "#17141a", rx=2, stroke="#6b7078", sw=0.8),
        F.part(0.06, 0.18, 0.4, "#c9a24a", rx=1),
        *F.label_lines(0.12, 0.12, "#2a2208", rows=((0, 1.1, 0.6),)),
        F.part(0.25, 1.0, 1.0, f"url(#{k}-g)", rx=10, stroke="#1a141d", sw=1),
        path(f"M{f(X(0.62))} {f(Y(0.54))} L{f(X(0.86))} {f(Y(0.6))} L{f(X(0.78))} {f(Y(0.82))} L{f(X(0.54))} {f(Y(0.76))} Z",
             fill="#d3ad62", stroke="#a07c37", sw=0.6),
        path(f"M{f(X(0.6))} {f(Y(0.6))} L{f(X(0.8))} {f(Y(0.66))} M{f(X(0.58))} {f(Y(0.68))} L{f(X(0.76))} {f(Y(0.73))}",
             stroke="#8b6a22", sw=0.8),
        hl(F.x(0.08), F.y(0.3), 0.58 * F.h, op=0.15),
    ]
    return parts, [grad(f"{k}-g", [("0", "#4a3f50"), ("0.5", "#2e2533"), ("1", "#3c333f")], horizontal=True)]


@bottle("jpg-le-beau")
def _(k):
    return torso(k, [20, 20, 28, 30, 46, 98, 100, 97, 92, 86, 80, 75, 71, 68, 67, 74, 78, 78, 78, 77],
                 "#6fbfcc", "#0f4a55", "#0a3038", emblem="#d6b46a", can="#c8a96b")


@bottle("jpg-le-male")
def _(k):
    return torso(k, [25, 25, 25, 29, 35, 67, 100, 96, 91, 87, 83, 78, 69, 63, 69, 74, 78, 80, 82, 82],
                 "#b9d7de", "#1d6f7a", "#174c55", stripes="#eef6f8", stripe_op=0.75)


@bottle("jpg-ultra-male")
def _(k):
    return torso(k, [21, 20, 28, 30, 34, 77, 100, 95, 91, 87, 83, 77, 70, 66, 70, 75, 79, 81, 82, 80],
                 "#5f87c4", "#1c2d5c", "#0c1630", stripes="#0b0f1c", stripe_op=0.85, can="#2b2f36")


@bottle("kayali-vanilla-28")
def _(k):
    F = Frame(1.96)
    X, Y = F.x, F.y
    b = 0.12 * F.w
    body = (f"M{f(X(0)+b)} {f(Y(0.28))} L{f(X(1)-b)} {f(Y(0.28))} L{f(X(1))} {f(Y(0.36))} L{f(X(1))} {f(Y(0.93))} "
            f"L{f(X(1)-b)} {f(Y(1))} L{f(X(0)+b)} {f(Y(1))} L{f(X(0))} {f(Y(0.93))} L{f(X(0))} {f(Y(0.36))} Z")
    parts = [
        path(f"M{f(X(0.36))} {f(Y(0.0))} L{f(X(0.64))} {f(Y(0.0))} L{f(X(0.7))} {f(Y(0.06))} L{f(X(0.7))} {f(Y(0.15))} "
             f"L{f(X(0.3))} {f(Y(0.15))} L{f(X(0.3))} {f(Y(0.06))} Z", fill="#eef1f3", stroke="#9aa3aa", sw=0.8),
        path(f"M{f(X(0.42))} {f(Y(0.01))} L{f(X(0.45))} {f(Y(0.15))} M{f(X(0.58))} {f(Y(0.01))} L{f(X(0.55))} {f(Y(0.15))}",
             stroke="#b9c1c7", sw=0.6),
        F.part(0.15, 0.28, 0.36, "#c9a45a", stroke="#9b7a36", sw=0.6),
        path(body, fill="#f1eef0", stroke="#a88a8d", sw=1.1),
        F.part(0.31, 0.97, 0.88, f"url(#{k}-g)", rx=3),
        F.part(0.46, 0.76, 0.5, "none", stroke="#d6b46a", sw=0.9),
        *F.label_lines(0.56, 0.12, "#e0c27a", rows=((0, 1.6, 0.9), (0.08, 1.6, 0.9))),
        *F.label_lines(0.72, 0.1, "#e0c27a", rows=((0, 0.8, 0.4),)),
        hl(F.x(0.07), F.y(0.35), 0.55 * F.h, op=0.3),
    ]
    return parts, [grad(f"{k}-g", [("0", "#6b2c33"), ("0.5", "#9e6264"), ("1", "#6f2f36")], horizontal=True)]


@bottle("lancome-la-vie-est-belle")
def _(k):
    F = Frame(1.16)
    X, Y = F.x, F.y
    parts = [
        F.part(0.0, 0.17, 0.2, "#eef0f2", rx=1.5, stroke="#9aa3aa", sw=0.8),
        F.part(0.17, 0.25, 0.14, "#d9dcdf"),
        path(f"M{f(X(0.46))} {f(Y(0.22))} C{f(X(0.6))} {f(Y(0.12))} {f(X(0.86))} {f(Y(0.1))} {f(X(0.98))} {f(Y(0.18))} "
             f"C{f(X(0.86))} {f(Y(0.24))} {f(X(0.7))} {f(Y(0.3))} {f(X(0.52))} {f(Y(0.27))} Z", fill="#c9cdd2",
             stroke="#8d939a", sw=0.6),
        path(f"M{f(X(0.52))} {f(Y(0.26))} C{f(X(0.66))} {f(Y(0.3))} {f(X(0.76))} {f(Y(0.38))} {f(X(0.8))} {f(Y(0.44))} "
             f"L{f(X(0.74))} {f(Y(0.46))} C{f(X(0.68))} {f(Y(0.38))} {f(X(0.6))} {f(Y(0.32))} {f(X(0.5))} {f(Y(0.28))} Z",
             fill="#b3b8be"),
        path(f"M{f(X(0.14))} {f(Y(0.27))} L{f(X(0.86))} {f(Y(0.27))} L{f(X(0.86))} {f(Y(0.98))} L{f(X(0.14))} {f(Y(0.98))} Z",
             fill="#f6f6f7", stroke="#b8bcc0", sw=1),
        path(f"M{f(X(0.17))} {f(Y(0.42))} C{f(X(0.3))} {f(Y(0.5))} {f(X(0.7))} {f(Y(0.5))} {f(X(0.83))} {f(Y(0.42))} "
             f"L{f(X(0.83))} {f(Y(0.66))} C{f(X(0.7))} {f(Y(0.82))} {f(X(0.3))} {f(Y(0.82))} {f(X(0.17))} {f(Y(0.66))} Z",
             fill=f"url(#{k}-g)"),
        hl(F.x(0.18), F.y(0.3), 0.6 * F.h, op=0.6),
    ]
    return parts, [grad(f"{k}-g", [("0", "#ffcac5"), ("1", "#f6a2a2")])]


@bottle("lattafa-khamrah")
def _(k):
    F = Frame(1.7)
    parts = [
        F.part(0.0, 0.42, 1.0, "#f4f4f2", rx=2, stroke="#b4b8bb", sw=0.9),
        *[path(f"M{f(F.x(0.08))} {f(F.y(0.1 + 0.06 * i))} L60 {f(F.y(0.04 + 0.06 * i))} L{f(F.x(0.92))} "
               f"{f(F.y(0.1 + 0.06 * i))}", stroke="#c3c7cb", sw=1.4, cap="round") for i in range(6)],
        path(f"M60 {f(F.y(0.02))} L60 {f(F.y(0.4))}", stroke="#d7dadd", sw=1),
        F.part(0.42, 1.0, 1.0, "#f6f4f2", rx=2, stroke="#b4b8bb", sw=0.9),
        F.part(0.45, 0.86, 0.9, f"url(#{k}-g)", rx=1),
        F.part(0.56, 0.75, 0.36, "#c99a3e", stroke="#8b6a22", sw=0.6),
        *F.label_lines(0.62, 0.1, "#3a2608", rows=((0, 1.6, 0.9), (0.06, 0.9, 0.5))),
        F.part(0.87, 0.99, 0.9, "#ffffff", op=0.6),
        hl(F.x(0.07), F.y(0.46), 0.38 * F.h, op=0.4),
    ]
    return parts, [grad(f"{k}-g", [("0", "#b9611c"), ("0.5", "#d9822d"), ("1", "#a3541a")], horizontal=True)]


@bottle("le-labo-santal-33")
def _(k):
    F = Frame(2.18)
    parts = [
        F.part(0.0, 0.25, 0.44, f"url(#{k}-c)", rx=1.5, stroke="#7c7d7a", sw=0.8),
        F.part(0.25, 0.28, 0.48, "#d6d6d2"),
        F.part(0.28, 1.0, 1.0, "#eceae2", rx=4, stroke="#a6a49b", sw=1),
        F.part(0.31, 0.97, 0.92, f"url(#{k}-g)", rx=3),
        F.part(0.38, 0.74, 0.86, "#fbfbf9", stroke="#c9c7bf", sw=0.4),
        *F.label_lines(0.43, 0.2, "#151515", rows=((0, 1.8, 0.9),), shrink=0),
        *[wave(F.x(0.12), F.x(0.12 + w), F.y(t), "#3a3a3a", 0.8, 0.4, 3)
          for t, w in [(0.49, 0.5), (0.53, 0.62), (0.57, 0.4), (0.62, 0.58), (0.66, 0.36), (0.7, 0.6)]],
        hl(F.x(0.07), F.y(0.32), 0.6 * F.h, op=0.5),
    ]
    return parts, [grad(f"{k}-c", [("0", "#9c9d99"), ("0.5", "#d1d2cd"), ("1", "#9c9d99")], horizontal=True),
                   grad(f"{k}-g", [("0", "#e4e1cb"), ("1", "#d6d3b5")])]


@bottle("marc-jacobs-daisy")
def _(k):
    F = Frame(1.56)
    X, Y = F.x, F.y
    b = 0.1 * F.w
    body = (f"M{f(X(0.04)+b)} {f(Y(0.42))} L{f(X(0.96)-b)} {f(Y(0.42))} L{f(X(0.98))} {f(Y(0.52))} L{f(X(0.98))} "
            f"{f(Y(0.94))} L{f(X(0.94))} {f(Y(1))} L{f(X(0.06))} {f(Y(1))} L{f(X(0.02))} {f(Y(0.94))} L{f(X(0.02))} "
            f"{f(Y(0.52))} Z")
    petals = []
    for cx, cy, r in [(0.34, 0.2, 0.16), (0.62, 0.15, 0.18), (0.7, 0.33, 0.13)]:
        for a in range(6):
            import math
            ang = a * math.pi / 3
            petals.append(ellipse(X(cx) + math.cos(ang) * r * F.w * 0.55, Y(cy) + math.sin(ang) * r * F.h * 0.55 * 0.64,
                                  r * F.w * 0.34, r * F.w * 0.34, "#ffffff", stroke="#d9d6cf", sw=0.6))
        petals.append(circle(X(cx), Y(cy), r * F.w * 0.26, "#e3c25a", stroke="#b9952f", sw=0.6))
    parts = [
        F.part(0.32, 0.42, 0.22, "#d8c79a"),
        path(body, fill="#fbf6ea", stroke="#c9b98d", sw=1),
        F.part(0.45, 0.97, 0.88, f"url(#{k}-g)", rx=3),
        *F.label_lines(0.68, 0.14, "#141414", rows=((0, 1.4, 0.7), (0.06, 1.8, 0.9))),
        hl(F.x(0.08), F.y(0.47), 0.42 * F.h, op=0.5),
        *petals,
    ]
    return parts, [grad(f"{k}-g", [("0", "#f9ecc8"), ("1", "#efd28f")])]


@bottle("margiela-by-the-fireplace")
def _(k):
    return replica(k, "#e0912c", "#b8641a")


@bottle("margiela-jazz-club")
def _(k):
    return replica(k, "#e8a33d", "#c7771f")


@bottle("mfk-baccarat-rouge-540")
def _(k):
    F = Frame(1.39)
    parts = [
        F.part(0.0, 0.3, 0.45, f"url(#{k}-c)", rx=1.5, stroke="#a7843a", sw=0.8),
        F.part(0.0, 0.3, 0.16, "#f6e6b4", op=0.6),
        F.part(0.3, 0.36, 0.4, "#ece4cf"),
        F.part(0.36, 1.0, 0.86, "#f6f0e2", rx=3, stroke="#c9b99a", sw=1.2),
        F.part(0.4, 0.95, 0.76, f"url(#{k}-g)", rx=2),
        F.part(0.48, 0.82, 0.58, "#a01f22", stroke="#d8b46a", sw=0.8),
        *F.label_lines(0.55, 0.18, "#f1dfb8", rows=((0, 1.2, 0.7), (0.05, 1.2, 0.7))),
        *F.label_lines(0.69, 0.16, "#f1dfb8", rows=((0, 1.8, 1.0),)),
        F.part(0.96, 1.0, 0.92, "#ffffff", rx=1, op=0.7),
        hl(F.cx(0.76) + 2, F.y(0.4), 0.5 * F.h, op=0.6),
    ]
    return parts, [grad(f"{k}-c", [("0", "#c89b45"), ("0.5", "#f2dc9a"), ("1", "#c39542")], horizontal=True),
                   grad(f"{k}-g", [("0", "#fdf7ea"), ("1", "#f3e4c2")])]


@bottle("montblanc-explorer")
def _(k):
    F = Frame(1.96)
    parts = [
        F.part(0.0, 0.24, 0.63, "#141416", rx=4, stroke="#6b7078", sw=0.8),
        *[rect(F.cx(0.63) + i * 0.63 * F.w / 8, F.y(0.02), 1, 0.2 * F.h, "#2e3036") for i in range(1, 8)],
        F.part(0.24, 0.28, 0.66, "#c7cbcf"),
        F.part(0.28, 1.0, 0.94, "#eceeee", rx=4, stroke="#9ba1a5", sw=1),
        F.part(0.33, 0.84, 0.94, f"url(#{k}-g)"),
        circle(60, F.y(0.6), 0.06 * F.w, "#ffffff"), circle(60, F.y(0.6), 0.025 * F.w, "#1a1a1c"),
        F.part(0.86, 0.98, 0.84, "#ffffff", op=0.6),
        hl(F.x(0.08), F.y(0.86), 0.1 * F.h, op=0.7),
    ]
    return parts, [grad(f"{k}-g", [("0", "#2a2a2c"), ("0.5", "#141415"), ("1", "#242426")], horizontal=True)]


@bottle("mugler-alien")
def _(k):
    F = Frame(2.14)
    X, Y = F.x, F.y
    gem = (f"M{f(X(0.3))} {f(Y(0.2))} L{f(X(0.7))} {f(Y(0.2))} L{f(X(0.96))} {f(Y(0.4))} L{f(X(1))} {f(Y(0.92))} "
           f"L{f(X(0.9))} {f(Y(1))} L{f(X(0.1))} {f(Y(1))} L{f(X(0))} {f(Y(0.92))} L{f(X(0.04))} {f(Y(0.4))} Z")
    parts = [
        path(f"M60 {f(Y(0.0))} C{f(X(0.6))} {f(Y(0.06))} {f(X(0.64))} {f(Y(0.12))} {f(X(0.66))} {f(Y(0.2))} "
             f"L{f(X(0.34))} {f(Y(0.2))} C{f(X(0.36))} {f(Y(0.12))} {f(X(0.4))} {f(Y(0.06))} 60 {f(Y(0.0))} Z",
             fill=f"url(#{k}-c)", stroke="#7a5216", sw=0.7),
        path(gem, fill=f"url(#{k}-g)", stroke="#2a0e48", sw=1),
        path(f"M{f(X(0.3))} {f(Y(0.2))} L{f(X(0.4))} {f(Y(0.42))} L{f(X(0.6))} {f(Y(0.42))} L{f(X(0.7))} {f(Y(0.2))} "
             f"M{f(X(0.04))} {f(Y(0.4))} L{f(X(0.4))} {f(Y(0.42))} M{f(X(0.96))} {f(Y(0.4))} L{f(X(0.6))} {f(Y(0.42))} "
             f"M{f(X(0.4))} {f(Y(0.42))} L{f(X(0.34))} {f(Y(1))} M{f(X(0.6))} {f(Y(0.42))} L{f(X(0.66))} {f(Y(1))}",
             stroke="#c7a0de", sw=0.8, sop=0.6),
        *[wave(X(0.47), X(0.53), Y(0.5 + 0.06 * i), "#d6b46a", 1.2, 0.6, 3) for i in range(6)],
        path(f"M{f(X(0.0))} {f(Y(0.92))} L{f(X(0.1))} {f(Y(1))} L{f(X(0.9))} {f(Y(1))} L{f(X(1))} {f(Y(0.92))}",
             stroke="#d6b46a", sw=1.6),
    ]
    return parts, [grad(f"{k}-c", [("0", "#8a5a1e"), ("0.5", "#e3b864"), ("1", "#8a5a1e")], horizontal=True),
                   grad(f"{k}-g", [("0", "#7a3fb0"), ("0.5", "#4a1782"), ("1", "#26084d")])]


@bottle("mugler-angel")
def _(k):
    import math
    F = Frame(1.1)
    cx, cy, R, r = 60, F.y(0.56), 0.5 * F.w, 0.21 * F.w
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rad = R if i % 2 == 0 else r
        pts.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
    star = "M" + " L".join(f"{f(x)} {f(y)}" for x, y in pts) + " Z"
    facets = " ".join(f"M{f(cx)} {f(cy)} L{f(x)} {f(y)}" for x, y in pts)
    tip = pts[0]
    parts = [
        path(star, fill=f"url(#{k}-g)", stroke="#3a6fb0", sw=1),
        path(facets, stroke="#ffffff", sw=0.7, sop=0.55),
        path(f"M{f(tip[0])} {f(tip[1])} L{f(tip[0] + 7)} {f(tip[1] + 26)} L{f(tip[0] - 7)} {f(tip[1] + 26)} Z",
             fill=f"url(#{k}-s)", stroke="#8d939a", sw=0.7),
        circle(cx, cy, 2.2, "#ffffff", op=0.8),
    ]
    return parts, [grad(f"{k}-g", [("0", "#cfe0f3"), ("0.5", "#7fa9d9"), ("1", "#2f74c0")]),
                   grad(f"{k}-s", [("0", "#9aa0a6"), ("0.5", "#eef0f2"), ("1", "#9aa0a6")], horizontal=True)]


@bottle("pdm-delina")
def _(k):
    F = Frame(2.0, max_w=72)
    X, Y = F.x, F.y
    parts = [
        path(f"M{f(X(0.3))} {f(Y(0.2))} L{f(X(0.3))} {f(Y(0.12))} Q{f(X(0.3))} {f(Y(0.0))} 60 {f(Y(0.0))} "
             f"Q{f(X(0.7))} {f(Y(0.0))} {f(X(0.7))} {f(Y(0.12))} L{f(X(0.7))} {f(Y(0.2))} Z",
             fill=f"url(#{k}-c)", stroke="#8d939a", sw=0.7),
        ellipse(60, F.y(0.09), 0.1 * F.w, 0.035 * F.h, "#9aa0a6", op=0.6),
        F.part(0.2, 0.27, 0.34, "#f3c9d2", stroke="#d698a7", sw=0.6),
        path(f"M{f(X(0.18))} {f(Y(0.27))} L{f(X(0.82))} {f(Y(0.27))} Q{f(X(1))} {f(Y(0.27))} {f(X(1))} {f(Y(0.4))} "
             f"L{f(X(1))} {f(Y(0.95))} Q{f(X(1))} {f(Y(1))} {f(X(0.94))} {f(Y(1))} L{f(X(0.06))} {f(Y(1))} Q{f(X(0))} "
             f"{f(Y(1))} {f(X(0))} {f(Y(0.95))} L{f(X(0))} {f(Y(0.4))} Q{f(X(0))} {f(Y(0.27))} {f(X(0.18))} {f(Y(0.27))} Z",
             fill=f"url(#{k}-g)", stroke="#d4a3ad", sw=1),
        F.part(0.4, 0.92, 0.72, "none", stroke="#fbe9ec", sw=1.4, rx=5),
        path(f"M{f(X(0.66))} {f(Y(0.24))} C{f(X(0.86))} {f(Y(0.28))} {f(X(0.92))} {f(Y(0.36))} {f(X(0.9))} {f(Y(0.44))}",
             stroke="#e9aebb", sw=1.6, cap="round"),
        path(f"M{f(X(0.84))} {f(Y(0.44))} L{f(X(0.96))} {f(Y(0.44))} L{f(X(0.99))} {f(Y(0.66))} L{f(X(0.81))} {f(Y(0.66))} Z",
             fill="#efb6c3", stroke="#d698a7", sw=0.6),
        hl(F.x(0.08), F.y(0.34), 0.56 * F.h, op=0.5),
    ]
    return parts, [grad(f"{k}-c", [("0", "#b7bcc1"), ("0.5", "#eef0f2"), ("1", "#a9aeb3")], horizontal=True),
                   grad(f"{k}-g", [("0", "#f6e3e6"), ("1", "#ecd0d5")])]


@bottle("pdm-layton")
def _(k):
    F = Frame(1.75)
    X, Y = F.x, F.y
    parts = [
        F.part(0.0, 0.26, 0.36, f"url(#{k}-c)", rx=2, stroke="#8d939a", sw=0.7),
        F.part(0.26, 0.3, 0.3, "#b9bec3"),
        path(f"M{f(X(0.18))} {f(Y(0.3))} L{f(X(0.82))} {f(Y(0.3))} Q{f(X(1))} {f(Y(0.3))} {f(X(1))} {f(Y(0.42))} "
             f"L{f(X(1))} {f(Y(0.95))} Q{f(X(1))} {f(Y(1))} {f(X(0.94))} {f(Y(1))} L{f(X(0.06))} {f(Y(1))} Q{f(X(0))} "
             f"{f(Y(1))} {f(X(0))} {f(Y(0.95))} L{f(X(0))} {f(Y(0.42))} Q{f(X(0))} {f(Y(0.3))} {f(X(0.18))} {f(Y(0.3))} Z",
             fill=f"url(#{k}-g)", stroke="#0f1622", sw=1),
        path(f"M{f(X(0.18))} {f(Y(0.62))} C{f(X(0.22))} {f(Y(0.45))} {f(X(0.34))} {f(Y(0.42))} {f(X(0.4))} {f(Y(0.5))} "
             f"L{f(X(0.4))} {f(Y(0.66))} Z", fill="#1a2230"),
        path(f"M{f(X(0.82))} {f(Y(0.62))} C{f(X(0.78))} {f(Y(0.45))} {f(X(0.66))} {f(Y(0.42))} {f(X(0.6))} {f(Y(0.5))} "
             f"L{f(X(0.6))} {f(Y(0.66))} Z", fill="#1a2230"),
        path(f"M{f(X(0.42))} {f(Y(0.5))} L{f(X(0.58))} {f(Y(0.5))} L{f(X(0.58))} {f(Y(0.62))} L60 {f(Y(0.68))} "
             f"L{f(X(0.42))} {f(Y(0.62))} Z", fill="#1a2230", stroke="#3b4a62", sw=0.6),
        *F.label_lines(0.9, 0.3, "#8d9bb3", rows=((0, 1.0, 0.5),)),
        hl(F.x(0.06), F.y(0.36), 0.56 * F.h, op=0.18),
    ]
    return parts, [grad(f"{k}-c", [("0", "#9aa0a6"), ("0.5", "#e7e9eb"), ("1", "#9aa0a6")], horizontal=True),
                   grad(f"{k}-g", [("0", "#3b4a62"), ("0.5", "#25303c"), ("1", "#334256")], horizontal=True)]


@bottle("prada-luna-rossa-carbon")
def _(k):
    F = Frame(1.61)
    parts = [
        F.part(0.0, 0.03, 0.08, "#c80132", rx=1),
        F.part(0.03, 0.25, 0.37, f"url(#{k}-c)", rx=1.5, stroke="#6b7078", sw=0.8),
        F.part(0.25, 1.0, 1.0, f"url(#{k}-g)", rx=3, stroke="#0d0e0e", sw=1),
        F.part(0.25, 0.62, 0.12, "#ab0126"),
        *[rect(60 - 1.5, F.y(0.31 + 0.05 * i), 3, 1.6, "#ffffff", op=0.9) for i in range(5)],
        F.part(0.66, 0.67, 1.0, "#3a3d3c"),
        *F.label_lines(0.8, 0.22, "#b9bcbb", rows=((0, 1.2, 0.5),)),
        hl(F.x(0.05), F.y(0.29), 0.62 * F.h, op=0.15),
    ]
    return parts, [grad(f"{k}-c", [("0", "#8b9096"), ("0.5", "#d2d5d8"), ("1", "#8b9096")], horizontal=True),
                   grad(f"{k}-g", [("0", "#363636"), ("0.5", "#212423"), ("1", "#2a2c2c")], horizontal=True)]


@bottle("rabanne-1-million")
def _(k):
    F = Frame(2.64)
    X, Y = F.x, F.y
    parts = [
        path(f"M{f(X(0.25))} {f(Y(0.0))} L{f(X(0.75))} {f(Y(0.0))} Q{f(X(1))} {f(Y(0.0))} {f(X(1))} {f(Y(0.1))} "
             f"L{f(X(1))} {f(Y(0.97))} Q{f(X(1))} {f(Y(1))} {f(X(0.92))} {f(Y(1))} L{f(X(0.08))} {f(Y(1))} Q{f(X(0))} "
             f"{f(Y(1))} {f(X(0))} {f(Y(0.97))} L{f(X(0))} {f(Y(0.1))} Q{f(X(0))} {f(Y(0.0))} {f(X(0.25))} {f(Y(0.0))} Z",
             fill=f"url(#{k}-g)", stroke="#8a6a2a", sw=1),
        path(f"M{f(X(0))} {f(Y(0.14))} L{f(X(1))} {f(Y(0.14))}", stroke="#9b7a36", sw=0.8),
        F.part(0.3, 0.62, 0.2, "none", stroke="#9b7a36", sw=1.4),
        *F.label_lines(0.7, 0.26, "#8a6a2a", rows=((0, 1.6, 0.9),)),
        *F.label_lines(0.92, 0.3, "#8a6a2a", rows=((0, 0.9, 0.5),)),
        hl(F.x(0.08), F.y(0.17), 0.76 * F.h, op=0.5),
    ]
    return parts, [grad(f"{k}-g", [("0", "#b48a43"), ("0.3", "#f0d699"), ("0.7", "#e3c27e"), ("1", "#a07636")], horizontal=True)]


@bottle("rabanne-invictus")
def _(k):
    F = Frame(1.45)
    X, Y = F.x, F.y
    cup = F.outline([88, 86, 83, 80, 77, 73, 68, 62, 55, 47, 38, 30], 0.2, 0.78)
    parts = [
        path(f"M{f(X(0.1))} {f(Y(0.25))} C{f(X(-0.04))} {f(Y(0.2))} {f(X(-0.02))} {f(Y(0.02))} {f(X(0.14))} {f(Y(0.04))}",
             stroke="#b7bec6", sw=3.2, cap="round"),
        path(f"M{f(X(0.9))} {f(Y(0.25))} C{f(X(1.04))} {f(Y(0.2))} {f(X(1.02))} {f(Y(0.02))} {f(X(0.86))} {f(Y(0.04))}",
             stroke="#b7bec6", sw=3.2, cap="round"),
        F.part(0.0, 0.2, 0.74, f"url(#{k}-c)", rx=2, stroke="#7f8790", sw=0.8),
        *[F.part(0.05 + 0.04 * i, 0.06 + 0.04 * i, 0.74, "#8d959e") for i in range(3)],
        path(cup, fill=f"url(#{k}-g)", stroke="#4d5a78", sw=1),
        path(f"M60 {f(Y(0.22))} L60 {f(Y(0.76))}", stroke="#ffffff", sw=0.8, sop=0.4),
        F.part(0.78, 0.86, 0.22, "#c9d2dc"),
        F.part(0.86, 1.0, 0.56, f"url(#{k}-c)", rx=2, stroke="#7f8790", sw=0.8),
        hl(F.x(0.2), F.y(0.24), 0.36 * F.h, op=0.4),
    ]
    return parts, [grad(f"{k}-c", [("0", "#9aa3ad"), ("0.5", "#eef1f4"), ("1", "#9aa3ad")], horizontal=True),
                   grad(f"{k}-g", [("0", "#6f7fae"), ("0.6", "#a4b6d8"), ("1", "#d6e4fa")])]


@bottle("tom-ford-lost-cherry")
def _(k):
    return private_blend(k, "#7a0d12", "#4b0000", "#5a0306", "#fef5f6", "#2a0a0c", "#2e0204")


@bottle("tom-ford-oud-wood")
def _(k):
    return private_blend(k, "#4a4536", "#24211a", "#1c1b18", "#151515", "#e8e6e0", "#0c0b09")


@bottle("tom-ford-tobacco-vanille")
def _(k):
    return private_blend(k, "#4a2a0c", "#1c0d03", "#1a1714", "#c9963f", "#1c1206", "#0c0703")


@bottle("valentino-born-in-roma-donna")
def _(k):
    return born_in_roma(k, 1.48, "#fbe6e6", "#e9a7aa", "#e9b5b9", "#ffffff", "#1a1a1c", "#f2c3c6", "#141416")


@bottle("valentino-born-in-roma-uomo")
def _(k):
    return born_in_roma(k, 1.78, "#1a1a1c", "#b9b6bf", "#2b2b2f", "#7d7d86", "#0e0e10", "#c5a46a", "#141416")


@bottle("versace-eros")
def _(k):
    F = Frame(1.39)
    parts = [
        F.part(0.0, 0.05, 0.3, "#e3b23e", rx=1.5),
        F.part(0.05, 0.28, 0.3, f"url(#{k}-c)", rx=2, stroke="#06354a", sw=0.8),
        F.part(0.24, 0.28, 0.3, "#e3b23e"),
        F.part(0.28, 1.0, 1.0, f"url(#{k}-g)", rx=2, stroke="#06354a", sw=1),
        F.part(0.32, 0.96, 0.92, "none", stroke="#55c0d8", sw=1.2),
        F.part(0.35, 0.93, 0.84, "none", stroke="#55c0d8", sw=0.6),
        circle(60, F.y(0.55), 0.15 * F.w, "none", stroke="#7fd0e2", sw=1.2),
        circle(60, F.y(0.55), 0.08 * F.w, "#1b7d96", stroke="#7fd0e2", sw=0.8),
        *F.label_lines(0.78, 0.2, "#e3b23e", rows=((0, 1.4, 0.7), (0.05, 1.0, 0.5))),
        hl(F.x(0.06), F.y(0.31), 0.6 * F.h, op=0.25),
    ]
    return parts, [grad(f"{k}-c", [("0", "#0a4c60"), ("0.5", "#1a7fa0"), ("1", "#0a4c60")], horizontal=True),
                   grad(f"{k}-g", [("0", "#0a3240"), ("0.5", "#0a6a85"), ("1", "#2e9eb6")])]


@bottle("vr-flowerbomb")
def _(k):
    F = Frame(1.68)
    X, Y = F.x, F.y
    body = F.outline([62, 72, 72, 70, 82, 94, 99, 100, 100, 100, 99, 88, 76, 66, 54], 0.25, 1.0)
    parts = [
        F.part(0.0, 0.2, 0.34, f"url(#{k}-c)", rx=1.5, stroke="#b98a86", sw=0.7),
        path(body, fill=f"url(#{k}-g)", stroke="#d5a7a8", sw=1),
        path(f"M{f(X(0.03))} {f(Y(0.6))} L{f(X(0.28))} {f(Y(0.6))} M{f(X(0.72))} {f(Y(0.6))} L{f(X(0.97))} {f(Y(0.6))}",
             stroke="#ffffff", sw=0.9, sop=0.6),
        F.part(0.52, 0.72, 0.42, "#f7e8e8", stroke="#d5a7a8", sw=0.5),
        *F.label_lines(0.6, 0.13, "#8a6f73", rows=((0, 1.2, 0.6), (0.05, 0.9, 0.5))),
        circle(X(0.82), Y(0.18), 0.09 * F.w, "#1b1b1d", stroke="#6b7078", sw=0.6),
        path(f"M{f(X(0.64))} {f(Y(0.18))} L{f(X(0.74))} {f(Y(0.18))}", stroke="#b98a86", sw=1),
        hl(F.x(0.16), F.y(0.4), 0.36 * F.h, op=0.5),
    ]
    return parts, [grad(f"{k}-c", [("0", "#c99f9a"), ("0.5", "#f2d4cf"), ("1", "#c99f9a")], horizontal=True),
                   grad(f"{k}-g", [("0", "#fde3e0"), ("1", "#eebfbd")])]


@bottle("vr-spicebomb")
def _(k):
    F = Frame(1.79)
    X, Y = F.x, F.y
    body = F.outline([64, 72, 93, 96, 99, 99, 92, 93, 93, 93, 95, 100, 100, 92, 81, 72, 63], 0.15, 1.0)
    parts = [
        F.part(0.0, 0.15, 0.36, "#141416", rx=2, stroke="#6b7078", sw=0.8),
        circle(X(0.78), Y(0.12), 0.08 * F.w, "#1b1b1d", stroke="#6b7078", sw=0.7),
        path(f"M{f(X(0.6))} {f(Y(0.08))} C{f(X(0.7))} {f(Y(0.0))} {f(X(0.78))} {f(Y(0.02))} {f(X(0.78))} {f(Y(0.05))}",
             stroke="#8d939a", sw=1.2),
        path(body, fill=f"url(#{k}-g)", stroke="#3a3a3c", sw=1),
        F.part(0.48, 0.64, 1.0, "#141416"),
        *F.label_lines(0.53, 0.2, "#e8e8e8", rows=((0, 1.4, 0.7), (0.05, 0.9, 0.5))),
        *[path(f"M{f(X(x))} {f(Y(0.2))} L{f(X(x))} {f(Y(0.47))} M{f(X(x))} {f(Y(0.65))} L{f(X(x))} {f(Y(0.97))}",
               stroke="#4f4846", sw=1, sop=0.6) for x in (0.28, 0.5, 0.72)],
        path(f"M{f(X(0.04))} {f(Y(0.82))} L{f(X(0.96))} {f(Y(0.82))}", stroke="#4f4846", sw=1, sop=0.6),
        hl(F.x(0.1), F.y(0.24), 0.2 * F.h, op=0.5),
    ]
    return parts, [grad(f"{k}-g", [("0", "#8a837a"), ("0.5", "#d4ccc2"), ("1", "#7a736b")], horizontal=True)]


@bottle("ysl-black-opium")
def _(k):
    F = Frame(1.47)
    sparkles = [(0.15, 0.4), (0.3, 0.55), (0.82, 0.45), (0.7, 0.85), (0.2, 0.82), (0.9, 0.7), (0.45, 0.92),
                (0.6, 0.38), (0.12, 0.6), (0.86, 0.9), (0.38, 0.4), (0.75, 0.6)]
    parts = [
        F.part(0.0, 0.08, 0.2, "#111113", rx=4, stroke="#6b7078", sw=0.7),
        F.part(0.08, 0.12, 0.24, "#c9928f"),
        F.part(0.12, 0.25, 0.26, "#111113", rx=2, stroke="#6b7078", sw=0.7),
        F.part(0.25, 1.0, 1.0, f"url(#{k}-g)", rx=8, stroke="#000000", sw=1),
        *[circle(F.x(x), F.y(y), 0.9, "#cfc8d6", op=0.9) for x, y in sparkles],
        circle(60, F.y(0.6), 0.2 * F.w, f"url(#{k}-p)", stroke="#c9928f", sw=0.8),
        *F.label_lines(0.57, 0.12, "#1a1418", rows=((0, 2.0, 1.0), (0.06, 2.0, 1.0))),
        *F.label_lines(0.7, 0.08, "#1a1418", rows=((0, 0.8, 0.4),)),
        hl(F.x(0.07), F.y(0.3), 0.6 * F.h, op=0.18),
    ]
    return parts, [grad(f"{k}-g", [("0", "#2a2a30"), ("1", "#08080a")]),
                   grad(f"{k}-p", [("0", "#fbe2e0"), ("1", "#ee9c99")])]


@bottle("ysl-libre")
def _(k):
    F = Frame(1.75)
    X, Y = F.x, F.y
    parts = [
        path(f"M{f(F.cx(0.38))} {f(Y(0.05))} L{f(60 + 0.19 * F.w)} {f(Y(0.0))} L{f(60 + 0.19 * F.w)} {f(Y(0.18))} "
             f"L{f(F.cx(0.38))} {f(Y(0.18))} Z", fill="#0e0e10", stroke="#6b7078", sw=0.8),
        F.part(0.18, 0.25, 0.4, f"url(#{k}-c)"),
        *[rect(F.cx(0.4) + i * 0.4 * F.w / 9, F.y(0.185), 1.2, 0.06 * F.h, "#8a6a22", op=0.6) for i in range(1, 9)],
        F.part(0.25, 1.0, 0.91, "#f6f2e8", rx=2, stroke="#b8a888", sw=1),
        F.part(0.28, 0.96, 0.84, f"url(#{k}-g)", rx=1.5),
        ellipse(X(0.34), Y(0.82), 0.14 * F.w, 0.06 * F.h, "none", stroke="#c9a45a", sw=2.2),
        path(f"M{f(X(0.1))} {f(Y(0.82))} L{f(X(0.6))} {f(Y(0.82))}", stroke="#c9a45a", sw=2.4, cap="round"),
        hl(F.x(0.1), F.y(0.3), 0.6 * F.h, op=0.55),
    ]
    return parts, [grad(f"{k}-c", [("0", "#b8913e"), ("0.5", "#ecd08c"), ("1", "#b8913e")], horizontal=True),
                   grad(f"{k}-g", [("0", "#fcf3dc"), ("1", "#f6e2a9")])]


@bottle("ysl-y")
def _(k):
    F = Frame(2.35)
    parts = [
        F.part(0.0, 0.24, 0.54, "#1a1a1c", rx=1.5, stroke="#6b7078", sw=0.8),
        *[F.part(0.02 + 0.03 * i, 0.03 + 0.03 * i, 0.54, "#2f3034") for i in range(7)],
        F.part(0.24, 0.26, 0.6, "#4a4c50"),
        F.part(0.26, 1.0, 1.0, f"url(#{k}-g)", rx=2, stroke="#04060a", sw=1),
        F.part(0.35, 0.43, 0.6, "#f2f2f2"),
        *F.label_lines(0.39, 0.2, "#1a1a1c", rows=((0, 1.3, 0.7),)),
        hl(F.x(0.06), F.y(0.3), 0.64 * F.h, op=0.18),
    ]
    return parts, [grad(f"{k}-g", [("0", "#030303"), ("0.45", "#111a22"), ("0.75", "#486375"), ("1", "#b5cad9")])]


# Creed's charcoal glass needs its gradient registered with the others.
_git = BOTTLES["creed-green-irish-tweed"]
BOTTLES["creed-green-irish-tweed"] = lambda k: (lambda pd: (pd[0], pd[1] + [BOTTLES_EXTRA_DEFS[k]]))(_git(k))


def main() -> None:
    keys = sys.argv[1:] or sorted(BOTTLES)
    OUT.mkdir(parents=True, exist_ok=True)
    for k in keys:
        (OUT / f"{k}.svg").write_text(render(k), encoding="utf-8")
    print(f"wrote {len(keys)} drawings to {OUT}")


if __name__ == "__main__":
    main()
