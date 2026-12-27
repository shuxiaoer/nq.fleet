#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Render the nq.fleet CMO campaign assets (card-scrapyard-museum, card-judge-memes,
card-onboarding-checklist) with Pillow at 1080x1350 / 1080x1080 RGB.

No SVG rasterizer is available in this environment, so each card is drawn directly
with Pillow, mirroring the matching assets/card-*.svg. Font: Hiragino Sans GB.ttc.
"""
from PIL import Image, ImageDraw, ImageFont

SANS = "/System/Library/Fonts/Hiragino Sans GB.ttc"
NAVY = (6, 8, 18)
PANEL = (17, 19, 28)
BOX = (13, 29, 38)
STROKE_TEAL = (29, 68, 91)
TEAL = (127, 209, 192)
PURPLE = (72, 66, 129)
STRIP = (45, 65, 103)
SLATE = (200, 202, 219)
MUTED = (132, 134, 145)
WHITE = (247, 250, 255)
RED = (224, 90, 90)


def sans(size, heavy=False):
    return ImageFont.truetype(SANS, size, index=2 if heavy else 0)


def new(w, h):
    img = Image.new("RGB", (w, h), NAVY)
    return img, ImageDraw.Draw(img)


def baseline(d, x, y, text, font, fill):
    asc = font.getmetrics()[0]
    d.text((x, y - asc), text, font=font, fill=fill)


def baseline_center(d, cx, y, text, font, fill):
    asc = font.getmetrics()[0]
    w = d.textbbox((0, 0), text, font=font)[2]
    d.text((cx - w / 2, y - asc), text, font=font, fill=fill)


def baseline_right(d, rx, y, text, font, fill):
    asc = font.getmetrics()[0]
    w = d.textbbox((0, 0), text, font=font)[2]
    d.text((rx - w, y - asc), text, font=font, fill=fill)


def spaced(d, x, y, text, font, fill, tracking):
    asc = font.getmetrics()[0]
    cx = x
    for ch in text:
        d.text((cx, y - asc), ch, font=font, fill=fill)
        cx += d.textbbox((0, 0), ch, font=font)[2] + tracking


def logo(d, bx=64, by=60):
    d.rounded_rectangle([bx, by, bx + 80, by + 80], radius=18, fill=PANEL,
                        outline=STROKE_TEAL, width=2)
    d.ellipse([bx + 24, by + 24, bx + 56, by + 56], fill=STROKE_TEAL,
              outline=WHITE, width=2)
    baseline_center(d, bx + 40, by + 47, "nq", sans(18, True), WHITE)
    for dx, dy in [(40, 16), (63, 28), (63, 52), (40, 64), (17, 52), (17, 28)]:
        cx, cy = bx + dx, by + dy
        d.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=TEAL)


# ---------------------------------------------------------------- card 1
def scrapyard():
    W, H = 1080, 1350
    img, d = new(W, H)
    logo(d)
    spaced(d, 160, 112, "nq.fleet · 翻车博物馆", sans(24), MUTED, 5)
    baseline(d, 64, 250, "第一号展品", sans(30), TEAL)
    baseline(d, 64, 330, "一个 AI 一夜烧光我", sans(60, True), WHITE)
    baseline(d, 64, 405, "47 美元", sans(60, True), TEAL)

    # framed exhibit
    d.rounded_rectangle([64, 470, 1016, 940], radius=18, fill=PANEL,
                        outline=STROKE_TEAL, width=3)
    d.ellipse([180, 470, 900, 530], fill=STROKE_TEAL)
    # receipt
    d.rounded_rectangle([200, 540, 880, 880], radius=14, fill=BOX,
                        outline=TEAL, width=2)
    baseline(d, 240, 590, "那一夜的账单", sans(22), MUTED)
    for i, line in enumerate(["模型调用 × 137", "工具调用 × 84",
                              "改了 14 个文件", "编译 · 过不了"]):
        baseline(d, 240, 640 + i * 40, line, sans(21), SLATE)
    d.line([240, 800, 840, 800], fill=STROKE_TEAL, width=2)
    baseline(d, 240, 848, "产出", sans(22), MUTED)
    baseline(d, 330, 850, "一文不值", sans(26, True), RED)

    # museum plaque
    d.rounded_rectangle([64, 970, 1016, 1150], radius=14, fill=PANEL,
                        outline=PURPLE, width=2)
    baseline(d, 92, 1015, "展品编号 No.47 · 展品名:预算烧光 · 根因:无预算闸", sans(20), MUTED)
    baseline(d, 92, 1055, "对应展品:nq.fleet 的 preflight，在调用模型之前就拦住。", sans(22), SLATE)
    baseline(d, 92, 1095, "征集你的翻车故事：入选送「Fleet 贡献者」徽章。", sans(20), TEAL)
    baseline(d, 92, 1130, "故事是真的。47 美元那一夜，写进了 nq.fleet 的预算引擎。", sans(18), MUTED)

    baseline(d, 64, 1220, "翻车不是故事，", sans(24), MUTED)
    baseline(d, 64, 1260, "是治理层的输入。", sans(24, True), WHITE)
    d.line([64, 1290, 1016, 1290], fill=STROKE_TEAL, width=2)
    baseline(d, 64, 1330, "github.com/shuxiaoer/nq.fleet · MIT", sans(18), TEAL)
    img.save("/Volumes/codebase/nq.fleet/assets/card-scrapyard-museum.png")
    print("saved card-scrapyard-museum", img.size)


# ---------------------------------------------------------------- card 2
def memes():
    W, H = 1080, 1080
    img, d = new(W, H)
    logo(d)
    spaced(d, 160, 112, "nq.fleet · 判官说", sans(24), MUTED, 5)
    baseline(d, 64, 220, "判官说 · 三连", sans(52, True), WHITE)
    baseline(d, 64, 270, "AI 说做完了，判官说：证据呢。", sans(22), MUTED)

    panels = [
        (64, "No.1 证据", "我测过了", "证据呢？", "空证据 = FAIL", "EVIDENCE_EMPTY", "作者 ≠ 判官", STROKE_TEAL),
        (392, "No.2 越权", "我想 merge 到 main", "HUMAN_ONLY", "九个动作只能人按", "MERGE_FORBIDDEN", "约束面只读", PURPLE),
        (720, "No.3 烧钱", "预算还剩多少？", "先看回执", "SHA 绑定 · 离线可验", "BUDGET_EXCEEDED", "调用前就拦住", STRIP),
    ]
    for px, label, ai, judge, sub, code, foot, stroke in panels:
        d.rounded_rectangle([px, 320, px + 296, 880], radius=18, fill=PANEL,
                            outline=stroke, width=2)
        baseline_center(d, px + 148, 370, label, sans(20), MUTED)
        # AI bubble
        d.rounded_rectangle([px + 24, 410, px + 272, 530], radius=16, fill=BOX,
                            outline=STRIP, width=2)
        baseline(d, px + 40, 450, "AI", sans(18), MUTED)
        baseline(d, px + 40, 495, ai, sans(24, True), WHITE)
        # judge bubble
        d.rounded_rectangle([px + 24, 560, px + 272, 710], radius=16, fill=BOX,
                            outline=TEAL, width=2)
        baseline(d, px + 40, 600, "判官", sans(18), TEAL)
        baseline(d, px + 40, 645, judge, sans(24, True), TEAL)
        baseline(d, px + 40, 685, sub, sans(16), MUTED)
        baseline_center(d, px + 148, 760, code, sans(18), RED)
        baseline_center(d, px + 148, 850, foot, sans(16), MUTED)

    baseline(d, 64, 960, "判官不写代码，不改文件，不合并。", sans(22), MUTED)
    baseline(d, 64, 1000, "它只负责让「完成」可被机器否定。", sans(22, True), WHITE)
    d.line([64, 1030, 1016, 1030], fill=STROKE_TEAL, width=2)
    baseline(d, 64, 1064, "github.com/shuxiaoer/nq.fleet · MIT", sans(18), TEAL)
    img.save("/Volumes/codebase/nq.fleet/assets/card-judge-memes.png")
    print("saved card-judge-memes", img.size)


# ---------------------------------------------------------------- card 3
def checklist():
    W, H = 1080, 1350
    img, d = new(W, H)
    logo(d)
    spaced(d, 160, 112, "nq.fleet · 入职体检", sans(24), MUTED, 5)
    baseline(d, 64, 250, "给你的 AI 编队", sans(30), TEAL)
    baseline(d, 64, 330, "做一次入职体检", sans(56, True), WHITE)
    baseline(d, 64, 390, "五条都打勾，才敢让它跑一整夜。", sans(22), MUTED)

    d.rounded_rectangle([64, 450, 1016, 1070], radius=18, fill=PANEL,
                        outline=STROKE_TEAL, width=2)

    items = [
        ("每个角色有固定职责吗？", "写代码找鲁班，架构找寕缺，审查找啄木鸟"),
        ("有日预算上限吗？", "舰队一天 10 美元，每个角色 0.30 到 2.50 美元"),
        ("有权限边界吗（不能乱 merge）？", "五个权限位，九个人类专属动作"),
        ("有独立判官吗（作者 ≠ 判官）？", "考生不能批改自己的卷子"),
        ("有回执可离线验吗？", "绑定 commit SHA，代码往前推一版就过期"),
    ]
    y = 490
    for q, sub in items:
        d.rounded_rectangle([100, y, 140, y + 40], radius=8, fill=BOX,
                            outline=TEAL, width=2)
        d.line([110, y + 20, 118, y + 28, 130, y + 12], fill=TEAL, width=3, joint="curve")
        baseline(d, 160, y + 30, q, sans(26, True), WHITE)
        baseline(d, 160, y + 62, sub, sans(18), MUTED)
        y += 110

    baseline(d, 64, 1130, "拿这张表去测你的 AI 工作流。", sans(22), MUTED)
    baseline(d, 64, 1170, "五条都打勾，再谈「敢让它跑」。", sans(22, True), WHITE)
    d.line([64, 1210, 1016, 1210], fill=STROKE_TEAL, width=2)
    baseline(d, 64, 1260, "github.com/shuxiaoer/nq.fleet · MIT · opencode plugin nq.fleet", sans(20), TEAL)
    baseline_right(d, 1016, 1260, "一个人，活成一个团队", sans(18), MUTED)
    img.save("/Volumes/codebase/nq.fleet/assets/card-onboarding-checklist.png")
    print("saved card-onboarding-checklist", img.size)


if __name__ == "__main__":
    scrapyard()
    memes()
    checklist()
