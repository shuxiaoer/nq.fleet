// fleet_needs_you — one prioritised list of everything awaiting a human verdict.
// Pure composition of the existing collectors (verdict-blocked runs, incomplete
// runs, demand gate, stale PRs, failed overnight tasks, degraded agents). No new
// detection logic and no new autonomy: it only surfaces decisions the fleet
// already records, so the human stays the control point.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { collectHitl } from "./report.js";
import { evaluate } from "./demand.js";
import { listTasks } from "./queue.js";
import { checkComplete } from "./ledger.js";
import { BudgetLedger } from "./budget.js";

const PRIORITY = { verdict: 0, demand: 1, queue: 2, run: 3, stale: 4, degraded: 5 };

function blockerLine(h) {
  const names = (h.findings ?? [])
    .slice(0, 3)
    .map((f) => String(f?.title ?? f?.name ?? f?.id ?? "blocker"));
  return names.join(", ") || "no blocker detail";
}

export function collectNeedsYou(root = ".", opts = {}) {
  const items = [];
  const runRoot = root || ".";

  // 1. verdict-blocked runs — adjudication is the apex decision.
  for (const h of collectHitl(runRoot)) {
    items.push({
      priority: PRIORITY.verdict,
      source: "verdict",
      label: `adjudicate run ${h.run}`,
      reason: String(h.reason_code || h.verdict || "verdict"),
      detail: `verdict=${h.verdict} author=${h.author ?? "-"} judge=${h.judge ?? "-"} blockers=${blockerLine(h)}`,
      next: "review findings and mark verdict / reopen",
    });
  }

  // 2. incomplete runs — resume or close.
  const runsDir = join(runRoot, ".fleet", "runs");
  if (existsSync(runsDir)) {
    for (const entry of readdirSync(runsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const c = checkComplete(join(runsDir, entry.name));
      if (c.complete) continue;
      items.push({
        priority: PRIORITY.run,
        source: "run",
        label: `resume run ${entry.name}`,
        reason: "incomplete",
        detail: `missing: ${(c.missing ?? []).join(", ")}`,
        next: "finish the missing artifacts or close the run",
      });
    }
  }

  // 3. demand gate + stale PRs, from PRs supplied by the caller (nq.fleetcli).
  const prs = opts.prs;
  if (Array.isArray(prs)) {
    const ev = evaluate(prs);
    if (!ev.writer_allowed) {
      items.push({
        priority: PRIORITY.demand,
        source: "demand",
        label: "PR backlog over cap",
        reason: ev.reason_code,
        detail: `${ev.backlog} auto/* PRs open (max ${ev.max_auto_prs})`,
        next: "merge/decide the queue or stale-close",
      });
    }
    for (const pr of ev.stale) {
      items.push({
        priority: PRIORITY.stale,
        source: "demand",
        label: `stale PR #${pr.number}`,
        reason: "stale",
        detail: `branch=${pr.branch ?? "?"} age=${Number(pr.age_hours ?? 0).toFixed(0)}h`,
        next: "review then merge or close",
      });
    }
  }

  // 4. failed overnight-queue tasks.
  const queueTasks = opts.tasks ?? listTasks(opts.queuePath);
  for (const t of queueTasks) {
    if (String(t?.status ?? "") !== "failed") continue;
    items.push({
      priority: PRIORITY.queue,
      source: "queue",
      label: `overnight task failed: ${t.title ?? t.id ?? "?"}`,
      reason: "FAILED",
      detail: `role=${t.role ?? "-"} id=${t.id ?? t.title ?? "-"}`,
      next: "retry or abort",
    });
  }

  // 5. degraded H3 agents (3 consecutive failures).
  const ledger = BudgetLedger.fromFleet(undefined, join(runRoot, ".fleet", "budget"));
  const snap = ledger.snapshot();
  for (const [agent, n] of Object.entries(snap.failures ?? {})) {
    if (Number(n) >= ledger.failuresThreshold) {
      items.push({
        priority: PRIORITY.degraded,
        source: "budget",
        label: `agent degraded H3: ${agent}`,
        reason: "DEGRADED_H3",
        detail: `${n} consecutive failures (read-only allowed)`,
        next: "raise budget or accept degraded",
      });
    }
  }

  items.sort((a, b) => a.priority - b.priority);
  return items;
}

export function renderNeedsYou(items) {
  if (!items || !items.length) {
    return "needs you: nothing pending — no verdicts to adjudicate, no failed tasks, no stale PRs.";
  }
  const lines = [`needs you: ${items.length} item(s) awaiting your decision`, ""];
  for (const it of items) {
    lines.push(`- [${it.source}] ${it.label} — ${it.reason}`);
    lines.push(`    ${it.detail}`);
    lines.push(`    → ${it.next}`);
  }
  return lines.join("\n");
}
