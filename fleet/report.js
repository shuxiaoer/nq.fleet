// Fleet daily report — the owner looks at three things only: the human queue,
// the spend/verification split, and the demand-side gate. No scorecard in the
// nq.fleet port (the capability scorecard is an ontonexus-only seam).
//
// Semantics ported from the ontonexus Python fleet_report, minus the scorecard.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { atomic_write } from "./journal.js";
import { fleetRoot } from "./paths.js";
import { BudgetLedger } from "./budget.js";
import { evaluate } from "./demand.js";

const HITL_REASONS = new Set([
  "JUDGE_IS_AUTHOR",
  "EVIDENCE_EMPTY",
  "JUDGE_UNAVAILABLE",
  "JUDGE_INVALID_OUTPUT",
  "STALE_RECEIPT",
  "BUDGET_EXCEEDED",
  "CONSTRAINT_PLANE_READONLY",
  "PUBLISH_REQUIRES_HUMAN",
  "UNSOURCED_NUMBER",
  "VERIFICATION_BUDGET_LOW",
  "DEGRADED_H3",
]);

const VERIFICATION_TARGET = 0.2;

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function collectHitl(root = ".") {
  const runsDir = join(root, ".fleet", "runs");
  const items = [];
  let entries = [];
  try {
    entries = readdirSync(runsDir, { withFileTypes: true });
  } catch {
    return items;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const verdictPath = join(runsDir, entry.name, "verdict.json");
    // Skip runs with no verdict yet: readFileSync throws ENOENT before safeJson can catch it.
    if (!existsSync(verdictPath)) continue;
    const data = safeJson(readFileSync(verdictPath, "utf8"));
    if (!data) continue;
    const reason = String(data.reason_code ?? "");
    const blockers = (data.findings ?? []).filter((f) => String(f?.severity ?? "") === "blocker");
    const degraded = Boolean(data.degraded_independence);
    const needsHuman =
      degraded ||
      HITL_REASONS.has(reason) ||
      (data.verdict === "FAIL" && blockers.length > 0);
    if (!needsHuman) continue;
    items.push({
      run: entry.name,
      verdict: data.verdict,
      reason_code: reason,
      degraded_independence: degraded,
      author: data.author_id,
      judge: data.judge_id,
      commit_sha: data.commit_sha,
      findings: blockers.slice(0, 3),
    });
  }
  return items;
}

export function collectSpend(root = ".", day = null) {
  const ledger = BudgetLedger.fromFleet(undefined, join(root, ".fleet", "budget"));
  const state = ledger.snapshot({ day });
  const fleetUsd = Number(state.fleet_usd ?? 0);
  const verificationUsd = Number(state.verification_usd ?? 0);
  const share = fleetUsd > 0 ? verificationUsd / fleetUsd : 0.0;
  const fleetTokens = Number(state.fleet_tokens ?? 0);
  const verificationTokens = Number(state.verification_tokens ?? 0);
  const tokenShare = fleetTokens > 0 ? verificationTokens / fleetTokens : 0.0;
  const agents = Object.entries(state.agents ?? {})
    .map(([key, value]) => [key, Number(value ?? 0)])
    .sort((a, b) => b[1] - a[1]);
  return {
    day: state.day,
    fleet_usd: Math.round(fleetUsd * 10000) / 10000,
    fleet_cap_usd: ledger.fleetDailyUsd,
    fleet_tokens: fleetTokens,
    fleet_cap_tokens: ledger.fleetDailyTokens,
    cost_model: ledger.costModel,
    cost_usd_per_token: ledger.costUsdPerToken,
    verification_usd: Math.round(verificationUsd * 10000) / 10000,
    verification_share: share,
    verification_tokens: verificationTokens,
    verification_token_share: tokenShare,
    verification_target: VERIFICATION_TARGET,
    top_agents: agents.slice(0, 5),
  };
}

function ageHours(iso, nowMs) {
  const ts = Date.parse(String(iso ?? "").replace("Z", "+00:00"));
  if (!Number.isFinite(ts)) return 0.0;
  return Math.max(0.0, (nowMs - ts) / 3600000);
}

export function collectDemand() {
  const proc = spawnSync(
    "gh",
    ["pr", "list", "--state", "open", "--limit", "100", "--json", "number,title,headRefName,createdAt"],
    { encoding: "utf8", timeout: 30000 },
  );
  if (proc.error || proc.status !== 0) {
    const reason = proc.error?.message || String(proc.stderr ?? "").trim() || "gh failed";
    return { status: "UNKNOWN", reason: reason.slice(0, 200), backlog: null };
  }
  let prs;
  try {
    prs = JSON.parse(proc.stdout ?? "[]");
  } catch (error) {
    return { status: "UNKNOWN", reason: String(error.message).slice(0, 200), backlog: null };
  }
  const now = Date.now();
  for (const pr of prs) {
    if (!pr || typeof pr !== "object") continue;
    pr.branch = String(pr.headRefName ?? pr.branch ?? "");
    pr.age_hours = ageHours(pr.createdAt, now);
  }
  const result = evaluate(prs);
  return {
    status: "OK",
    writer_allowed: result.writer_allowed,
    reason_code: result.reason_code,
    backlog: result.backlog,
    stale: result.stale.length,
  };
}

// ── merge-watch (ported from ontonexus Python fleet_report) ───────────────
//
// 把"待你合并"从一次性推送升级为可追踪队列：扫全部开放 PR（不只 auto/*），
// 冲突=BLOCKED（需 rebase，最高优先），可合并=READY；跳过 draft 与 dependabot/*。
// mergeable=UNKNOWN（GitHub 异步计算）先有界重试，仍 UNKNOWN 则回落到 sticky
// （上一轮已知值，避免主干快速移动时的瞬时 UNKNOWN 造成"全部已处理"误判）。

const MERGE_SKIP_BRANCH_PREFIXES = ["dependabot/"];
const MERGE_BACKOFF_FRESH = 900; // <1h 等待：每 15 分钟提醒一次
const MERGE_BACKOFF_STALE = 3600; // ≥1h 等待：每小时提醒一次

function ghPrMergeable(number, tries = 3) {
  // 单 PR mergeable（带界重试，缓解 GitHub 异步计算返回 UNKNOWN）。
  for (let i = 0; i < tries; i++) {
    const proc = spawnSync("gh", ["pr", "view", String(number), "--json", "mergeable"], {
      encoding: "utf8",
      timeout: 15000,
    });
    if (proc.error || proc.status !== 0) return "UNKNOWN";
    try {
      const value = String(JSON.parse(proc.stdout ?? "{}").mergeable ?? "").toUpperCase();
      if (value === "MERGEABLE" || value === "CONFLICTING") return value;
    } catch {
      return "UNKNOWN";
    }
    // 还没算完，等一下再试（只在 UNKNOWN 时短暂重试）。
    spawnSync("sleep", ["2"], { encoding: "utf8" });
  }
  return "UNKNOWN";
}

export function collectMergeNeeded({ repo = ".", repos = null, sticky = {} } = {}) {
  const targets = Array.isArray(repos) && repos.length ? repos : [repo];
  const now = Date.now();
  const needed = [];
  for (const target of targets) {
    const proc = spawnSync(
      "gh",
      [
        "pr", "list", "--state", "open", "--limit", "100",
        "--json", "number,title,headRefName,baseRefName,mergeable,createdAt,updatedAt,isDraft,url",
      ],
      { cwd: target, encoding: "utf8", timeout: 30000 },
    );
    // ok=false 表示 gh 不可用/失败（调用方据此**不剪除台账**，避免 gh 抖动丢跟踪）。
    if (proc.error || proc.status !== 0) continue;
    let raw;
    try {
      raw = JSON.parse(proc.stdout ?? "[]");
    } catch {
      continue;
    }
    for (const pr of Array.isArray(raw) ? raw : []) {
      if (!pr || typeof pr !== "object") continue;
      const branch = String(pr.headRefName ?? "");
      if (MERGE_SKIP_BRANCH_PREFIXES.some((p) => branch.startsWith(p))) continue;
      if (pr.isDraft) continue;
      let mergeable = String(pr.mergeable ?? "").toUpperCase();
      if (mergeable === "UNKNOWN") mergeable = ghPrMergeable(pr.number);
      if (mergeable === "UNKNOWN") {
        mergeable = String(sticky[`${target}#${pr.number}`] ?? "UNKNOWN").toUpperCase();
      }
      let priority;
      if (mergeable === "CONFLICTING") priority = "BLOCKED";
      else if (mergeable === "MERGEABLE") priority = "READY";
      else continue;
      needed.push({
        number: pr.number,
        title: String(pr.title ?? ""),
        branch,
        base: String(pr.baseRefName ?? ""),
        repo: target,
        url: String(pr.url ?? ""),
        mergeable,
        priority,
        age_hours: ageHours(pr.createdAt, now),
      });
    }
  }
  needed.sort((a, b) => {
    const pa = a.priority === "BLOCKED" ? 0 : 1;
    const pb = b.priority === "BLOCKED" ? 0 : 1;
    return pa - pb || b.age_hours - a.age_hours;
  });
  return { prs: needed, ok: true };
}

// 自定义机器人 @ 只能用 text 内 at 标签：@指定人用 open_id（ou_xxx），
// @所有人用 user_id="all"；手机号 atMobiles / isAtAll 字段对自定义机器人无效。
function xmlEscape(s) {
  return String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]));
}

export function mergeAtText(openIds, name, atAll = false) {
  let tags = "";
  if (atAll) tags += '<at user_id="all">所有人</at>';
  if (Array.isArray(openIds) && openIds.length) {
    const safe = xmlEscape(name);
    for (const oid of openIds) tags += `<at user_id="${xmlEscape(oid)}">${safe}</at>`;
  }
  return tags ? tags + "\n" : "";
}

export function buildMergeDigest(mergeNeeded) {
  const lines = ["【待你合并 · 编队】"];
  for (const pr of mergeNeeded) {
    const age = Number(pr.age_hours ?? 0);
    const url = String(pr.url ?? "").trim();
    const link = url ? ` <${url}|详情>` : "";
    const repoName = basename(String(pr.repo ?? ""));
    if (pr.priority === "BLOCKED") {
      lines.push(`⚠️ ${repoName}#${pr.number} [${pr.branch}] 冲突（需 rebase）— 已等 ${age.toFixed(0)}h${link}`);
    } else {
      lines.push(`✅ ${repoName}#${pr.number} [${pr.branch}] 可合并 — 已等 ${age.toFixed(0)}h${link}`);
    }
  }
  lines.push("合并后自动销账；未合并会按退避提醒。");
  return lines.join("\n");
}

export function mergeAtParams(env = process.env) {
  const mobiles = String(env.FEISHU_AT_MOBILES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const atAll = ["1", "true", "yes", "on"].includes(String(env.FEISHU_AT_ALL ?? "").trim().toLowerCase());
  const openIds = String(env.FEISHU_AT_OPEN_ID ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const name = String(env.FEISHU_AT_NAME ?? "").trim() || "你";
  return { mobiles, atAll, openIds, name };
}

export function buildReport({ root = ".", day = null, fastScorecard = true } = {}) {
  const now = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return {
    generated_at: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`,
    day: day || `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`,
    hitl: collectHitl(root),
    spend: collectSpend(root, day),
    demand: collectDemand(),
    merge_needed: collectMergeNeeded({ repo: root }).prs ?? [],
  };
}

function money(value) {
  return `$${Number(value ?? 0).toFixed(2)}`;
}

function fmtTokens(value) {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(0)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(n);
}

export function renderMarkdown(report) {
  const hitl = report.hitl ?? [];
  const spend = report.spend ?? {};
  const demand = report.demand ?? {};

  const lines = [
    `# Fleet Daily Report — ${report.generated_at ?? ""}`,
    "",
    "> You only look at three things: ① the human queue, ② spend and the verification share, ③ the demand-side gate.",
    "",
    "## ① Human queue (needs your decision)",
    "",
  ];

  if (hitl.length) {
    lines.push("| run | verdict | reason | author→judge | commit |", "|---|---|---|---|---|");
    for (const item of hitl.slice(0, 12)) {
      lines.push(
        `| ${item.run} | ${item.verdict} | ${item.reason_code} | ` +
          `${item.author}→${item.judge} | ${String(item.commit_sha ?? "").slice(0, 8)} |`,
      );
    }
  } else {
    lines.push("None — nothing needs your decision.");
  }

  lines.push("", "## ② Spend & verification share", "", "| item | value |", "|---|---|");
  lines.push(
    `| fleet spend | ${money(spend.fleet_usd)} / ${money(spend.fleet_cap_usd)} (daily cap) |`,
  );
  if (spend.fleet_cap_tokens > 0) {
    lines.push(
      `| fleet tokens | ${fmtTokens(spend.fleet_tokens)} / ${fmtTokens(spend.fleet_cap_tokens)} (daily cap) |`,
    );
    lines.push(
      `| cost model | ${spend.cost_model || "usd"} (usd_per_token=${spend.cost_usd_per_token ?? 0}) |`,
    );
  }
  lines.push(
    `| verification spend | ${money(spend.verification_usd)} ` +
      `(share ${Number(spend.verification_share ?? 0).toFixed(0)}%, target ≥${(spend.verification_target ?? 0.2) * 100}%) |`,
  );
  if (spend.top_agents?.length) {
    lines.push(
      `| top agents | ${spend.top_agents.map(([k, v]) => `${k}: ${money(v)}`).join(", ")} |`,
    );
  }

  lines.push("", "## ③ Demand side", "");
  if (demand.status === "OK") {
    lines.push(
      `auto/* backlog: ${demand.backlog}; gate: ${demand.writer_allowed ? "allow" : "deny"} (${demand.reason_code}).`,
    );
  } else {
    lines.push(`UNKNOWN (${demand.reason ?? "gh unavailable"}).`);
  }

  const mergeNeeded = report.merge_needed ?? [];
  lines.push("", "## ④ Merge queue (needs your merge)", "");
    if (mergeNeeded.length) {
      for (const pr of mergeNeeded.slice(0, 12)) {
        const age = Number(pr.age_hours ?? 0).toFixed(0);
        const repoName = basename(String(pr.repo ?? ""));
        if (pr.priority === "BLOCKED") {
          lines.push(`- ⚠️ ${repoName}#${pr.number} [${pr.branch}] 冲突（需 rebase）— 已等 ${age}h`);
        } else {
          lines.push(`- ✅ ${repoName}#${pr.number} [${pr.branch}] 可合并 — 已等 ${age}h`);
        }
      }
    } else {
    lines.push("None — nothing awaits your merge.");
  }

  lines.push("", "---", "", "Generated by `fleet/report.js`; written to `.fleet/latest.md`.", "");
  return lines.join("\n");
}

export function writeReport(report, outDir = fleetRoot()) {
  const body = renderMarkdown(report) + "\n";
  const dailyDir = join(outDir, "daily");
  mkdirSync(dailyDir, { recursive: true });
  atomic_write(join(dailyDir, `${report.day}.md`), body);
  const latest = join(outDir, "latest.md");
  atomic_write(latest, body);
  return latest;
}
