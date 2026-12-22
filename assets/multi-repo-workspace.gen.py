#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Render the G11 body illustration: nq.fleetcli multi-repo workspace (routing + 3 guards)."""
from PIL import Image, ImageDraw, ImageFont

W, H = 1440, 860
BG = (255, 255, 255)
INK = (31, 41, 55)
MUTED = (107, 114, 128)
BOX = (243, 244, 246)
EDGE = (209, 213, 218)
ACCENT = (15, 118, 110)
ARROW = (156, 163, 175)

FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"
def f(size, idx=0):
    return ImageFont.truetype(FONT, size, index=idx)

f_title = f(46)
f_sub = f(24)
f_boxt = f(30)
f_boxd = f(21)
f_small = f(20)
f_tag = f(19)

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
d.text((70, 46), "nq.fleetcli \u00b7 \u4e00\u4e2a terminal \u7ba1\u591a\u4ed3", font=f_title, fill=INK)
d.text((70, 108), "\u8def\u7531\u8868\uff08workspace.yaml\uff09+ \u4e09\u5c42\u62a4\u680f\uff1a\u6309\u52a8\u4f5c\u5224\uff0c\u4e0d\u6309\u4ed3\u5e93\u5224", font=f_sub, fill=MUTED)
d.line([70, 150, W - 70, 150], fill=EDGE, width=2)

# ---- flow row (y 190..300)
fy0, fy1 = 190, 300
fx = [70, 560, 1050]
fw = 330
flow = [
    ("\u2460 \u62a5 id", "fde-showcase / ontonexus / nexent"),
    ("\u2461 \u89e3\u6790 + \u6ce8\u5165", "\u8def\u5f84 + venv PATH + PYTHONPATH"),
    ("\u2462 \u6267\u884c", "cwd = <root>/<local>"),
]
for i, (t, s) in enumerate(flow):
    x0 = fx[i]
    box(x0, fy0, x0 + fw, fy1)
    center(t, f_boxt, fy0 + 28, x0, x0 + fw)
    center(s, f_small, fy0 + 92, x0, x0 + fw, MUTED)
for i in range(2):
    arrow(fx[i] + fw + 6, (fy0 + fy1) // 2, fx[i + 1] - 6)

# ---- guards row (y 360..560)
gy0, gy1 = 360, 560
gx = [70, 520, 970]
gw = 400
guards = [
    ("\u5199\u5224\u5b9a", "\u53ea\u8bfb\u4ed3\u5199\u5165 \u2192 \u963b\u65ad", "exit 2\uff1b\u53ea\u8bfb\u4ed3 ls/git log \u653e\u884c"),
    ("\u4e0d\u53ef\u9006\u5224\u5b9a", "force-push / rm -rf / \u2026 \u2192 \u9700 --yes", "\u65e0 tty/CI \u672a\u6279\u51c6\u5c31\u62d2\u7edd (exit 3)"),
    ("\u63a8\u9001\u544a\u8b66", "\u516c\u53f8\u4ed3\u63a8\u516c\u5f00\u8fdc\u7aef \u2192 \u8b66\u544a", "\u53ea\u8b66\u544a\u4e0d\u963b\u65ad\uff1b\u63a8\u79c1\u6709\u5408\u6cd5"),
]
for i, (t, l1, l2) in enumerate(guards):
    x0 = gx[i]
    box(x0, gy0, x0 + gw, gy1)
    d.ellipse([x0 + gw // 2 - 7, gy0 + 22, x0 + gw // 2 + 7, gy0 + 36], fill=ACCENT)
    center(t, f_boxt, gy0 + 50, x0, x0 + gw, ACCENT)
    center(l1, f_boxd, gy0 + 110, x0, x0 + gw)
    center(l2, f_tag, gy0 + 150, x0, x0 + gw, MUTED)

# ---- truth strip (y 630..720)
sy0, sy1 = 630, 720
box(70, sy0, W - 70, sy1, fill=(236, 244, 242), outline=(153, 246, 228))
center("workspace.yaml \u552f\u4e00\u771f\u6e90\uff1aid \u2192 path \u00b7 mode \u00b7 classification \u00b7 role", f_boxt, sy0 + 26, 70, W - 70, ACCENT)
center("\u4ece\u5f53\u524d\u76ee\u5f55\u5411\u4e0a\u81ea\u52a8\u53d1\u73b0\uff1bcwd \u5728\u4e0d\u5728\u6839\u90fd\u80fd\u7528", f_small, sy0 + 66, 70, W - 70, MUTED)

d.text((70, 790), "nq.fleet \u00b7 \u591a\u4ed3\u5de5\u4f5c\u533a\u57fa\u7840\u65b9\u6848 (nq.fleetcli)", font=f_tag, fill=MUTED)

img.save("/Volumes/codebase/nq.fleet/assets/multi-repo-workspace.png")
print("saved", img.size)
