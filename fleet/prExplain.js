// PR explanation layer — apply the four explanation skills to each merge-needed
// PR so the Feishu / GitHub digest is readable, not a bare "可合并 — 已等 0h".
//
// L1 (ste100): a one-sentence plain-language core of the PR.
// L2 (diagram): a Mermaid structure of what the PR changes (when it has structure).
// The Feishu push becomes an interactive card (summary + diagram + link).
// The GitHub comment is the same explanation as markdown.
//
// Deterministic, zero LLM: the summary is extracted from the PR title + body
// (Why/What changed), the diagram from the file list. No fabrication — every
// line comes from the PR's own metadata. The skills ship as SKILL.md (no JS
// helper), so the L1/L2 logic is inlined here.

import { spawnSync } from "node:child_process";

// Pull the PR body + files + commits via gh (best effort; empty on failure).
// One call, three fields: body (Why), files (改动分布), commits (merge advice).
// cwd lets gh infer the repo from the git remote (multi-repo safe); repo forces a slug.
export function fetchPRDetail(number, { cwd, repo } = {}) {
  const args = ["pr", "view", String(number), "--json", "body,files,commits"];
  if (repo) args.push("--repo", repo);
  const proc = spawnSync("gh", args, {
    encoding: "utf8", timeout: 20000,
    ...(cwd ? { cwd } : {}),
  });
  let data = {};
  try { data = JSON.parse(proc.stdout ?? "{}"); } catch { /* empty */ }
  const bodyText = String(data.body ?? "");
  const fileList = Array.isArray(data.files) ? data.files.map((f) => f.path) : [];
  const commits = Array.isArray(data.commits)
    ? data.commits.map((c) => ({ oid: String(c.oid ?? ""), headline: String(c.messageHeadline ?? "") }))
    : [];
  return { body: bodyText, files: fileList, commits };
}

// Extract the "Why" section from a PR body (## Why …). Returns the first sentence.
export function extractWhy(body) {
  const m = /##\s*Why[^\n]*\n([\s\S]*?)(?=\n##\s|\n---|$)/.exec(body ?? "");
  return (m?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
}

// L1: a one-sentence ste100-style core. Plain, active, one idea. Built from the
// PR title + the Why lead — never invented, only rephrased from the PR's own words.
export function l1Summary(pr, detail) {
  const title = String(pr.title ?? "")
    .replace(/^feat\([^)]*\):\s*/i, "").replace(/^fix\([^)]*\):\s*/i, "").trim();
  const why = extractWhy(detail?.body);
  // ste100: one idea, short. Take the Why lead's first clause, else the title.
  const lead = (why || title).split(/[。；,.，\n]/)[0].trim();
  const core = title.length > 44 ? title.slice(0, 42).trim() + "…" : title;
  return `#${pr.number} ${core}${lead && lead !== core ? "。" + lead.slice(0, 60) : ""}。`.slice(0, 180);
}

// Short one-line core for the Feishu card (scannable): the cleaned title, ≤60 chars.
export function l1Short(pr) {
  const title = String(pr.title ?? "")
    .replace(/^feat\([^)]*\):\s*/i, "").replace(/^fix\([^)]*\):\s*/i, "").trim();
  return `#${pr.number} ${title.length > 60 ? title.slice(0, 58).trim() + "…" : title}`;
}

// The Why lead (first sentence of the PR's Why section) — the actual one-line
// summary, distinct from the title. Empty when there is no Why or it just repeats
// the title (so the card does not duplicate the title in two places).
export function l1Lead(pr, detail) {
  const title = String(pr.title ?? "")
    .replace(/^feat\([^)]*\):\s*/i, "").replace(/^fix\([^)]*\):\s*/i, "").trim();
  const why = extractWhy(detail?.body);
  const lead = (why || "").split(/[。；,.，\n]/)[0].trim();
  return lead && lead !== title ? (lead.length > 60 ? lead.slice(0, 59) + "…" : lead) : "";
}

// L2: a Mermaid structure of the change, from the file list. Groups files by
// top-level dir, shows the PR as a hub touching those modules. Deterministic.
export function l2Diagram(pr, detail) {
  const files = detail?.files ?? [];
  if (files.length < 2) return null; // a single file has no structure to draw
  const groups = new Map();
  for (const f of files) {
    const top = f.split("/")[0];
    groups.set(top, (groups.get(top) ?? 0) + 1);
  }
  const nodes = [...groups.entries()].map(([k, v], i) => `  m${i}["${k} · ${v} 文件"]`);
  const edges = [...groups.keys()].map((_, i) => `  pr --> m${i}`);
  const block = `flowchart LR\n  pr["#${pr.number} ${String(pr.title ?? "").replace(/"/g, "'").slice(0, 40)}"]\n${nodes.join("\n")}\n${edges.join("\n")}`;
  return block;
}

// Mermaid validity (inlined from the diagram skill's rule: valid header, no
// unquoted bracket chars in labels). Returns { ok, errors }.
export function validateMermaid(block) {
  const errors = [];
  const lines = block.split("\n");
  if (!/^(flowchart|graph|sequenceDiagram|stateDiagram-v2|erDiagram|gantt|mindmap|timeline)\b/.test(lines[0] ?? "")) {
    errors.push("invalid header");
  }
  for (const line of lines.slice(1)) {
    // a label with unquoted (, ), [, ], {, } breaks rendering
    if (/\[[^\]"]*[\][(){}"][^\]"]*\]/.test(line) || /\{[^}"]*[(){}[\]][^}"]*\}/.test(line)) {
      errors.push(`unquoted bracket char: ${line.slice(0, 60)}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

// The readable digest line for Feishu (text) / GitHub (comment body).
export function explainPR(pr, detail) {
  const l1 = l1Summary(pr, detail);
  const l2 = l2Diagram(pr, detail);
  const groups = moduleGroups(detail?.files ?? []);
  const files = Array.isArray(detail?.files) ? [...detail.files].sort() : [];
  const commits = Array.isArray(detail?.commits) ? detail.commits : [];
  const advice = mergeAdvice(commits);
  return { number: pr.number, l1, l1Short: l1Short(pr), l1Lead: l1Lead(pr, detail), l2, groups, files, commits: commits.length, advice, url: pr.url ?? "", age: pr.age_hours ?? 0, title: pr.title ?? "" };
}

// Module groups from the file list: [{name, count}] sorted by count desc.
export function moduleGroups(files) {
  const m = new Map();
  for (const f of files) {
    const top = f.split("/")[0];
    m.set(top, (m.get(top) ?? 0) + 1);
  }
  return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

// Deterministic merge recommendation from the PR's commit list.
// - 1 commit: 直接合并 (nothing to preserve or fold)
// - >1 clean atomic commits: rebase (keep linear history, preserve atomic units)
// - >1 with fixup!/squash!/wip/temp markers: squash (fold messy commits into one)
export function mergeAdvice(commits = []) {
  const n = commits.length;
  const messy = commits.some((c) =>
    /^(fixup!|squash!)|\bwip\b|\btemp\b|临时|待整理|草稿|\bamend\b/i.test(String(c.headline ?? "")));
  if (n <= 1) return { strategy: "直接合并", reason: "单 commit，无需整理", count: n };
  if (messy) return { strategy: "squash 合并", reason: `${n} commit 含待整理提交，压缩成一条`, count: n };
  return { strategy: "rebase 合并", reason: `${n} 个原子 commit，保留线性历史`, count: n };
}

// L3: a single-file interactive HTML explainer for the PR. Brand palette, one
// interactive element (a module-distribution bar the reader hovers/clicks),
// the L1 core, the facts. No external deps; opens by double-click.
export function buildPRHtml(e) {
  const max = Math.max(1, ...e.groups.map((g) => g.count));
  const bars = e.groups.map((g) => {
    const w = Math.round((g.count / max) * 100);
    return `<div class="row" data-n="${g.name}" data-c="${g.count}"><span class="n">${g.name}</span><span class="bar" style="width:${w}%"></span><span class="c">${g.count}</span></div>`;
  }).join("");
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const advice = e.advice ?? mergeAdvice([]);
  return `<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><title>PR #${e.number} · 四层讲解</title>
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
<h1>PR #${e.number} · ${esc(e.title)}</h1>
<div class="meta">四层讲解（ste100 + diagram + html-explain）· 自动生成 · 人审后生效</div>
<div class="core"><b>L1 一句话核心：</b>${esc(e.l1)}</div>
<div class="meta">合并建议：${esc(advice.strategy)}（${esc(advice.reason)}）· ${e.commits ?? 0} commit</div>
<div class="meta">L2 改动结构（${e.groups.reduce((s,g)=>s+g.count,0)} 文件，悬停/点击看分布）：</div>
${bars}
<div class="hint">交互：悬停高亮，点击锁定颜色。数据来自 PR 文件列表（gh）。</div>
<p><a href="${e.url}">打开 PR #${e.number} →</a></p>
</body></html>`;
}

// Feishu interactive card, per feishu-card-design.md v1.1 (ONE visual language).
// lark_md cannot render mermaid, so the card shows a compact module distribution;
// the mermaid stays in the GitHub comment + HTML.
export function buildMergeCard(explanations) {
  const single = explanations.length === 1;
  const blocked = explanations.filter((e) => e.priority === "BLOCKED").length;
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  const headerTitle = single
    ? trunc(`【待合并】#${explanations[0].number} · ${explanations[0].title}`, 60)
    : trunc(`【待合并】${explanations.length} 篇待处理${blocked ? ` · ${blocked} 篇冲突` : ""}`, 60);
  const shown = explanations.slice(0, 6);
  const overflow = explanations.length > 6 ? explanations.length - 6 : 0;
  const sections = shown.map((e) => {
    const dist = e.files.length
      ? e.files.slice(0, 4).join(" · ") +
        (e.files.length > 4 ? ` · +${e.files.length - 4} 文件` : "")
      : "（无文件列表）";
    const lines = [];
    if (!single) lines.push(`**#${e.number} · ${trunc(e.title, 60)}**`);
    lines.push(`**【一句话】** ${e.l1Lead || "（见 PR 说明）"}`);
    lines.push(`**【改动分布】** ${dist}`);
    const advice = e.advice ?? mergeAdvice([]);
    lines.push(`**【合并建议】** ${advice.strategy}（${advice.reason}）`);
    const url = e.url || `https://github.com/shuxiaoer/nq.fleet/pull/${e.number}`;
    lines.push(`[打开 PR #${e.number} →](${url})`);
    return { tag: "div", text: { tag: "lark_md", content: lines.join("\n") } };
  });
  const elements = [];
  sections.forEach((s, i) => {
    if (i > 0) elements.push({ tag: "hr" });
    elements.push(s);
  });
  if (overflow) elements.push({ tag: "div", text: { tag: "lark_md", content: `**+${overflow} 篇**` } });
  elements.push({ tag: "hr" });
  elements.push({ tag: "note", elements: [{ tag: "plain_text", content: "来源：gh PR 元数据 · 合并后自动销账 · 未合并按退避提醒" }] });
  return {
    config: { update_multi: false, wide_screen_mode: true },
    header: { template: "blue", title: { tag: "plain_text", content: headerTitle } },
    elements,
  };
}

// GitHub PR comment: L1 summary + L2 diagram as markdown.
export function buildPRComment(explanation) {
  const advice = explanation.advice ?? mergeAdvice([]);
  const lines = [
    `## 四层讲解（自动生成）`,
    ``,
    `**L1 · 一句话核心（ste100）**：`,
    explanation.l1,
    ``,
    `**合并建议**：${advice.strategy}（${advice.reason}）`,
    ``,
  ];
  if (explanation.l2) {
    lines.push(`**L2 · 改动结构（diagram）**：`, ``, "```mermaid", explanation.l2, "```", ``);
  }
  lines.push(`---`, `*由 nq.fleet merge-watch 自动生成（ste100 + diagram 技能），人审后生效。*`);
  return lines.join("\n");
}

// Post a GitHub comment (human/reversible; best effort). Returns ok flag.
export function postPRComment(number, body, repo = ".") {
  const proc = spawnSync("gh", ["pr", "comment", String(number), "--repo", repo, "--body", body], {
    encoding: "utf8", timeout: 30000, input: body,
  });
  return { ok: proc.status === 0, reason: proc.error ? String(proc.error).slice(0, 120) : "" };
}
