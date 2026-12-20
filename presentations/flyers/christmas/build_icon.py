#!/usr/bin/env python3
"""Build the Christmas-wrapped Go Study app icon (standalone SVG + HTML)."""
from __future__ import annotations

import base64
import math
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = HERE / "assets"
ICON = (ASSETS / "icon_clean.png").read_bytes()
ICON_B64 = base64.b64encode(ICON).decode("ascii")

W = H = 720
CX = CY = 360
ICON_SIZE = 300
ICON_X = CX - ICON_SIZE // 2
ICON_Y = CY - ICON_SIZE // 2
random.seed(20261220)

rng = random.Random(1120)


def pt(angle_deg: float, radius: float, tangent: float = 0.0) -> tuple[float, float]:
    a = math.radians(angle_deg)
    ux, uy = math.sin(a), -math.cos(a)
    vx, vy = math.cos(a), math.sin(a)
    return (CX + ux * radius + vx * tangent, CY + uy * radius + vy * tangent)


def sprig(angle: float, r0: float, r1: float, needles: int, colors: list[str],
          width: float = 4.2, length: float = 34.0, curve: float = 0.0,
          needle_spread: float = 52.0) -> list[str]:
    """An evergreen sprig radiating out from the icon."""
    out: list[str] = []
    a = math.radians(angle)
    ux, uy = math.sin(a), -math.cos(a)
    vx, vy = math.cos(a), math.sin(a)

    def stem_point(t: float) -> tuple[float, float, float, float]:
        r = r0 + (r1 - r0) * t
        tang = curve * math.sin(math.pi * t)
        px = CX + ux * r + vx * tang
        py = CY + uy * r + vy * tang
        # local derivative direction
        dr = (r1 - r0)
        dtang = curve * math.pi * math.cos(math.pi * t)
        dx = ux * dr + vx * dtang
        dy = uy * dr + vy * dtang
        norm = math.hypot(dx, dy) or 1.0
        return px, py, dx / norm, dy / norm

    # stem
    x0, y0, _, _ = stem_point(0.0)
    x1, y1, _, _ = stem_point(1.0)
    cxm, cym, _, _ = stem_point(0.5)
    out.append(
        f'<path d="M{x0:.1f} {y0:.1f} Q{cxm:.1f} {cym:.1f} {x1:.1f} {y1:.1f}" '
        f'fill="none" stroke="{colors[-1]}" stroke-width="{width * 0.9:.1f}" stroke-linecap="round"/>'
    )

    for i in range(needles):
        t = 0.08 + 0.9 * (i / max(1, needles - 1))
        px, py, dx, dy = stem_point(t)
        # tangent vector
        tx, ty = -dy, dx
        lg = length * (0.72 + 0.42 * math.sin(math.pi * min(1.0, t * 1.1))) * rng.uniform(0.82, 1.12)
        for side in (-1, 1):
            spread = math.radians(needle_spread + rng.uniform(-9, 9))
            # blend stem direction with sideways
            nx = dx * math.cos(spread) + side * tx * math.sin(spread)
            ny = dy * math.cos(spread) + side * ty * math.sin(spread)
            ex, ey = px + nx * lg, py + ny * lg
            col = colors[(i + (0 if side < 0 else 1)) % len(colors)]
            out.append(
                f'<line x1="{px:.1f}" y1="{py:.1f}" x2="{ex:.1f}" y2="{ey:.1f}" '
                f'stroke="{col}" stroke-width="{width:.1f}" stroke-linecap="round"/>'
            )
            # light needle highlight on a few
            if i % 3 == 0:
                ex2, ey2 = px + nx * lg * 0.68, py + ny * lg * 0.68
                out.append(
                    f'<line x1="{px:.1f}" y1="{py:.1f}" x2="{ex2:.1f}" y2="{ey2:.1f}" '
                    f'stroke="#7fd39a" stroke-opacity="0.55" stroke-width="{max(1.5, width * 0.42):.1f}" stroke-linecap="round"/>'
                )

    # tip needles
    px, py, dx, dy = stem_point(1.0)
    tx, ty = -dy, dx
    for side in (-1, 1):
        spread = math.radians(24)
        nx = dx * math.cos(spread) + side * tx * math.sin(spread)
        ny = dy * math.cos(spread) + side * ty * math.sin(spread)
        out.append(
            f'<line x1="{px:.1f}" y1="{py:.1f}" x2="{px + nx * 22:.1f}" y2="{py + ny * 22:.1f}" '
            f'stroke="{colors[1]}" stroke-width="{width * 0.8:.1f}" stroke-linecap="round"/>'
        )
    return out


def ball(angle: float, radius: float, r: float, grad: str, name: str, tilt: float = 0.0) -> str:
    x, y = pt(angle, radius)
    return f"""
    <g transform="translate({x:.1f} {y:.1f}) rotate({tilt:.1f})">
      <ellipse cx="0" cy="{r * 0.92:.1f}" rx="{r * 0.82:.1f}" ry="{r * 0.28:.1f}" fill="#5b1830" opacity="0.22"/>
      <rect x="-8" y="{-r - 11:.1f}" width="16" height="12" rx="3" fill="#d6a23f"/>
      <circle cx="0" cy="{-r - 14:.1f}" r="5" fill="none" stroke="#d6a23f" stroke-width="2.5"/>
      <circle cx="0" cy="0" r="{r:.1f}" fill="url(#{grad})"/>
      <ellipse cx="{-r * 0.33:.1f}" cy="{-r * 0.4:.1f}" rx="{r * 0.28:.1f}" ry="{r * 0.16:.1f}"
               fill="#ffffff" opacity="0.62" transform="rotate(-32 {-r * 0.33:.1f} {-r * 0.4:.1f})"/>
      <path d="M{r * 0.55:.1f} {r * 0.25:.1f} A{r * 0.72:.1f} {r * 0.72:.1f} 0 0 1 {r * 0.15:.1f} {r * 0.78:.1f}"
            fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="4" stroke-linecap="round"/>
      {name}
    </g>"""


def snowflake(x: float, y: float, r: float, opacity: float = 0.9, color: str = "#ffffff") -> str:
    out = [f'<g transform="translate({x} {y})" stroke="{color}" stroke-opacity="{opacity}" '
           f'stroke-width="{max(2.2, r * 0.075):.1f}" stroke-linecap="round" fill="none">']
    for i in range(6):
        a = math.radians(i * 60)
        dx, dy = math.sin(a), -math.cos(a)
        ex, ey = dx * r, dy * r
        out.append(f'<line x1="0" y1="0" x2="{ex:.1f}" y2="{ey:.1f}"/>')
        # branches at 65% and 40% of arm
        for frac, blen in ((0.62, 0.3), (0.38, 0.22)):
            bx, by = dx * r * frac, dy * r * frac
            for side in (-1, 1):
                ba = a + side * math.radians(52)
                out.append(
                    f'<line x1="{bx:.1f}" y1="{by:.1f}" '
                    f'x2="{bx + math.sin(ba) * r * blen:.1f}" y2="{by - math.cos(ba) * r * blen:.1f}"/>'
                )
    out.append("</g>")
    return "\n".join(out)


def sparkle(x: float, y: float, r: float, fill: str = "#fff4c8", opacity: float = 0.95) -> str:
    d = (f"M{x} {y - r} Q{x + r * 0.16} {y - r * 0.16} {x + r} {y} "
         f"Q{x + r * 0.16} {y + r * 0.16} {x} {y + r} "
         f"Q{x - r * 0.16} {y + r * 0.16} {x - r} {y} "
         f"Q{x - r * 0.16} {y - r * 0.16} {x} {y - r} Z")
    return f'<path d="{d}" fill="{fill}" opacity="{opacity}"/>'


def candy_cane(x: float, y: float, scale: float, rot: float) -> str:
    return f"""
    <g transform="translate({x:.1f} {y:.1f}) rotate({rot:.1f}) scale({scale:.2f})">
      <path d="M-8 62 L-8 -28 A26 26 0 0 1 44 -28 L44 2" fill="none" stroke="#8c1f2f" stroke-opacity="0.22"
            stroke-width="34" stroke-linecap="round" transform="translate(4 6)"/>
      <path d="M-8 62 L-8 -28 A26 26 0 0 1 44 -28 L44 2" fill="none" stroke="#fffaf5"
            stroke-width="27" stroke-linecap="round"/>
      <path d="M-8 62 L-8 -28 A26 26 0 0 1 44 -28 L44 2" fill="none" stroke="#e3223f"
            stroke-width="27" stroke-dasharray="11 19" stroke-dashoffset="4"/>
      <path d="M-15 55 L-15 -25" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="6" stroke-linecap="round"/>
    </g>"""


def pinecone(x: float, y: float, scale: float, rot: float) -> str:
    scales = []
    rows = [(-24, [-12, 0, 12], 7.5), (-12, [-15, -5, 5, 15], 8.0),
            (0, [-13, 0, 13], 8.5), (12, [-11, 0, 11], 8.0), (23, [-7, 6], 6.5)]
    for ry, xs, rr in rows:
        for rx in xs:
            scales.append(
                f'<ellipse cx="{rx}" cy="{ry}" rx="{rr}" ry="7.5" fill="#8a5a34" stroke="#4a2a14" stroke-width="1.4"/>'
            )
            scales.append(
                f'<ellipse cx="{rx - 1.5}" cy="{ry - 2}" rx="{rr * 0.55:.1f}" ry="3.2" fill="#c08a55" opacity="0.55"/>'
            )
    return f"""
    <g transform="translate({x:.1f} {y:.1f}) rotate({rot:.1f}) scale({scale:.2f})">
      <ellipse cx="0" cy="42" rx="20" ry="8" fill="#4a1a2a" opacity="0.18"/>
      <ellipse cx="0" cy="0" rx="24" ry="36" fill="url(#pineGrad)"/>
      {''.join(scales)}
    </g>"""


# ── assemble ─────────────────────────────────────────────────────────────────
parts: list[str] = []
ball_defs = [
    ("ballRed", "#ffb0b0", "#ff4f60", "#c41432", "#7d0a1d"),
    ("ballPink", "#ffe0ec", "#ff9dc2", "#e55a8e", "#ac3462"),
    ("ballSilver", "#ffffff", "#e8edf4", "#aeb8c7", "#74808f"),
    ("ballGold", "#fff6d0", "#ffd76a", "#e4a623", "#a86f0c"),
]
grad_parts = []
for name, c1, c2, c3, c4 in ball_defs:
    grad_parts.append(
        f'<radialGradient id="{name}" cx="34%" cy="28%" r="78%">'
        f'<stop offset="0%" stop-color="{c1}"/><stop offset="32%" stop-color="{c2}"/>'
        f'<stop offset="76%" stop-color="{c3}"/><stop offset="100%" stop-color="{c4}"/>'
        f'</radialGradient>'
    )

# background & shadow
parts.append(f'<rect width="{W}" height="{H}" fill="url(#bg)"/>')
parts.append('<circle cx="360" cy="320" r="330" fill="url(#halo)"/>')
parts.append('<ellipse cx="360" cy="628" rx="235" ry="34" fill="#7c2b48" opacity="0.32" filter="url(#blur16)"/>')
parts.append('<ellipse cx="360" cy="632" rx="150" ry="18" fill="#611c36" opacity="0.26" filter="url(#blur8)"/>')

# soft snowflakes in corners (behind wreath)
for (x, y, r, op) in [(78, 96, 27, 0.62), (650, 78, 22, 0.55), (60, 610, 19, 0.45),
                      (662, 620, 25, 0.5), (126, 232, 12, 0.45), (606, 236, 14, 0.42)]:
    parts.append(snowflake(x, y, r, op, "#fff8fb"))

# back wreath branches
greens = [["#0f4a31", "#165c3d", "#1d6d48"], ["#145438", "#1c6846", "#277b52"],
          ["#1a6141", "#237a4f", "#33915e"], ["#0e452e", "#15583a", "#1d6b47"]]
n_sprigs = 46
for i in range(n_sprigs):
    ang = i * 360.0 / n_sprigs + rng.uniform(-3.4, 3.4)
    r0 = 158 + rng.uniform(-10, 12)
    r1 = r0 + 92 + rng.uniform(-10, 24)
    # sparser at the four icon corners so the square peeks out; dense elsewhere
    curve = rng.uniform(-24, 24)
    col = greens[i % len(greens)]
    parts.append(f'<g>{"".join(sprig(ang, r0, r1, 15, col, 4.6, rng.uniform(28, 38), curve))}</g>')

# second lighter inner layer
for i in range(30):
    ang = i * 12 + rng.uniform(-5, 5)
    col = ["#1f6f4a", "#2a8358", "#3a9a68"]
    parts.append(f'<g opacity="0.9">{"".join(sprig(ang, 172, 238, 12, col, 3.6, 25, rng.uniform(-16, 16), 58))}</g>')

# fairy light wire ring
parts.append(f'<circle cx="{CX}" cy="{CY}" r="184" fill="none" stroke="#e0b25a" stroke-width="3" opacity="0.62"/>')
parts.append(f'<circle cx="{CX}" cy="{CY}" r="184" fill="none" stroke="#fff3c4" stroke-width="1" opacity="0.55" stroke-dasharray="3 9"/>')

# app icon (rounded square, glossy 3D-ish)
parts.append(f'''
<g filter="url(#iconShadow)">
  <rect x="{ICON_X - 10}" y="{ICON_Y - 8}" width="{ICON_SIZE + 20}" height="{ICON_SIZE + 22}" rx="74" fill="#5b1730" opacity="0.4" filter="url(#blur8)"/>
  <rect x="{ICON_X}" y="{ICON_Y}" width="{ICON_SIZE}" height="{ICON_SIZE}" rx="66" fill="url(#iconBg)"/>
  <image href="data:image/png;base64,{ICON_B64}" x="{ICON_X + 6}" y="{ICON_Y + 6}"
         width="{ICON_SIZE - 12}" height="{ICON_SIZE - 12}" preserveAspectRatio="xMidYMid slice"
         clip-path="url(#iconClip)"/>
  <rect x="{ICON_X}" y="{ICON_Y}" width="{ICON_SIZE}" height="{ICON_SIZE}" rx="66" fill="none"
        stroke="#ffffff" stroke-opacity="0.85" stroke-width="7"/>
  <rect x="{ICON_X + 4}" y="{ICON_Y + 4}" width="{ICON_SIZE - 8}" height="{ICON_SIZE - 8}" rx="62" fill="none"
        stroke="#d8c9e8" stroke-opacity="0.7" stroke-width="3"/>
  <path d="M{ICON_X + 30} {ICON_Y + 14} L{ICON_X + 218} {ICON_Y + 14} L{ICON_X + 122} {ICON_Y + 106} L{ICON_X + 18} {ICON_Y + 106} Z"
        fill="#ffffff" opacity="0.16"/>
  <rect x="{ICON_X}" y="{ICON_Y}" width="{ICON_SIZE}" height="{ICON_SIZE}" rx="66" fill="url(#iconShade)"/>
</g>''')

# front branches overlapping icon corners / edges
front_angles = [8, 24, 42, 58, 74, 92, 108, 124, 142, 158, 174, 192, 208, 224, 242, 258,
                276, 292, 308, 326, 342, 356]
for i, ang in enumerate(front_angles):
    ang += rng.uniform(-4, 4)
    r0 = 172 + rng.uniform(-4, 6)
    r1 = r0 + 74 + rng.uniform(-8, 16)
    col = greens[(i + 1) % len(greens)]
    parts.append(f'<g>{"".join(sprig(ang, r0, r1, 12, col, 4.0, rng.uniform(24, 34), rng.uniform(-20, 20), 50))}</g>')

# tiny front sprigs on icon corners for a wrapped look
for ang in (44, 136, 224, 316):
    col = ["#2b8559", "#3a9a68", "#237a4f"]
    parts.append(f'<g>{"".join(sprig(ang + rng.uniform(-5, 5), 176, 236, 10, col, 3.5, 24, rng.uniform(-12, 12), 56))}</g>')

# fairy lights around the icon frame
bulb_positions = []
for i in range(34):
    ang = i * 360.0 / 34 + rng.uniform(-3, 3)
    rad = 181 + rng.uniform(-7, 7)
    bulb_positions.append((ang, rad))
for ang, rad in bulb_positions:
    x, y = pt(ang, rad)
    tint = rng.choice(["#fff6cc", "#ffe6a0", "#fff2b8", "#ffd979"])
    parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="14" fill="#ffe08a" opacity="0.42" filter="url(#blur8)"/>')
    parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="6.5" fill="{tint}" stroke="#f0b63c" stroke-width="1.6"/>')
    parts.append(f'<circle cx="{x - 2:.1f}" cy="{y - 2:.1f}" r="2.2" fill="#ffffff" opacity="0.9"/>')

# ornaments (on the ring, some over branches)
parts.append(ball(22, 232, 36, "ballRed", "", -14))
parts.append(ball(74, 238, 30, "ballSilver", "", 8))
parts.append(ball(126, 234, 34, "ballPink", "", 16))
parts.append(ball(168, 244, 22, "ballGold", "", 0))
parts.append(ball(212, 238, 38, "ballRed", "", -18))
parts.append(ball(258, 236, 30, "ballGold", "", 10))
parts.append(ball(302, 240, 34, "ballPink", "", 12))
parts.append(ball(344, 234, 28, "ballSilver", "", -10))

# holly berries near top-left and top-right
for (hx, hy, ang) in [(206, 200, -20), (522, 196, 25), (182, 470, 15), (548, 466, -20)]:
    parts.append(f'<g transform="translate({hx} {hy}) rotate({ang})">')
    for dx, dy, r in [(-8, 0, 7.5), (7, -5, 7), (3, 8, 6.5)]:
        parts.append(f'<circle cx="{dx}" cy="{dy}" r="{r}" fill="url(#ballRed)"/>')
        parts.append(f'<circle cx="{dx - r * 0.3:.1f}" cy="{dy - r * 0.35:.1f}" r="{r * 0.28:.1f}" fill="#fff" opacity="0.7"/>')
    parts.append('</g>')

# candy canes
parts.append(candy_cane(142, 438, 0.95, -42))
parts.append(candy_cane(566, 372, 0.9, 24))

# pinecones
parts.append(pinecone(204, 520, 1.05, 30))
parts.append(pinecone(534, 526, 1.0, -26))

# sparkles and tiny gold dots
for (x, y, r) in [(108, 300, 9), (630, 286, 8), (260, 116, 7), (466, 104, 8),
                  (90, 508, 7), (636, 490, 9), (300, 632, 6), (436, 636, 7),
                  (430, 148, 5), (164, 156, 5)]:
    parts.append(sparkle(x, y, r))

# foreground snow dots
for _ in range(28):
    x = rng.uniform(24, 696)
    y = rng.uniform(24, 696)
    if 190 < x < 530 and 170 < y < 510:
        continue
    parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rng.uniform(1.8, 4.2):.1f}" fill="#ffffff" opacity="{rng.uniform(0.35, 0.8):.2f}"/>')

defs = f"""
<defs>
  <radialGradient id="bg" cx="50%" cy="36%" r="78%">
    <stop offset="0%" stop-color="#ffd6e0"/>
    <stop offset="45%" stop-color="#f9b3c5"/>
    <stop offset="100%" stop-color="#e98ba4"/>
  </radialGradient>
  <radialGradient id="halo" cx="50%" cy="44%" r="52%">
    <stop offset="0%" stop-color="#fff0f4" stop-opacity="0.9"/>
    <stop offset="62%" stop-color="#ffd0dc" stop-opacity="0.38"/>
    <stop offset="100%" stop-color="#ffd0dc" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="iconBg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#fbf9ff"/><stop offset="100%" stop-color="#ece7f7"/>
  </linearGradient>
  <linearGradient id="iconShade" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#ffffff" stop-opacity="0.18"/>
    <stop offset="45%" stop-color="#ffffff" stop-opacity="0"/>
    <stop offset="100%" stop-color="#4b2a63" stop-opacity="0.12"/>
  </linearGradient>
  <radialGradient id="pineGrad" cx="35%" cy="28%" r="80%">
    <stop offset="0%" stop-color="#b07a47"/><stop offset="40%" stop-color="#8a5630"/>
    <stop offset="100%" stop-color="#4b2913"/>
  </radialGradient>
  {''.join(grad_parts)}
  <clipPath id="iconClip">
    <rect x="{ICON_X}" y="{ICON_Y}" width="{ICON_SIZE}" height="{ICON_SIZE}" rx="66"/>
  </clipPath>
  <filter id="blur16" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="16"/>
  </filter>
  <filter id="blur8" x="-60%" y="-60%" width="220%" height="220%">
    <feGaussianBlur stdDeviation="8"/>
  </filter>
  <filter id="iconShadow" x="-40%" y="-40%" width="180%" height="180%">
    <feDropShadow dx="0" dy="22" stdDeviation="16" flood-color="#5e1731" flood-opacity="0.42"/>
  </filter>
</defs>
"""

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
{defs}
{''.join(parts)}
</svg>'''

(ASSETS / "gostudy-christmas-icon.svg").write_text(svg, encoding="utf-8")

html = f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Go Study — icône de Noël</title>
<style>
  html, body {{ margin: 0; width: {W}px; height: {H}px; overflow: hidden; background: #f6a9bd; }}
  svg {{ display: block; width: {W}px; height: {H}px; }}
</style>
</head>
<body>
{svg}
</body>
</html>
"""
(HERE / "xmas-icon.html").write_text(html, encoding="utf-8")
print("wrote", ASSETS / "gostudy-christmas-icon.svg", "and", HERE / "xmas-icon.html")
