#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""pr_explain.py — PR explanation layer (Python port of fleet/prExplain.js).

把四项解释技能应用到每个待合并 PR，让飞书/GitHub 摘要可读，而不是一句干巴巴的
"可合并 — 已等 0h"。

  L1（ste100）：一句话通俗核心。
  L2（diagram）：PR 改动结构的 Mermaid 图（有结构时）。
  飞书推送 = 交互卡片（摘要 + 改动分布 + 链接）；GitHub 评论 = 同内容的 markdown。

确定性、零 LLM：摘要从 PR 标题 + body（Why/What changed）提取，图从文件列表生成。
不编造——每一行都来自 PR 自身的元数据。字符串输出与 prExplain.js 逐字一致。
"""

import json
import re
import subprocess


# ---------------------------------------------------------------- gh 抓取
def fetch_pr_detail(number, cwd=None, repo=None):
    """gh pr view 拉 body + files + commits（尽力而为；失败返回空）。"""
    args = ["gh", "pr", "view", str(number), "--json", "body,files,commits"]
    if repo:
        args += ["--repo", repo]
    kwargs = {"capture_output": True, "text": True, "timeout": 20}
    if cwd:
        kwargs["cwd"] = cwd
    try:
        proc = subprocess.run(args, **kwargs)
    except Exception:
        return {"body": "", "files": [], "commits": []}
    try:
        data = json.loads(proc.stdout or "{}")
    except Exception:
        data = {}
    body = str(data.get("body") or "")
    files = [f.get("path") for f in (data.get("files") or []) if isinstance(f, dict)]
    commits = [
        {"oid": str(c.get("oid") or ""), "headline": str(c.get("messageHeadline") or "")}
        for c in (data.get("commits") or []) if isinstance(c, dict)
    ]
    return {"body": body, "files": files, "commits": commits}


# ---------------------------------------------------------------- L1
_WHY_RE = re.compile(r"##\s*Why[^\n]*\n([\s\S]*?)(?=\n##\s|\n---|\Z)")
_SPLIT_RE = re.compile(r"[。；,.，\n]")


def extract_why(body):
    """从 PR body 提取 ## Why 段的首句。"""
    m = _WHY_RE.search(str(body) if body is not None else "")
    if not m:
        return ""
    return re.sub(r"\s+", " ", m.group(1)).strip()[:400]


def _clean_title(pr):
    title = str(pr.get("title") or "")
    title = re.sub(r"^feat\([^)]*\):\s*", "", title, flags=re.I)
    title = re.sub(r"^fix\([^)]*\):\s*", "", title, flags=re.I).strip()
    return title


def l1_summary(pr, detail):
    """一句话 ste100 核心：从标题 + Why lead 改写，从不编造。"""
    title = _clean_title(pr)
    why = extract_why((detail or {}).get("body"))
    lead = _SPLIT_RE.split((why or title) or "")[0].strip()
    core = (title[:42].strip() + "…") if len(title) > 44 else title
    s = "#%s %s" % (pr.get("number"), core)
    if lead and lead != core:
        s += "。" + lead[:60]
    s += "。"
    return s[:180]


def l1_short(pr):
    """飞书卡片用的一行核心（可扫读）：清洗后的标题，≤60 字符。"""
    title = _clean_title(pr)
    return "#%s %s" % (pr.get("number"), (title[:58].strip() + "…") if len(title) > 60 else title)


def l1_lead(pr, detail):
    """Why 段首句（真正的一行摘要），与标题重复时返回空。"""
    title = _clean_title(pr)
    why = extract_why((detail or {}).get("body"))
    lead = _SPLIT_RE.split(why or "")[0].strip()
    if lead and lead != title:
        return (lead[:59] + "…") if len(lead) > 60 else lead
    return ""


# ---------------------------------------------------------------- L2
def l2_diagram(pr, detail):
    """从文件列表生成 Mermaid 结构图（<2 文件返回 None）。"""
    files = (detail or {}).get("files") or []
    if len(files) < 2:
        return None
    groups = {}
    for f in files:
        top = f.split("/")[0]
        groups[top] = groups.get(top, 0) + 1
    nodes = ['  m%d["%s · %d 文件"]' % (i, k, v) for i, (k, v) in enumerate(groups.items())]
    edges = ['  pr --> m%d' % i for i, _ in enumerate(groups.keys())]
    title = str(pr.get("title") or "").replace('"', "'")[:40]
    return "flowchart LR\n  pr[\"#%s %s\"]\n%s\n%s" % (
        pr.get("number"), title, "\n".join(nodes), "\n".join(edges))


_MERMAID_HEADER = re.compile(
    r"(flowchart|graph|sequenceDiagram|stateDiagram-v2|erDiagram|gantt|mindmap|timeline)\b")


def validate_mermaid(block):
    """Mermaid 合法性（diagram 技能规则内联）：合法 header，label 无未加引号的括号字符。"""
    errors = []
    lines = block.split("\n")
    if not _MERMAID_HEADER.match(lines[0] if lines else ""):
        errors.append("invalid header")
    for line in lines[1:]:
        if re.search(r'\[[^\]"]*[\][(){}"][^\]"]*\]', line) or \
           re.search(r'\{[^}"]*[(){}[\]][^}"]*\}', line):
            errors.append("unquoted bracket char: " + line[:60])
    return {"ok": len(errors) == 0, "errors": errors}


# ---------------------------------------------------------------- 模块分组
def module_groups(files):
    """按顶层目录分组：[{name, count}] 按 count 降序。"""
    m = {}
    for f in files:
        top = f.split("/")[0]
        m[top] = m.get(top, 0) + 1
    items = list(m.items())
    items.sort(key=lambda kv: -kv[1])
    return [{"name": k, "count": v} for k, v in items]


# ---------------------------------------------------------------- 合并建议
_MERGEADVICE_RE = re.compile(
    r"(^fixup!|^squash!|\bwip\b|\btemp\b|临时|待整理|草稿|\bamend\b)", re.I)


def merge_advice(commits=None):
    """确定性合并建议（来自 PR 的 commit 列表）。"""
    if commits is None:
        commits = []
    n = len(commits)
    messy = any(_MERGEADVICE_RE.search(str(c.get("headline") or "")) for c in commits)
    if n <= 1:
        return {"strategy": "直接合并", "reason": "单 commit，无需整理", "count": n}
    if messy:
        return {"strategy": "squash 合并", "reason": "%d commit 含待整理提交，压缩成一条" % n, "count": n}
    return {"strategy": "rebase 合并", "reason": "%d 个原子 commit，保留线性历史" % n, "count": n}


# ---------------------------------------------------------------- 解释摘要
def explain_pr(pr, detail):
    """飞书（文本）/ GitHub（评论 body）可读摘要行。"""
    detail = detail or {}
    files = detail.get("files") or []
    commits = detail.get("commits") or []
    return {
        "number": pr.get("number"),
        "l1": l1_summary(pr, detail),
        "l1_short": l1_short(pr),
        "l1_lead": l1_lead(pr, detail),
        "l2": l2_diagram(pr, detail),
        "groups": module_groups(files),
        "files": sorted(files),
        "commits": len(commits),
        "advice": merge_advice(commits),
        "url": pr.get("url") or "",
        "age": pr.get("age_hours") or 0,
        "title": pr.get("title") or "",
    }


# ---------------------------------------------------------------- L3 HTML
def _esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace('"', "&quot;")


_HTML_HEAD = '''<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><title>PR #%(num)s · 四层讲解</title>
<style>
:root{--primary:#1d445b;--accent:#484281;--neutral:#3a3f4a;--bg:#f7faff;--surface:#eef2f7;--teal:#7fd1c0;--space:16px}
body{font-family:-apple-system,system-ui,sans-serif;color:var(--neutral);background:var(--bg);margin:0;padding:var(--space)}
h1{color:var(--primary);font-size:22px;margin:0 0 4px}
.meta{color:#848691;font-size:14px;margin-bottom:20px}
.core{background:var(--surface);padding:14px;border-radius:10px;margin-bottom:20px;line-height:1.7}
.row{display:flex;align-items:center;gap:10px;margin:7px 0;font-size:14px}
.n{width:150px;color:#848691;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar{height:14px;background:var(--teal);border-radius:4px;transition:width .3s}
.c{color:#848691}
.row:hover .bar{background:var(--accent)}
.row:active .bar{background:var(--primary)}
.hint{color:#848691;font-size:12px;margin-top:10px}
a{color:var(--accent)}
</style></head><body>
<h1>PR #%(num)s · %(title)s</h1>
<div class="meta">四层讲解（ste100 + diagram + html-explain）· 自动生成 · 人审后生效</div>
<div class="core"><b>L1 一句话核心：</b>%(l1)s</div>
<div class="meta">合并建议：%(strategy)s（%(reason)s）· %(commits)s commit</div>
<div class="meta">L2 改动结构（%(total)s 文件，悬停/点击看分布）：</div>
%(bars)s
<div class="hint">交互：悬停高亮，点击锁定颜色。数据来自 PR 文件列表（gh）。</div>
<p><a href="%(url)s">打开 PR #%(num)s →</a></p>
</body></html>'''


def build_pr_html(e):
    """单文件交互式 HTML 解释器（品牌色板 + 模块分布条 + L1 核心 + 事实）。"""
    groups = e.get("groups") or []
    maxc = max([1] + [g.get("count", 0) for g in groups])
    bars = "".join(
        '<div class="row" data-n="%s" data-c="%s"><span class="n">%s</span>'
        '<span class="bar" style="width:%s%%"></span><span class="c">%s</span></div>'
        % (g.get("name"), g.get("count"), g.get("name"),
           round(g.get("count", 0) / maxc * 100), g.get("count"))
        for g in groups
    )
    advice = e.get("advice") or merge_advice([])
    commits = e.get("commits") if e.get("commits") is not None else 0
    total = sum(g.get("count", 0) for g in groups)
    return _HTML_HEAD % {
        "num": e.get("number"),
        "title": _esc(e.get("title") or ""),
        "l1": _esc(e.get("l1") or ""),
        "strategy": _esc(advice["strategy"]),
        "reason": _esc(advice["reason"]),
        "commits": commits,
        "total": total,
        "bars": bars,
        "url": e.get("url") or "",
    }


# ---------------------------------------------------------------- 飞书卡片
def _trunc(s, n):
    s = str(s)
    return (s[:n - 1] + "…") if len(s) > n else s


def build_merge_card(explanations):
    """飞书自定义机器人交互卡片（feishu-card-design.md v1.1，一种视觉语言）。"""
    single = len(explanations) == 1
    blocked = sum(1 for e in explanations if e.get("priority") == "BLOCKED")
    if single:
        header_title = _trunc("【待合并】#%s · %s" % (explanations[0].get("number"), explanations[0].get("title") or ""), 60)
    else:
        header_title = _trunc("【待合并】%s 篇待处理%s" % (
            len(explanations), (" · %s 篇冲突" % blocked) if blocked else ""), 60)
    shown = explanations[:6]
    overflow = len(explanations) - 6 if len(explanations) > 6 else 0
    sections = []
    for e in shown:
        files = e.get("files") or []
        if files:
            dist = " · ".join(files[:4]) + ((" · +%d 文件" % (len(files) - 4)) if len(files) > 4 else "")
        else:
            dist = "（无文件列表）"
        lines = []
        if not single:
            lines.append("**#%s · %s**" % (e.get("number"), _trunc(e.get("title") or "", 60)))
        lines.append("**【一句话】** %s" % (e.get("l1_lead") or "（见 PR 说明）"))
        lines.append("**【改动分布】** %s" % dist)
        advice = e.get("advice") or merge_advice([])
        lines.append("**【合并建议】** %s（%s）" % (advice["strategy"], advice["reason"]))
        url = e.get("url") or "https://github.com/shuxiaoer/nq.fleet/pull/%s" % e.get("number")
        lines.append("[打开 PR #%s →](%s)" % (e.get("number"), url))
        sections.append({"tag": "div", "text": {"tag": "lark_md", "content": "\n".join(lines)}})
    elements = []
    for i, s in enumerate(sections):
        if i > 0:
            elements.append({"tag": "hr"})
        elements.append(s)
    if overflow:
        elements.append({"tag": "div", "text": {"tag": "lark_md", "content": "**+%s 篇**" % overflow}})
    elements.append({"tag": "hr"})
    elements.append({"tag": "note", "elements": [
        {"tag": "plain_text", "content": "来源：gh PR 元数据 · 合并后自动销账 · 未合并按退避提醒"}]})
    return {
        "config": {"update_multi": False, "wide_screen_mode": True},
        "header": {"template": "blue", "title": {"tag": "plain_text", "content": header_title}},
        "elements": elements,
    }


# ---------------------------------------------------------------- GitHub 评论
def build_pr_comment(explanation):
    """GitHub PR 评论：L1 摘要 + L2 图（markdown）。"""
    advice = explanation.get("advice") or merge_advice([])
    lines = [
        "## 四层讲解（自动生成）",
        "",
        "**L1 · 一句话核心（ste100）**：",
        explanation.get("l1") or "",
        "",
        "**合并建议**：%s（%s）" % (advice["strategy"], advice["reason"]),
        "",
    ]
    if explanation.get("l2"):
        lines += ["**L2 · 改动结构（diagram）**：", "", "```mermaid", explanation["l2"], "```", ""]
    lines += ["---", "*由 nq.fleet merge-watch 自动生成（ste100 + diagram 技能），人审后生效。*"]
    return "\n".join(lines)


def post_pr_comment(number, body, repo="."):
    """发 GitHub 评论（人可逆；尽力而为）。返回 ok 标志。"""
    try:
        proc = subprocess.run(
            ["gh", "pr", "comment", str(number), "--repo", repo, "--body", body],
            capture_output=True, text=True, timeout=30, input=body,
        )
        return {"ok": proc.returncode == 0, "reason": ""}
    except Exception as exc:
        return {"ok": False, "reason": str(exc)[:120]}


if __name__ == "__main__":
    print("pr_explain.py: import me (CLI drives explain_pr / build_merge_card / build_pr_comment).")
