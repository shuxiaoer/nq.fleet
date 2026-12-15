#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Render the nq.fleet CMO social cards (card-*.png) with Pillow.

No SVG rasterizer is available in this environment (qlmanage crops to square),
so each card is drawn directly with Pillow at 1080x1350 RGB. Every coordinate
mirrors the matching assets/card-*.svg. Font: Hiragino Sans GB.ttc (W3/W6).
"""
from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 1350
NAVY = (6, 8, 18)
PANEL = (17, 19, 28)
STROKE_TEAL = (29, 68, 91)
TEAL = (127, 209, 192)
PURPLE = (72, 66, 129)
STRIP = (45, 65, 103)
SLATE = (200, 202, 219)
MUTED = (132, 134, 145)
WHITE = (247, 250, 255)
RED = (224, 90, 90)

SANS = "/System/Library/Fonts/Hiragino Sans GB.ttc"


def sans(size, heavy=False):
    return ImageFont.truetype(SANS, size, index=2 if heavy else 0)


def new_card():
    img = Image.new("RGB", (W, H), NAVY)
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


def footer(d, left, right):
    d.line([64, 1240, 1016, 1240], fill=STROKE_TEAL, width=2)
    baseline(d, 64, 1296, left, sans(20), TEAL)
    baseline_right(d, 1016, 1296, right, sans(18), MUTED)


# ---------------------------------------------------------------- card 1
def card_vibe_coding():
    img, d = new_card()
    logo(d)
    spaced(d, 160, 112, "nq.fleet · VIBE CODING", sans(24), MUTED, 5)
    baseline(d, 64, 250, "一个人 + 一队 AI Agent", sans(30), TEAL)
    baseline(d, 64, 330, "= 一人公司", sans(72, True), WHITE)
    baseline(d, 64, 410, "vibe coding 让你像一支军队，", sans(26), SLATE)
    baseline(d, 64, 452, "nq.fleet 给这支军队", sans(26), SLATE)
    baseline(d, 64, 494, "编制 · 预算 · 纪律", sans(26, True), TEAL)

    # lone silhouette panel
    d.rounded_rectangle([64, 580, 504, 880], radius=20, fill=PANEL,
                        outline=STROKE_TEAL, width=2)
    baseline(d, 92, 630, "普通 vibe coding", sans(22), MUTED)
    d.ellipse([146, 686, 214, 754], fill=STRIP)
    d.rounded_rectangle([140, 754, 220, 844], radius=10, fill=STRIP)
    d.rounded_rectangle([250, 770, 370, 840], radius=8, fill=(13, 29, 38),
                        outline=STROKE_TEAL, width=2)
    baseline_center(d, 310, 812, "一个通才", sans(18), MUTED)
    baseline(d, 92, 860, "没有编制 · 没有预算闸 · 自己验自己", sans(20), SLATE)

    # fleet panel + 10 role chips
    d.rounded_rectangle([576, 580, 1016, 880], radius=20, fill=PANEL,
                        outline=TEAL, width=2)
    baseline(d, 604, 630, "nq.fleet 编队", sans(22), TEAL)
    chips = [
        (604, 656, "小馒头", STROKE_TEAL), (736, 656, "寕缺", STROKE_TEAL),
        (868, 656, "亭亭玉立", STROKE_TEAL),
        (604, 708, "啄木鸟", PURPLE), (736, 708, "鲁班", PURPLE),
        (868, 708, "墨客", PURPLE),
        (604, 760, "画师", STRIP), (736, 760, "算盘", STRIP),
        (868, 760, "猫头鹰", STRIP),
        (604, 812, "判官", TEAL),
    ]
    for cx, cy, name, stroke in chips:
        d.rounded_rectangle([cx, cy, cx + 120, cy + 40], radius=20,
                            fill=(13, 29, 38), outline=stroke, width=2)
        baseline_center(d, cx + 60, cy + 26, name, sans(19), WHITE)
    baseline(d, 604, 862, "10 个角色 · 各有编制 · 权限边界 · 日预算", sans(18), MUTED)

    # three gates strip
    gates = [
        (64, "权限位 · 越权进不来", STROKE_TEAL),
        (390, "预算预检 · 超了不烧", PURPLE),
        (716, "作者 ≠ 判官 · SHA 回执", STRIP),
    ]
    for gx, label, stroke in gates:
        d.rounded_rectangle([gx, 940, gx + 300, 1010], radius=14, fill=PANEL,
                            outline=stroke, width=2)
        baseline_center(d, gx + 150, 982, label, sans(20), WHITE)

    baseline(d, 64, 1120, "不是卖「AI 能帮你写代码」，", sans(24), MUTED)
    baseline(d, 64, 1160, "是卖「AI 编队敢被信任」。", sans(24, True), WHITE)
    footer(d, "github.com/shuxiaoer/nq.fleet · MIT · opencode plugin",
           "一个人，活成一个团队")
    img.save("/Volumes/codebase/nq.fleet/assets/card-vibe-coding-governance.png")
    print("saved card-vibe-coding-governance", img.size)


# ---------------------------------------------------------------- card 2
def card_ai_burn():
    img, d = new_card()
    logo(d)
    spaced(d, 160, 112, "nq.fleet · 事故复盘", sans(24), MUTED, 5)
    baseline(d, 64, 250, "故事是这样的。", sans(30), SLATE)
    baseline(d, 64, 330, "一个 AI 一夜烧光我", sans(64, True), WHITE)
    baseline(d, 64, 410, "47 美元", sans(64, True), TEAL)

    # receipt panel
    d.rounded_rectangle([64, 480, 544, 900], radius=16, fill=PANEL,
                        outline=STROKE_TEAL, width=2)
    baseline(d, 92, 530, "那一夜的账单", sans(22), MUTED)
    for i, line in enumerate(["模型调用 × 137", "工具调用 × 84",
                              "改了 14 个文件", "编译 · 过不了"]):
        baseline(d, 92, 580 + i * 40, line, sans(20), SLATE)
    d.line([92, 740, 516, 740], fill=STROKE_TEAL, width=2)
    baseline(d, 92, 790, "产出", sans(22), MUTED)
    baseline(d, 92, 830, "一文不值", sans(24, True), WHITE)
    # red burn line
    for x in range(92, 516, 16):
        d.line([x, 870, x + 8, 870], fill=RED, width=3)
    baseline(d, 92, 900, "预算烧光 · 产出为零", sans(18), RED)

    # three gates
    baseline(d, 600, 530, "后来我做了三道闸", sans(26, True), WHITE)
    gates = [
        (560, "闸一 · 越权", "权限位 · L0–L3 · 九个人类专属动作", STROKE_TEAL),
        (666, "闸二 · 烧钱", "预算预检 · 调用前就拦住", PURPLE),
        (772, "闸三 · 自审", "作者 ≠ 判官 · SHA 回执", STRIP),
    ]
    for gy, title, sub, stroke in gates:
        d.rounded_rectangle([600, gy, 1016, gy + 90], radius=12, fill=PANEL,
                            outline=stroke, width=2)
        baseline(d, 624, gy + 36, title, sans(22, True), WHITE)
        baseline(d, 624, gy + 68, sub, sans(20), SLATE)

    # honesty box
    d.rounded_rectangle([64, 960, 1016, 1080], radius=14, fill=PANEL,
                        outline=STROKE_TEAL, width=2)
    baseline(d, 92, 1000, "说句实话", sans(20), MUTED)
    baseline(d, 92, 1036, "引擎已实现、有测试；运行时只强制判官 edit: deny，其余边界在收窄中。",
             sans(21), SLATE)
    baseline(d, 92, 1064, "不吹「成熟稳定」，讲清楚边界，才敢被信任。", sans(21), SLATE)

    baseline(d, 64, 1160, "敢信 AI 的前提是治理，", sans(24), MUTED)
    baseline(d, 64, 1200, "不是自觉。", sans(24, True), WHITE)
    footer(d, "github.com/shuxiaoer/nq.fleet · MIT", "我是寕缺01")
    img.save("/Volumes/codebase/nq.fleet/assets/card-ai-burn-incident.png")
    print("saved card-ai-burn-incident", img.size)


# ---------------------------------------------------------------- card 3
def card_roster():
    img, d = new_card()
    logo(d)
    spaced(d, 160, 112, "nq.fleet · 编制表", sans(24), MUTED, 5)
    baseline(d, 64, 240, "10 个 AI 同事", sans(60, True), WHITE)
    baseline(d, 64, 310, "每个有编制 · 有预算 · 有边界", sans(30), TEAL)

    d.rounded_rectangle([64, 370, 1016, 1070], radius=18, fill=PANEL,
                        outline=STROKE_TEAL, width=2)
    # header
    for hx, label in [(92, "角色"), (300, "人设"), (620, "专责"),
                      (900, "自治"), (990, "$/天")]:
        baseline(d, hx, 420, label, sans(20), MUTED)
    d.line([92, 440, 988, 440], fill=STROKE_TEAL, width=2)

    rows = [
        ("小馒头", "全栈交付", "小功能 / 原型 / MVP", "L1", "0.80"),
        ("寕缺", "CTO", "架构 / 选型 / 解耦", "L2", "2.50"),
        ("亭亭玉立", "UI/UX", "视觉 / 交互 / 布局", "L1", "0.80"),
        ("啄木鸟", "仓库治理", "审查 / 技术债 / lint", "L2", "1.50"),
        ("鲁班", "工程", "编码 / 重构 / 模块拆分", "L2", "1.00"),
        ("墨客", "规格驱动", "PRD / OpenSpec / 文档", "L1", "0.80"),
        ("画师", "React", "组件 / 页面 / 前端", "L2", "0.80"),
        ("算盘", "需求闸", "积压 / 准入 / 优先级", "L1", "0.80"),
        ("猫头鹰", "工程洞察", "审查 / 审计 / 风险", "L0", "0.30"),
        ("判官", "独立裁决", "回执 / 账本 / 验证", "L0", "0.80"),
    ]
    y = 490
    for i, (role, persona, spec, lvl, cost) in enumerate(rows):
        baseline(d, 92, y, role, sans(21, True), TEAL)
        baseline(d, 300, y, persona, sans(21), SLATE)
        baseline(d, 620, y, spec, sans(19), SLATE)
        baseline(d, 900, y, lvl, sans(21), WHITE)
        baseline(d, 990, y, cost, sans(21), WHITE)
        if i < len(rows) - 1:
            d.line([92, y + 20, 988, y + 20], fill=STROKE_TEAL, width=1)
        y += 50

    baseline(d, 64, 1130, "自治上限 L0 观察 · L1 建议 · L2 批准执行 · L3 谁都没有",
             sans(20), MUTED)
    baseline(d, 64, 1164, "舰队日上限 $10 · 验证占比 ≥20% · 九个人类专属动作",
             sans(20), MUTED)
    footer(d, "github.com/shuxiaoer/nq.fleet · MIT", "一个人，活成一个团队")
    img.save("/Volumes/codebase/nq.fleet/assets/card-10-roles-roster.png")
    print("saved card-10-roles-roster", img.size)


if __name__ == "__main__":
    card_vibe_coding()
    card_ai_burn()
    card_roster()
