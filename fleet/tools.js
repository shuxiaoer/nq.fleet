import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { loadFleet, validateFleet, standingCount, judgeCount, FleetError } from "./registry.js";
import { loadRun, checkComplete } from "./ledger.js";
import { BudgetLedger } from "./budget.js";
import { evaluate } from "./demand.js";
import { buildReport, renderMarkdown } from "./report.js";
import { defaultFleetYaml } from "./paths.js";
import { JudgeRequest, judge } from "./judge.js";

export function createFleetTools({ directory }) {
  return {
    fleet_registry: {
      description:
        "Load and validate the AI alien fleet registry. Returns role table, standing/judge counts, and validation errors.",
      args: {},
      async execute() {
        try {
          const fleet = loadFleet(defaultFleetYaml());
          const errors = validateFleet(fleet);
          const rows = fleet.roles.map((r) => {
            const perms = r.permissions;
            const permStr = [
              perms.canOpenPr ? "openPR" : "-",
              perms.canMerge ? "MERGE" : "-",
              perms.canPublish ? "publish" : "-",
              perms.canWriteProdData ? "prodW" : "-",
              perms.canEditConstraintPlane ? "editCP" : "-",
            ].join(" ");
            return `| ${r.id} | ${r.name} | ${r.activation} | ${r.autonomyMax} | ${r.dailyBudgetUsd} | ${r.scorecardDim ?? "-"} | ${permStr} |`;
          });
          return [
            `fleet registry: ${fleet.roles.length} roles, standing=${standingCount(fleet)}, judge=${judgeCount(fleet)}`,
            `budget: fleet=$${fleet.fleetDailyUsd}/day, standing=$${fleet.standingDailyUsd}/day, verification>=${fleet.verificationShareMin * 100}%`,
            errors.length ? `validation errors: ${errors.join(", ")}` : `validation: OK`,
            "",
            "| id | name | activation | autonomy | budget/day | scorecard | permissions |",
            "| --- | --- | --- | --- | --- | --- | --- |",
            ...rows,
          ].join("\n");
        } catch (error) {
          if (error instanceof FleetError) return `fleet registry error: ${error.message}`;
          throw error;
        }
      },
    },

    fleet_ledger: {
      description:
        "Inspect a run ledger: goal, plan, evidence, verdict, cost, and completion status.",
      args: {
        run_id: { type: "string", optional: true, describe: "Run directory name; omit to list all runs." },
      },
      async execute(args) {
        const runsDir = join(directory, ".fleet", "runs");
        if (!existsSync(runsDir)) return "no runs directory found";
        if (!args.run_id) {
          const dirs = readdirSync(runsDir).filter((d) => {
            const p = join(runsDir, d);
            return statSync(p).isDirectory();
          });
          if (!dirs.length) return "no runs found";
          return dirs
            .map((d) => {
              const result = checkComplete(join(runsDir, d));
              return `${d}: ${result.complete ? "complete" : "incomplete (missing: " + result.missing.join(", ") + ")"}`;
            })
            .join("\n");
        }
        const runDir = join(runsDir, args.run_id);
        if (!existsSync(runDir)) return `run not found: ${args.run_id}`;
        const loaded = loadRun(runDir);
        return [
          `run: ${args.run_id}`,
          `role: ${loaded.meta.role_id ?? "-"}`,
          `goal: ${loaded.meta.goal ?? "-"}`,
          `complete: ${loaded.complete}`,
          loaded.missing.length ? `missing: ${loaded.missing.join(", ")}` : "all files present",
          `verdict: ${loaded.verdict.verdict ?? "none"}`,
          `cost: $${loaded.cost.usd ?? 0}`,
        ].join("\n");
      },
    },

    fleet_budget: {
      description:
        "Check the fleet budget envelope: remaining budget, verification share, and degraded agents.",
      args: {},
      async execute() {
        const ledger = BudgetLedger.fromFleet(defaultFleetYaml(), join(directory, ".fleet", "budget"));
        const state = ledger.snapshot();
        const fleetUsd = state.fleet_usd ?? 0;
        const verificationUsd = state.verification_usd ?? 0;
        const share = fleetUsd > 0 ? verificationUsd / fleetUsd : 0;
        const agents = Object.entries(state.agents ?? {})
          .sort(([, a], [, b]) => b - a)
          .map(([id, usd]) => `${id}: $${Number(usd).toFixed(2)}`)
          .join(", ");
        return [
          `day: ${state.day}`,
          `fleet spend: $${fleetUsd.toFixed(2)} / $${ledger.fleet_daily_usd.toFixed(2)}`,
          `verification: $${verificationUsd.toFixed(2)} (${(share * 100).toFixed(0)}%, target >=${(ledger.verification_share_min * 100 || 20)}%)`,
          `agents: ${agents || "none"}`,
        ].join("\n");
      },
    },

    fleet_demand: {
      description:
        "Evaluate the demand-side gate: writer_allowed, backlog, and stale auto/* PRs.",
      args: {},
      async execute() {
        let prs;
        try {
          const out = execFileSync(
            "gh",
            ["pr", "list", "--state", "open", "--limit", "100", "--json", "number,title,headRefName,createdAt"],
            { encoding: "utf8", timeout: 30000 },
          );
          prs = JSON.parse(out);
        } catch (error) {
          return `demand status: UNKNOWN (${error.message})`;
        }
        const now = Date.now() / 1000;
        const enriched = prs.map((pr) => ({
          branch: pr.headRefName || "",
          age_hours: (now - new Date(pr.createdAt).getTime() / 1000) / 3600,
        }));
        const result = evaluate(enriched);
        return [
          `writer_allowed: ${result.writer_allowed}`,
          `reason: ${result.reason_code}`,
          `backlog: ${result.backlog} auto/* PRs (max ${result.maxAutoPrs})`,
          `stale: ${result.stale.length} PRs (>${result.staleHours}h)`,
        ].join("\n");
      },
    },

    fleet_report: {
      description: "Generate the fleet daily report: HITL items, spend, and demand status.",
      args: {},
      async execute() {
        const report = buildReport({ root: directory, day: null, fastScorecard: true });
        return renderMarkdown(report);
      },
    },

    fleet_judge: {
      description:
        "Run an independent judge verdict with author != judge, SHA binding, and receipt generation.",
      args: {
        run_id: { type: "string", describe: "Run directory name to judge." },
        author_id: { type: "string", describe: "Author agent ID." },
        author_family: { type: "string", optional: true, describe: "Author model family (e.g. pangu, anthropic)." },
        judge_id: { type: "string", describe: "Judge agent ID." },
        judge_family: { type: "string", optional: true, describe: "Judge model family." },
        commit_sha: { type: "string", optional: true, describe: "Commit SHA to bind the receipt to." },
        evidence: { type: "string", optional: true, describe: "Evidence text (one per line)." },
        acceptance: { type: "string", optional: true, describe: "Acceptance criteria (one per line)." },
      },
      async execute(args) {
        const runsDir = join(directory, ".fleet", "runs");
        const runDir = args.run_id ? join(runsDir, args.run_id) : runsDir;
        const req = new JudgeRequest({
          runId: args.run_id || "",
          authorId: args.author_id || "",
          authorFamily: args.author_family || "",
          judgeId: args.judge_id || "",
          judgeFamily: args.judge_family || "",
          commitSha: args.commit_sha || "",
          evidence: args.evidence ? args.evidence.split("\n").filter(Boolean) : [],
          acceptance: args.acceptance ? args.acceptance.split("\n").filter(Boolean) : [],
          runDir,
        });
        const result = judge(req);
        return [
          `verdict: ${result.verdict}`,
          `reason: ${result.reason_code}`,
          `receipt: ${result.receipt_hash || "none"}`,
          result.degraded_independence ? "degraded_independence: yes" : "",
          result.findings?.length ? `findings: ${result.findings.join("; ")}` : "",
        ].filter(Boolean).join("\n");
      },
    },
  };
}
