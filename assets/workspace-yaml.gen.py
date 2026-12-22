#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Render the G15 body illustration: workspace.yaml schema (header + groups + record + 3 guards).

Style cloned from multi-repo-workspace.gen.py: same palette, same box()/arrow()/center()
helpers, same 1440x860 white canvas, same header + footer rhythm.
"""
from PIL import Image, ImageDraw, ImageFont

W, H = 1440, 860
BG = (255, 255, 255)
INK = (31, 41, 55)
MUTED = (107, 114, 128)
BOX = (243, 244, 246)
EDGE = (209, 213, 218)
ACCENT = (15, 118, 110)
ARROW = (156, 163, 175)

SANS = "/System/Library/Fonts/Hiragino Sans GB.ttc"
MONO = "/System/Library/Fonts/Menlo.ttc"


def f(size, idx=0):
    return ImageFont.truetype(SANS, size, index=idx)


def fm(size):
    return ImageFont.truetype(MONO, size, index=0)


f_title = f(46)
f_sub = f(24)
f_panel = f(30)
f_label = f(21)
f_desc = f(19)
f_small = f(18)
f_tag = f(20)
f_mono = fm(19)
f_mono_rec = fm(17)
f_mono_sm = fm(17)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)


def center(text, font, y, x0, x1, fill=INK):
    w = d.textbbox((0, 0), text, font=font)[2]
    d.text(((x0 + x1 - w) / 2, y), text, font=font, fill=fill)


def box(x0, y0, x1, y1, fill=BOX, outline=EDGE, r=16):
    d.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=fill, outline=outline, width=2)


def arrow(xa, y, xb):
    d.line([xa, y, xb - 14, y], fill=ARROW, width=4)
    d.polygon([(xb, y), (xb - 16, y - 9), (xb - 16, y + 9)], fill=ARROW)


# ---- header
d.text((70, 46), "workspace.yaml \u00b7 \u4e00\u5f20\u8def\u7531\u8868", font=f_title, fill=INK)
d.text((70, 108), "\u8868\u5934 5 \u5b57\u6bb5 \u00b7 5 \u5206\u7ec4 \u00b7 \u6bcf\u6761\u4ed3 7 \u5b57\u6bb5 \u00b7 \u4e09\u5c42\u62a4\u680f", font=f_sub, fill=MUTED)
d.line([70, 150, W - 70, 150], fill=EDGE, width=2)

# ---- panel geometry
PY0, PY1 = 190, 620
PA = (70, 450)
PB = (490, 870)
PC = (910, 1370)

for (x0, x1) in (PA, PB, PC):
    box(x0, PY0, x1, PY1)

# ================= panel (a): header, 5 fields
box(PA[0] + 20, 206, PA[1] - 20, 244, fill=(236, 244, 242), outline=(153, 246, 228), r=10)
center("\u2460 \u8868\u5934 \u00b7 5 \u5b57\u6bb5", f_panel, 210, PA[0] + 20, PA[1] - 20, ACCENT)

header_rows = [
    ("version", "\u8868\u7ed3\u6784\u7248\u672c\uff0c\u73b0\u5728\u586b \"1\""),
    ("root", "\u6240\u6709 local \u7684\u7236\u76ee\u5f55\uff08\u7edd\u5bf9\u8def\u5f84\uff09"),
    ("workspace_file", "VS Code \u5de5\u4f5c\u533a\u6587\u4ef6"),
    ("interpreter", "\u89e3\u91ca\u5668\uff0c\u76f8\u5bf9 root"),
    ("pythonpath", "\u5217\u8868\uff0c\u6bcf\u9879\u8fdb PYTHONPATH"),
]
ry = 252
for label, meaning in header_rows:
    box(PA[0] + 20, ry, PA[1] - 20, ry + 56, fill=BG, outline=EDGE, r=10)
    d.text((PA[0] + 34, ry + 8), label, font=f_mono, fill=INK)
    d.text((PA[0] + 34, ry + 32), meaning, font=f_desc, fill=MUTED)
    ry += 66

# ================= panel (b): groups, 5 chips
box(PB[0] + 20, 206, PB[1] - 20, 244, fill=(236, 244, 242), outline=(153, 246, 228), r=10)
center("\u2461 \u5206\u7ec4 \u00b7 5", f_panel, 210, PB[0] + 20, PB[1] - 20, ACCENT)

groups = [
    ("repos", "\u53ef\u7f16\u8f91\u6e90\u4ed3\uff0c\u4e3b\u529b"),
    ("product_repos", "\u5df2\u53d1\u5e03\u7684\u72ec\u7acb\u4ea7\u54c1\u4ed3"),
    ("reference_repos", "\u7b2c\u4e09\u65b9\u53ea\u8bfb\u5f15\u7528"),
    ("local_access_points", "\u4e0d\u662f git \u4ed3\u7684\u63a5\u5165\u70b9"),
    ("planned", "\u8ba1\u5212\u4ed3\uff0c\u53ea\u505a\u89c4\u5212"),
]
gy = 252
for label, note in groups:
    box(PB[0] + 20, gy, PB[1] - 20, gy + 52, fill=BG, outline=EDGE, r=10)
    d.text((PB[0] + 34, gy + 6), label, font=f_mono, fill=INK)
    d.text((PB[0] + 34, gy + 30), note, font=f_small, fill=MUTED)
    gy += 60

center("\u524d\u56db\u4e2a\u5c55\u5e73\u4e3a id \u2192 \u8bb0\u5f55\uff1bplanned \u4e0d\u53c2\u4e0e\u8def\u7531",
       f_desc, 566, PB[0] + 20, PB[1] - 20, MUTED)

# ================= panel (c): repo record, 7 fields + mode legend
box(PC[0] + 20, 206, PC[1] - 20, 244, fill=(236, 244, 242), outline=(153, 246, 228), r=10)
center("\u2462 \u4ed3\u8bb0\u5f55 \u00b7 7 \u5b57\u6bb5", f_panel, 210, PC[0] + 20, PC[1] - 20, ACCENT)

box(PC[0] + 20, 252, PC[1] - 20, 466, fill=BG, outline=EDGE, r=10)
record = [
    ("id", "ningque"),
    ("local", "ningque"),
    ("github", "shuxiaoer/ningque"),
    ("role", "personal"),
    ("classification", "personal"),
    ("mode", "source"),
    ("note", "finance / education"),
]
ry = 264
for k, v in record:
    d.text((PC[0] + 34, ry), k, font=f_mono_rec, fill=ACCENT)
    d.text((PC[0] + 34 + 165, ry), ": " + v, font=f_mono_rec, fill=INK)
    ry += 28

d.text((PC[0] + 34, 486), "mode \u56fe\u4f8b", font=f_label, fill=ACCENT)
legend = [
    ("source", "\u53ef\u5199\uff1a\u53ef\u7f16\u8f91\u6e90\u526f\u672c"),
    ("snapshot-readonly", "\u53ea\u8bfb\uff1a\u8981\u6539\u56de\u4e0a\u6e38\u6e90\u4ed3"),
    ("reference-readonly", "\u53ea\u8bfb\uff1a\u7b2c\u4e09\u65b9\u5f15\u7528"),
]
ly = 512
for k, v in legend:
    box(PC[0] + 20, ly, PC[1] - 20, ly + 30, fill=BG, outline=EDGE, r=8)
    d.text((PC[0] + 34, ly + 5), k, font=f_mono_sm, fill=INK)
    d.text((PC[0] + 34 + 210, ly + 6), v, font=f_small, fill=MUTED)
    ly += 34

# ---- bottom strip: three guards
sy0, sy1 = 660, 760
box(70, sy0, W - 70, sy1, fill=(236, 244, 242), outline=(153, 246, 228))
d.text((90, 674), "\u4e09\u5c42\u62a4\u680f", font=f_panel, fill=ACCENT)

guards = [
    ("\u5199\u5224\u5b9a \u00b7 mode", "\u53ea\u8bfb\u4ed3\u5199\u5165 \u2192 \u62e6\u622a (exit 2)"),
    ("\u4e0d\u53ef\u9006\u5224\u5b9a \u00b7 exit 3", "force-push / rm -rf \u2192 \u9700 --yes"),
    ("\u63a8\u9001\u544a\u8b66 \u00b7 classification", "\u63a8\u516c\u5f00\u8fdc\u7aef \u2192 \u53ea\u544a\u8b66\u4e0d\u963b\u65ad"),
]
cxs = [280, 720, 1160]
for (label, desc), cx in zip(guards, cxs):
    d.ellipse([cx - 6, 700, cx + 6, 712], fill=ACCENT)
    center(label, f_label, 716, cx - 190, cx + 190, INK)
    center(desc, f_desc, 744, cx - 200, cx + 200, MUTED)

arrow(410, 730, 560)
arrow(850, 730, 1000)

# ---- footer
d.text((70, 790), "nq.fleet \u00b7 workspace.yaml \u8def\u7531\u8868\u7ed3\u6784", font=f_tag, fill=MUTED)

img.save("/Volumes/codebase/nq.fleet/assets/workspace-yaml.png")
print("saved", img.size)
