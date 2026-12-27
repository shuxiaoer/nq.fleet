// Fleet daily report — the owner looks at three things only: the human queue,
// the spend/verification split, and the demand-side gate. No scorecard in the
// nq.fleet port (the capability scorecard is an ontonexus-only seam).
//
// Semantics ported from the ontonexus Python fleet_report, minus the scorecard.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { atomic_write } from "./journal.js";
import { fleetRoot } from "./paths.js";
import { BudgetLedger, verificationSummary } from "./budget.js";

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

// ── repo 机械走 CLI（fleet=brain, CLI=hands）────────────────────────────────
//
// merge-watch / PR 解释 / gh 查询已移到 tools/nq.fleetcli（Python）。report.js 只
// 保留治理语义（HITL / spend / 渲染），仓库查询通过 spawn 本 CLI 复用同一实现。

const CLI_CANDIDATES = [["nq.fleetcli"], ["nf"]];

function cliPath() {
  return join(dirname(fleetRoot()), "tools", "nq.fleetcli", "nq.fleetcli.py");
}

// 跑 CLI 子命令并解析 stdout JSON。依次尝试已安装调度器（nq.fleetcli / nf），
// 最后回退到仓库内的 python 入口。CLI 不可用返回 null（调用方据此降级）。
function cliJson(args) {
  for (const [cmd] of CLI_CANDIDATES) {
    const proc = spawnSync(cmd, [...args], {
      encoding: "utf8",
      timeout: 30000,
      env: { ...process.env, NF_QUIET: "1" },
    });
    if (proc.error || proc.status !== 0) continue;
    try {
      const data = JSON.parse(proc.stdout);
      if (data && typeof data === "object") return data;
    } catch {
      // fall through to the next candidate
    }
  }
  const proc = spawnSync("python3", [cliPath(), ...args], {
    encoding: "utf8",
    timeout: 30000,
    env: { ...process.env, NF_QUIET: "1" },
  });
  if (proc.error || proc.status !== 0) return null;
  try {
    return JSON.parse(proc.stdout);
  } catch {
    return null;
  }
}

export function collectDemand() {
  const data = cliJson(["auto-backlog", "--json"]);
  if (!data || data.ok !== true) {
    return { status: "UNKNOWN", reason: "cli unavailable", backlog: null };
  }
  return {
    status: "OK",
    writer_allowed: data.writer_allowed,
    reason_code: data.reason_code,
    backlog: data.backlog,
    stale: data.stale,
  };
}

// 待合并队列：BLOCKED/READY 的开放 PR（跳过 draft 与 dependabot/*，UNKNOWN 先
// 有界重试再回落 sticky）。扫描与分类已移到 CLI merge-status；这里只 spawn 并解析。

export function collectMergeNeeded({ repo = ".", repos = null, sticky = {} } = {}) {
  const data = cliJson(["merge-status", "--json"]);
  if (!data || data.ok !== true || !Array.isArray(data.prs)) {
    return { prs: [], ok: false };
  }
  return { prs: data.prs, ok: true };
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
    `| verification spend | ${verificationSummary(spend.cost_model, { usd: spend.verification_usd, shareUsd: spend.verification_share, tokensLabel: fmtTokens(spend.verification_tokens), shareTokens: spend.verification_token_share, target: spend.verification_target })} |`,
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
