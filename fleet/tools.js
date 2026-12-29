import { existsSync, readdirSync, statSync } from "node:fs";
import { join, basename } from "node:path";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { loadFleet, validateFleet, standingCount, judgeCount, FleetError } from "./registry.js";
import { loadRun, checkComplete, writeCheckpoint, loadCheckpoint, resumeRun, newRun, writePlan, appendAction, recordEvidence, writeCost, writeVerdict } from "./ledger.js";
import { listTasks, setStatus, summaryRows } from "./queue.js";
import { loadWaves, checkWaveGates, nextReadyWave, detectCycle } from "./waves.js";
import { precheckWave } from "./deps.js";
import { BudgetLedger, verificationSummary } from "./budget.js";
import { collectNeedsYou, renderNeedsYou } from "./needs_you.js";
import { evaluate } from "./demand.js";
import { capacity } from "./merge-policy.js";
import { collectOpenPrs } from "./pr-source.js";
import { buildReport, renderMarkdown } from "./report.js";
import { defaultFleetYaml } from "./paths.js";
import { JudgeRequest, judge } from "./judge.js";
import { summarizeDispatches } from "../src/dispatch-ledger.js";

function fmtTokens(value) {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(0)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(n);
}

export function createFleetTools({ directory, deps }) {
  return {
    fleet_progress: {
      description:
        "Fleet dispatch panorama: how many fleet agents are running right now (recent heartbeat), overnight queue status, dispatched per role (fleet vs omo), and recent dispatch trail. Read-only — answers 'what is running / dispatched / finished?'.",
      args: {},
      async execute() {
        try {
          const fr = join(directory ?? process.cwd(), ".fleet");
          const sd = join(deps?.stateDir ?? join(homedir(), ".local", "state", "nq.fleet"));
          const { panorama, renderPanorama } = await import("./panorama.js");
          const { report } = await import("./progress.js");
          const p = panorama({ stateDir: sd, fleetRoot: fr });
          const live = report({ fleetRoot: fr, stateDir: sd });
          return `${renderPanorama(p)}\n\n${live}`;
        } catch (error) {
          return `fleet progress error: ${String(error?.message ?? error)}`;
        }
      },
    },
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
            return `| ${r.id} | ${r.name} | ${r.activation} | ${r.autonomyMax} | ${r.dailyBudgetUsd} | ${fmtTokens(r.dailyBudgetTokens)} | ${r.scorecardDim ?? "-"} | ${permStr} |`;
          });
          return [
            `fleet registry: ${fleet.roles.length} roles, standing=${standingCount(fleet)}, judge=${judgeCount(fleet)}`,
            `budget: fleet=$${fleet.fleetDailyUsd}/day (${fmtTokens(fleet.fleetDailyTokens)} tokens), standing=$${fleet.standingDailyUsd}/day (${fmtTokens(fleet.standingDailyTokens)} tokens), verification>=${fleet.verificationShareMin * 100}%, cost_model=${fleet.costModel || "usd"} (usd_per_token=${fleet.costUsdPerToken ?? 0})`,
            errors.length ? `validation errors: ${errors.join(", ")}` : `validation: OK`,
            "",
            "| id | name | activation | autonomy | budget/day | tokens/day | scorecard | permissions |",
            "| --- | --- | --- | --- | --- | --- | --- | --- |",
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
        const fleetTokens = Number(state.fleet_tokens ?? 0);
        const verificationTokens = Number(state.verification_tokens ?? 0);
        const tokenShare = fleetTokens > 0 ? verificationTokens / fleetTokens : 0;
        const agents = Object.entries(state.agents ?? {})
          .sort(([, a], [, b]) => b - a)
          .map(([id, usd]) => `${id}: $${Number(usd).toFixed(2)}`)
          .join(", ");
        return [
          `day: ${state.day}`,
          `cost model: ${ledger.costModel || "usd"} (usd_per_token=${ledger.costUsdPerToken ?? 0})`,
          `fleet spend: $${fleetUsd.toFixed(2)} / $${ledger.fleetDailyUsd.toFixed(2)}`,
          `fleet tokens: ${fmtTokens(fleetTokens)} / ${fmtTokens(ledger.fleetDailyTokens)}`,
          `verification: ${verificationSummary(ledger.costModel, { usd: verificationUsd, shareUsd: share, tokensLabel: fmtTokens(verificationTokens), shareTokens: tokenShare, target: ledger.verificationShareMin })}`,
          `agents: ${agents || "none"}`,
        ].join("\n");
      },
    },

    fleet_demand: {
      description:
        "Evaluate the demand-side gate: writer_allowed, backlog, and stale auto/* PRs. Pass cycle_hours and wip_target to cap auto-PR concurrency from measured throughput instead of the fixed default.",
      args: {
        cycle_hours: { type: "string", optional: true, describe: "Measured hours from PR creation to merge (>=0.5)." },
        wip_target: { type: "string", optional: true, describe: "Measured target of PRs in flight (>=1)." },
      },
      async execute(args) {
        const collected = deps?.collectPrs
          ? await deps.collectPrs()
          : await collectOpenPrs({ cwd: directory || process.cwd() });
        if (!collected.ok) {
          return `demand status: UNKNOWN (${collected.reason})`;
        }
        const now = Date.now() / 1000;
        const enriched = collected.prs.map((pr) => ({
          branch: pr.headRefName || "",
          repo: pr.repo || "",
          age_hours: (now - Date.parse(pr.createdAt) / 1000) / 3600,
        }));
        const cycleHours = Number(args?.cycle_hours);
        const wipTarget = Number(args?.wip_target);
        const applyCapacity =
          Number.isFinite(cycleHours) && cycleHours > 0 && Number.isFinite(wipTarget) && wipTarget > 0;
        const result = applyCapacity
          ? evaluate(enriched, { capacityCfg: { cycleHours, wipTarget } })
          : evaluate(enriched);
        const lines = [
          `writer_allowed: ${result.writer_allowed}`,
          `reason: ${result.reason_code}`,
          `backlog: ${result.backlog} auto/* PRs (max ${result.max_auto_prs})`,
        ];
        if (applyCapacity) {
          const measured = capacity({ cycleHours, wipTarget });
          lines.push(`capacity: ${measured.maxAutoPrs}`);
          lines.push(`capacity_used: ${result.capacity_used}`);
        }
        lines.push(`stale: ${result.stale.length} PRs (>${result.stale_hours}h)`);
        lines.push(`repos: ${collected.sources.join(", ")}`);
        if (collected.notes && collected.notes.length) {
          lines.push(`notes: ${collected.notes.join("; ")}`);
        }
        return lines.join("\n");
      },
    },

    fleet_needs_you: {
      description:
        "One prioritised list of everything awaiting a human decision: verdict-blocked runs, incomplete runs, PR backlog over the demand cap, stale auto PRs, failed overnight tasks, and degraded agents.",
      args: {},
      async execute() {
        const collected = deps?.collectPrs
          ? await deps.collectPrs()
          : await collectOpenPrs({ cwd: directory || process.cwd() });
        const prs = collected.ok
          ? collected.prs.map((pr) => ({
              branch: pr.headRefName || "",
              repo: pr.repo || "",
              age_hours: (Date.now() / 1000 - Date.parse(pr.createdAt) / 1000) / 3600,
            }))
          : null;
        return renderNeedsYou(collectNeedsYou(directory, { prs }));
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
        run_kind: { type: "string", optional: true, describe: "Run kind (e.g. 'demo' for a toolchain-probe run)." },
        toolchain_module: { type: "string", optional: true, describe: "Toolchain module validated (Rules/Action/Registry/OLDK/...); required for run_kind=demo." },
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
          evidence: args.evidence
            ? args.evidence
                .split("\n")
                .filter(Boolean)
                .map((line, index) => {
                  const text = line.trim();
                  return {
                    name: `evidence-${index + 1}`,
                    kind: "evidence",
                    summary: text,
                    hash: createHash("sha256").update(text, "utf8").digest("hex"),
                  };
                })
            : [],
          acceptance: args.acceptance ? args.acceptance.split("\n").filter(Boolean) : [],
          runDir,
          runKind: args.run_kind || "",
          toolchainModule: args.toolchain_module || "",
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

    fleet_queue: {
      description:
        "List the overnight queue tasks or set a task status (todo/running/done/failed).",
      args: {
        action: { type: "string", optional: true, describe: "list (default) or set_status." },
        task_id: { type: "string", optional: true, describe: "Queue task id to update (set_status)." },
        status: { type: "string", optional: true, describe: "New status: todo, running, done, or failed (set_status)." },
      },
      async execute(args) {
        const queuePath = join(directory, ".fleet", "queue", "overnight-queue.yaml");
        const action = String(args.action ?? "list").trim();
        if (action === "list") {
          const rows = summaryRows(queuePath);
          if (!rows.length) return "queue is empty";
          return [`queue: ${rows.length} task(s)`, ...rows].join("\n");
        }
        if (action === "set_status") {
          if (!args.task_id) return "task_id is required for set_status";
          if (!args.status) return "status is required for set_status";
          try {
            const updated = setStatus(queuePath, args.task_id, args.status);
            return `task ${updated.id}: status -> ${updated.status}`;
          } catch (error) {
            return `queue error: ${error.message}`;
          }
        }
        return `unknown action: ${action} (expected list or set_status)`;
      },
    },

    fleet_waves: {
      description:
        "Wave readiness gate report: per-wave state, ready/blocked reason, next ready wave, and cycle detection.",
      args: {},
      async execute() {
        const wavesPath = join(directory, ".fleet", "queue", "waves.yaml");
        const { waves } = loadWaves(wavesPath);
        if (!waves.length) return "no waves defined";
        const tasks = listTasks(join(directory, ".fleet", "queue", "overnight-queue.yaml"));
        const rows = checkWaveGates(waves, tasks);
        const next = nextReadyWave(waves, tasks);
        const cycle = detectCycle(waves);
        return [
          `waves: ${waves.length}`,
          ...rows.map((row) => `  ${row.id}: state=${row.state} ready=${row.ready}${row.reason ? ` (${row.reason})` : ""}`),
          `next ready wave: ${next ? next.id : "none"}`,
          cycle.cycle ? `cycle detected: ${cycle.path.join(" -> ")}` : "cycle: none",
        ].join("\n");
      },
    },

    fleet_precheck: {
      description:
        "Dependency pre-check for a wave: probe its deps, install missing ones through the runner, re-probe; blocks the wave when the install fails.",
      args: {
        wave_id: { type: "string", describe: "Wave id to pre-check." },
      },
      async execute(args) {
        const wavesPath = join(directory, ".fleet", "queue", "waves.yaml");
        const { waves } = loadWaves(wavesPath);
        const wave = waves.find((w) => String(w?.id ?? "") === String(args.wave_id ?? ""));
        if (!wave) return `wave not found: ${args.wave_id}`;
        const { resolver, runner } = deps ?? {};
        const result = precheckWave(wave, { resolver, runner, cwd: directory });
        return [
          `wave: ${wave.id}`,
          `ok: ${result.ok}`,
          `installed: ${result.installed.length ? result.installed.join(", ") : "none"}`,
          `missing: ${result.missing.length ? result.missing.join(", ") : "none"}`,
          result.reason ? `reason: ${result.reason}` : "",
        ].filter(Boolean).join("\n");
      },
    },

    fleet_dispatches: {
      description:
        "Read the fleet dispatch ledger: guard actions and resolved roles, for the observe->optimize loop.",
      args: {
        limit: { type: "string", optional: true, describe: "How many recent rows to show (default 30)." },
      },
      async execute(args) {
        const requested = Number(args.limit ?? 30);
        const limit = Number.isFinite(requested) && requested > 0 ? requested : 30;
        const summary = summarizeDispatches({ limit });
        if (!summary.total) return "dispatch ledger empty";
        const actions = Object.entries(summary.byAction).map(([k, v]) => `${k}=${v}`).join(", ");
        const roles = Object.entries(summary.byRole).map(([k, v]) => `${k}=${v}`).join(", ");
        return [
          `dispatches: ${summary.total}`,
          `by action: ${actions}`,
          `by role: ${roles}`,
          "",
          ...summary.recent.map((r) => `${r.ts} ${r.guardAction} ${r.subagent_type || r.category || "-"}`),
        ].join("\n");
      },
    },

    fleet_checkpoint: {
      description:
        "Write, read, or resume a run checkpoint: wave, status, artifacts, and the next plan step after a resume.",
      args: {
        action: { type: "string", describe: "write, read, or resume." },
        run_id: { type: "string", describe: "Run directory name." },
        wave: { type: "string", optional: true, describe: "Checkpoint wave: 1-based plan step index or step text (write)." },
        status: { type: "string", optional: true, describe: "Checkpoint status, e.g. done or running (write)." },
        artifacts: { type: "string", optional: true, describe: "One artifact path per line (write)." },
      },
      async execute(args) {
        const action = String(args.action ?? "").trim();
        if (!action) return "action is required: write, read, or resume";
        const runId = String(args.run_id ?? "").trim();
        if (!runId) return "run_id is required";
        const runDir = join(directory, ".fleet", "runs", runId);
        if (!existsSync(runDir)) return `run not found: ${runId}`;
        if (action === "write") {
          const waveText = String(args.wave ?? "").trim();
          if (!waveText) return "wave is required for write";
          if (!args.status) return "status is required for write";
          const wave = /^\d+$/.test(waveText) ? Number(waveText) : waveText;
          const artifacts = args.artifacts
            ? String(args.artifacts).split("\n").map((line) => line.trim()).filter(Boolean)
            : [];
          try {
            writeCheckpoint(runDir, { wave, status: args.status, artifacts });
            return [
              `checkpoint written: ${runId}`,
              `wave: ${wave}`,
              `status: ${args.status}`,
              `artifacts: ${artifacts.length ? artifacts.join(", ") : "none"}`,
            ].join("\n");
          } catch (error) {
            return `checkpoint error: ${error.message}`;
          }
        }
        if (action === "read") {
          const checkpoint = loadCheckpoint(runDir);
          if (!checkpoint) return `no checkpoint for run: ${runId}`;
          return [
            `run: ${runId}`,
            `wave: ${checkpoint.wave}`,
            `status: ${checkpoint.status}`,
            `artifacts: ${checkpoint.artifacts.length ? checkpoint.artifacts.join(", ") : "none"}`,
            `ts: ${checkpoint.ts ?? "-"}`,
          ].join("\n");
        }
        if (action === "resume") {
          const result = resumeRun(runDir);
          return [
            `run: ${runId}`,
            `checkpoint wave: ${result.wave ?? "none"}`,
            `checkpoint status: ${result.status ?? "none"}`,
            `next: ${result.next ?? "none"}`,
          ].join("\n");
        }
        return `unknown action: ${action} (expected write, read, or resume)`;
      },
    },

    fleet_run: {
      description:
        "Create a durable run ledger for a long task: run.yaml, plan.md, actions.jsonl, evidence/, checkpoint.json. Run it before the first wave so a restart can resume instead of restarting the task.",
      args: {
        goal: { type: "string", describe: "Objective of the run." },
        role_id: { type: "string", optional: true, describe: "Owning fleet role; default fleet-luban." },
        run_id: { type: "string", optional: true, describe: "Directory-safe run id; default <timestamp>-<role>." },
        trigger: { type: "string", optional: true, describe: "What started this run." },
        base_sha: { type: "string", optional: true },
        model: { type: "string", optional: true },
        stopping_condition: { type: "string", optional: true, describe: "Observable stop condition." },
        budget_usd: { type: "string", optional: true, describe: "Budget in USD as a numeric string." },
      },
      async execute(args) {
        if (!args.goal) return "goal is required";
        const runsRoot = join(directory ?? process.cwd(), ".fleet", "runs");
        try {
          const dir = newRun({
            roleId: String(args.role_id ?? "fleet-luban"),
            goal: String(args.goal),
            trigger: String(args.trigger ?? ""),
            runId: args.run_id ? String(args.run_id) : null,
            root: runsRoot,
            baseSha: String(args.base_sha ?? ""),
            model: String(args.model ?? ""),
            stoppingCondition: String(args.stopping_condition ?? ""),
            budgetUsd: Number(args.budget_usd ?? 0),
          });
          return [
            `run created: ${basename(dir)}`,
            `dir: ${dir}`,
            "next: fleet_plan -> fleet_checkpoint -> fleet_evidence -> fleet_receipt/verdict -> fleet_ledger",
          ].join("\n");
        } catch (error) {
          return `fleet_run error: ${error.message}`;
        }
      },
    },

    fleet_plan: {
      description:
        "Write the ordered plan steps for an existing run. Each step is a recoverable unit (id, text, done).",
      args: {
        run_id: { type: "string", describe: "Run directory name." },
        steps: {
          type: "string",
          describe: 'JSON array, e.g. [{"id":"w1","text":"implement wave A","done":false},{"id":"w2","text":"verify"}]',
        },
      },
      async execute(args) {
        if (!args.run_id) return "run_id is required";
        if (!args.steps) return "steps is required (JSON array)";
        let steps;
        try {
          steps = JSON.parse(String(args.steps));
        } catch (error) {
          return `steps must be valid JSON: ${error.message}`;
        }
        if (!Array.isArray(steps)) return "steps must be a JSON array";
        const runDir = join(directory ?? process.cwd(), ".fleet", "runs", String(args.run_id));
        if (!existsSync(runDir)) return `run not found: ${args.run_id}`;
        try {
          writePlan(runDir, steps);
          return `plan written: ${steps.length} steps`;
        } catch (error) {
          return `fleet_plan error: ${error.message}`;
        }
      },
    },

    fleet_evidence: {
      description:
        "Record a hashed evidence artifact in a run ledger (test output, transcript, screenshot reference, log excerpt).",
      args: {
        run_id: { type: "string", describe: "Run directory name." },
        name: { type: "string", describe: "Safe file name, e.g. bun-test.txt." },
        content: { type: "string", describe: "Evidence content (text or JSON)." },
        kind: { type: "string", optional: true, describe: "test | log | trace | screenshot | receipt | file." },
        summary: { type: "string", optional: true, describe: "One-line summary." },
      },
      async execute(args) {
        if (!args.run_id || !args.name) return "run_id and name are required";
        if (args.content === undefined || args.content === null) return "content is required";
        const runDir = join(directory ?? process.cwd(), ".fleet", "runs", String(args.run_id));
        if (!existsSync(runDir)) return `run not found: ${args.run_id}`;
        try {
          const hash = recordEvidence(runDir, String(args.name), String(args.content), {
            kind: String(args.kind ?? "file"),
            summary: String(args.summary ?? ""),
          });
          return `evidence recorded: ${args.name}\nhash: ${hash}`;
        } catch (error) {
          return `fleet_evidence error: ${error.message}`;
        }
      },
    },

    fleet_result: {
      description:
        "Persist a background subagent's final report into the run ledger so the result survives even if the background-result API is unavailable.",
      args: {
        run_id: { type: "string", describe: "Run directory name." },
        task_id: { type: "string", describe: "Background task id, e.g. bg_123." },
        text: { type: "string", describe: "The final report text to persist." },
      },
      async execute(args) {
        if (!args.run_id || !args.task_id || !args.text) return "run_id, task_id and text are required";
        const safeTask = String(args.task_id).replace(/[^A-Za-z0-9_.-]/g, "_");
        const runDir = join(directory ?? process.cwd(), ".fleet", "runs", String(args.run_id));
        if (!existsSync(runDir)) return `run not found: ${args.run_id}`;
        const name = `result-${safeTask}.md`;
        try {
          const hash = recordEvidence(runDir, name, String(args.text), {
            kind: "result",
            summary: `background result ${args.task_id}`,
          });
          appendAction(runDir, { action: "result", task_id: String(args.task_id), hash });
          return `result recorded: ${name}\nhash: ${hash}`;
        } catch (error) {
          return `fleet_result error: ${error.message}`;
        }
      },
    },

    fleet_receipt: {
      description:
        "Append a review/cleanup/verdict receipt to a run ledger, with the actor and the observable result, so a pass or teardown is queryable after the session ends.",
      args: {
        run_id: { type: "string", describe: "Run directory name." },
        kind: { type: "string", describe: "review | cleanup | verdict." },
        actor: { type: "string", optional: true, describe: "Who performed the action." },
        verdict: { type: "string", optional: true, describe: "PASS or FAIL for review receipts." },
        summary: { type: "string", optional: true, describe: "What was checked or torn down." },
      },
      async execute(args) {
        if (!args.run_id || !args.kind) return "run_id and kind are required";
        const kind = String(args.kind);
        if (!["review", "cleanup", "verdict"].includes(kind)) {
          return `kind must be review, cleanup, or verdict; got ${kind}`;
        }
        const runDir = join(directory ?? process.cwd(), ".fleet", "runs", String(args.run_id));
        if (!existsSync(runDir)) return `run not found: ${args.run_id}`;
        const payload = {
          run_id: String(args.run_id),
          kind,
          actor: String(args.actor ?? "unknown"),
          verdict: args.verdict ? String(args.verdict) : null,
          summary: String(args.summary ?? ""),
          ts: new Date().toISOString(),
        };
        const name = `receipt-${kind}-${Date.now()}.json`;
        try {
          const hash = recordEvidence(runDir, name, JSON.stringify(payload, null, 2), {
            kind: "receipt",
            summary: payload.summary,
          });
          appendAction(runDir, { action: "receipt", kind, actor: payload.actor, verdict: payload.verdict, hash });
          return `receipt recorded: ${kind} (${name})\nhash: ${hash}`;
        } catch (error) {
          return `fleet_receipt error: ${error.message}`;
        }
      },
    },

    fleet_verdict: {
      description: "Record the judge verdict for a run (PASS or FAIL) with the criteria and findings.",
      args: {
        run_id: { type: "string", describe: "Run directory name." },
        verdict: { type: "string", describe: "PASS or FAIL." },
        criteria: { type: "string", optional: true, describe: "JSON object of scenario -> boolean." },
        findings: { type: "string", optional: true, describe: "JSON array of finding strings." },
        author_id: { type: "string", optional: true },
        judge_id: { type: "string", optional: true },
      },
      async execute(args) {
        if (!args.run_id || !args.verdict) return "run_id and verdict are required";
        let criteria = {};
        let findings = [];
        try {
          criteria = args.criteria ? JSON.parse(String(args.criteria)) : {};
          findings = args.findings ? JSON.parse(String(args.findings)) : [];
        } catch (error) {
          return `criteria/findings must be valid JSON: ${error.message}`;
        }
        const runDir = join(directory ?? process.cwd(), ".fleet", "runs", String(args.run_id));
        if (!existsSync(runDir)) return `run not found: ${args.run_id}`;
        try {
          writeVerdict(runDir, {
            verdict: String(args.verdict).toUpperCase(),
            criteria,
            findings,
            author_id: String(args.author_id ?? "sisyphus"),
            judge_id: String(args.judge_id ?? "judge"),
          });
          appendAction(runDir, { action: "verdict", verdict: String(args.verdict).toUpperCase() });
          return `verdict recorded: ${args.verdict}`;
        } catch (error) {
          return `fleet_verdict error: ${error.message}`;
        }
      },
    },

    fleet_cost: {
      description: "Record the measured cost of a run in cost.json.",
      args: {
        run_id: { type: "string", describe: "Run directory name." },
        usd: { type: "string", describe: "Total USD spent, numeric string." },
        sessions: { type: "string", optional: true, describe: "Session count, numeric string." },
        tokens_in: { type: "string", optional: true },
        tokens_out: { type: "string", optional: true },
      },
      async execute(args) {
        if (!args.run_id || args.usd === undefined) return "run_id and usd are required";
        const usd = Number(String(args.usd));
        if (!Number.isFinite(usd) || usd < 0) return "usd must be a non-negative numeric string";
        const runDir = join(directory ?? process.cwd(), ".fleet", "runs", String(args.run_id));
        if (!existsSync(runDir)) return `run not found: ${args.run_id}`;
        try {
          writeCost(runDir, {
            usd,
            sessions: args.sessions ? Number(String(args.sessions)) : 0,
            tokens_in: args.tokens_in ? Number(String(args.tokens_in)) : 0,
            tokens_out: args.tokens_out ? Number(String(args.tokens_out)) : 0,
          });
          return `cost recorded: $${usd}`;
        } catch (error) {
          return `fleet_cost error: ${error.message}`;
        }
      },
    },
  };
}
