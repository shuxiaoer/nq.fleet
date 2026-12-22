#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Render the G15 cover raster (cover-15.png) with PIL, cloning cover-11.svg.

No SVG rasterizer is available in this environment, so the cover is drawn
directly with Pillow at 1080x1080 RGB. Every coordinate mirrors cover-15.svg.

Font note: Hiragino Sans GB.ttc on this box ships W3 and W6 only. The SVG asks
for weight 700/800; W6 is the heaviest face available, so it is used for both
and the difference is reported. Menlo.ttc is present for the monospace rows.
"""
from PIL import Image, ImageDraw, ImageFont

W = H = 1080
NAVY = (6, 8, 18)
PANEL = (17, 19, 28)
STROKE_TEAL = (29, 68, 91)
TEAL = (127, 209, 192)
PURPLE = (72, 66, 129)
SLATE = (200, 202, 219)
MUTED = (132, 134, 145)
WHITE = (247, 250, 255)
STRIP = (45, 65, 103)

SANS = "/System/Library/Fonts/Hiragino Sans GB.ttc"
MONO = "/System/Library/Fonts/Menlo.ttc"

# W3 = regular, W6 = heaviest available (stands in for 700/800)
def sans(size, heavy=False):
    return ImageFont.truetype(SANS, size, index=2 if heavy else 0)

def mono(size):
    return ImageFont.truetype(MONO, size, index=0)

f_label = sans(24)
f_card = mono(19)
f_caption = sans(21)
f_title = sans(50, heavy=True)
f_badge = sans(21)
f_badge_no = sans(21, heavy=True)
f_footer = sans(17)
f_nq = sans(18, heavy=True)

img = Image.new("RGB", (W, H), NAVY)
d = ImageDraw.Draw(img)


def baseline(x, y, text, font, fill):
    """Draw text so that y is the typographic baseline (SVG semantics)."""
    asc = font.getmetrics()[0]
    d.text((x, y - asc), text, font=font, fill=fill)


def baseline_center(cx, y, text, font, fill):
    asc = font.getmetrics()[0]
    w = d.textbbox((0, 0), text, font=font)[2]
    d.text((cx - w / 2, y - asc), text, font=font, fill=fill)


def baseline_right(rx, y, text, font, fill):
    asc = font.getmetrics()[0]
    w = d.textbbox((0, 0), text, font=font)[2]
    d.text((rx - w, y - asc), text, font=font, fill=fill)


def spaced(x, y, text, font, fill, tracking):
    """Letter-spaced text, SVG letter-spacing semantics, baseline y."""
    asc = font.getmetrics()[0]
    cx = x
    for ch in text:
        d.text((cx, y - asc), ch, font=font, fill=fill)
        cx += d.textbbox((0, 0), ch, font=font)[2] + tracking


# ---- logo badge (translate 64,60) ----
BX, BY = 64, 60
d.rounded_rectangle([BX, BY, BX + 80, BY + 80], radius=18, fill=PANEL,
                    outline=STROKE_TEAL, width=2)
d.ellipse([BX + 24, BY + 24, BX + 56, BY + 56], fill=STROKE_TEAL,
          outline=WHITE, width=2)
baseline_center(BX + 40, BY + 47, "nq", f_nq, WHITE)
for dx, dy in [(40, 16), (63, 28), (63, 52), (40, 64), (17, 52), (17, 28)]:
    cx, cy = BX + dx, BY + dy
    d.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=TEAL)

# ---- brand label ----
spaced(160, 112, "nq.fleet", f_label, MUTED, 5)

# ---- center illustration: workspace.yaml file card ----
CX0, CY0, CX1, CY1 = 200, 200, 880, 540
d.rounded_rectangle([CX0, CY0, CX1, CY1], radius=16, fill=PANEL,
                    outline=STROKE_TEAL, width=2)
d.rounded_rectangle([CX0, CY0, CX1, CY0 + 46], radius=16, fill=STRIP)
baseline(232, 228, "workspace.yaml", f_card, SLATE)

for i, line in enumerate([
    'version: "1"',
    "root: /Volumes/codebase",
    "interpreter: ontonexus/.venv/bin/python",
    "pythonpath: [ontonexus/src, ningque/src]",
]):
    baseline(232, 296 + i * 32, line, f_card, TEAL)

d.line([220, 408, 860, 408], fill=STRIP, width=2)

baseline(232, 422, "- id: ontonexus", f_card, SLATE)
baseline(232, 454, "  mode: source", f_card, SLATE)

# ---- caption ----
baseline_center(540, 590, "一张表 · 表头 5 字段 · 5 分组 · 7 仓字段", f_caption, TEAL)

# ---- title ----
baseline(64, 880, "workspace.yaml", f_title, WHITE)
baseline(64, 940, "配置指南", f_title, WHITE)

# ---- issue badge ----
d.rounded_rectangle([64, 975, 384, 1031], radius=28, fill=PANEL,
                    outline=PURPLE, width=2)
baseline(88, 1011, "深入浅出系列", f_badge, TEAL)
baseline_right(316, 1011, "No.15", f_badge_no, WHITE)

# ---- footer ----
baseline_right(1010, 1040, "github.com/shuxiaoer/nq.fleet · MIT", f_footer, MUTED)

img.save("/Volumes/codebase/nq.fleet/assets/cover-15.png")
print("saved", img.size, img.mode)
