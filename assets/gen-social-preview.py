#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Render the nq.fleet GitHub social preview (1280x640 OG image) with Pillow.

Mirrors the palette and type of assets/card-social.gen.py so the share card
matches the rest of the campaign assets. GitHub recommends 1280x640 (2:1),
PNG under 1MB. No red-line wording: states the proposition and the honest
boundary only.
"""
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 640
NAVY = (6, 8, 18)
PANEL = (17, 19, 28)
STROKE_TEAL = (29, 68, 91)
TEAL = (127, 209, 192)
PURPLE = (72, 66, 129)
STRIP = (45, 65, 103)
SLATE = (200, 202, 219)
MUTED = (132, 134, 145)
WHITE = (247, 250, 255)

SANS = "/System/Library/Fonts/Hiragino Sans GB.ttc"


def sans(size, heavy=False):
    return ImageFont.truetype(SANS, size, index=2 if heavy else 0)


def baseline(d, x, y, text, font, fill):
    asc = font.getmetrics()[0]
    d.text((x, y - asc), text, font=font, fill=fill)


def baseline_center(d, cx, y, text, font, fill):
    asc = font.getmetrics()[0]
    w = d.textbbox((0, 0), text, font=font)[2]
    d.text((cx - w / 2, y - asc), text, font=font, fill=fill)


def spaced(d, x, y, text, font, fill, tracking):
    asc = font.getmetrics()[0]
    cx = x
    for ch in text:
        d.text((cx, y - asc), ch, font=font, fill=fill)
        cx += d.textbbox((0, 0), ch, font=font)[2] + tracking


def logo(d, bx=64, by=56):
    d.rounded_rectangle([bx, by, bx + 80, by + 80], radius=18, fill=PANEL,
                        outline=STROKE_TEAL, width=2)
    d.ellipse([bx + 24, by + 24, bx + 56, by + 56], fill=STROKE_TEAL,
              outline=WHITE, width=2)
    baseline_center(d, bx + 40, by + 47, "nq", sans(18, True), WHITE)
    for dx, dy in [(40, 16), (63, 28), (63, 52), (40, 64), (17, 52), (17, 28)]:
        cx, cy = bx + dx, by + dy
        d.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=TEAL)


img = Image.new("RGB", (W, H), NAVY)
d = ImageDraw.Draw(img)

# faint panel behind the role grid
d.rounded_rectangle([640, 72, 1216, 568], radius=22, fill=PANEL,
                    outline=STROKE_TEAL, width=2)

logo(d)
spaced(d, 160, 104, "nq.fleet · VIBE CODING 治理层", sans(22), MUTED, 4)

# proposition
baseline(d, 64, 196, "一个人 + 一队 AI Agent", sans(30), TEAL)
baseline(d, 64, 254, "+ 一套治理", sans(30), TEAL)
baseline(d, 64, 330, "= 一人公司", sans(66, True), WHITE)
baseline(d, 64, 424, "opencode 的 AI 编队治理插件", sans(22), SLATE)

# honest boundary
baseline(d, 64, 490, "判官是关键词匹配，不是语义；", sans(17), MUTED)
baseline(d, 64, 516, "运行时目前只强制判官 edit: deny。", sans(17), MUTED)

# role grid (2 cols x 5 rows)
baseline(d, 668, 116, "10 个 AI 同事 · 各有编制", sans(20), TEAL)
roles = [
    ("小馒头", STROKE_TEAL), ("寕缺", STROKE_TEAL),
    ("亭亭玉立", STROKE_TEAL), ("啄木鸟", PURPLE),
    ("鲁班", PURPLE), ("墨客", PURPLE),
    ("画师", STRIP), ("算盘", STRIP),
    ("猫头鹰", STRIP), ("判官", TEAL),
]
col_x = [668, 946]
row_y = [150, 214, 278, 342, 406]
for i, (name, stroke) in enumerate(roles):
    cx = col_x[i % 2]
    cy = row_y[i // 2]
    d.rounded_rectangle([cx, cy, cx + 240, cy + 46], radius=22,
                        fill=(13, 29, 38), outline=stroke, width=2)
    baseline_center(d, cx + 120, cy + 30, name, sans(20), WHITE)

# gates line inside panel
for gx, label, stroke in [(668, "权限位", STROKE_TEAL),
                          (806, "预算预检", PURPLE),
                          (944, "SHA 回执", STRIP)]:
    d.rounded_rectangle([gx, 470, gx + 120, 512], radius=12, fill=PANEL,
                        outline=stroke, width=2)
    baseline_center(d, gx + 60, 494, label, sans(17), WHITE)

# footer
d.line([64, 596, 1216, 596], fill=STROKE_TEAL, width=2)
baseline(d, 64, 622, "github.com/shuxiaoer/nq.fleet · MIT · opencode plugin",
         sans(18), TEAL)
w = d.textbbox((0, 0), "一个人，活成一个团队", sans(17))[2]
d.text((1216 - w, 622 - sans(17).getmetrics()[0]), "一个人，活成一个团队",
       font=sans(17), fill=MUTED)

out = "/Volumes/codebase/nq.fleet/assets/nq.fleet-social-preview.png"
img.save(out, optimize=True)
print("saved", out, img.size)
