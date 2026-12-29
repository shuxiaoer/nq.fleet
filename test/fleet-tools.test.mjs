import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFleetTools } from "../fleet/tools.js";
import { addTask, listTasks } from "../fleet/queue.js";
import { addWave } from "../fleet/waves.js";
import { newRun, writePlan } from "../fleet/ledger.js";
import { collectNeedsYou, renderNeedsYou } from "../fleet/needs_you.js";

function fleetDir() {
  return mkdtempSync(join(tmpdir(), "fleet-tools-"));
}

// ── fleet_queue ───────────────────────────────────────────────────────────

test("fleet_queue: list reports the queue tasks", async () => {
  const dir = fleetDir();
  const queuePath = join(dir, ".fleet", "queue", "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  addTask({ title: "Fix the thing", role: "luban", accepts: ["tests pass"], path: queuePath, fleet });
  const tools = createFleetTools({ directory: dir });
  const out = await tools.fleet_queue.execute({ action: "list" });
  assert.match(out, /queue: 1 task/);
  assert.match(out, /Fix the thing/);
  assert.match(out, /luban/);
});

test("fleet_queue: set_status updates a task and the list reflects it", async () => {
  const dir = fleetDir();
  const queuePath = join(dir, ".fleet", "queue", "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  const added = addTask({ title: "Fix the thing", role: "luban", accepts: ["tests pass"], path: queuePath, fleet });
  const tools = createFleetTools({ directory: dir });

  const out = await tools.fleet_queue.execute({ action: "set_status", task_id: added.id, status: "running" });
  assert.match(out, /status -> running/);
  assert.ok(out.includes(added.id), "the output names the task");

  const listed = await tools.fleet_queue.execute({ action: "list" });
  assert.match(listed, /running/);
  assert.equal(listTasks(queuePath).find((t) => t.id === added.id).status, "running");
});

test("fleet_queue: set_status rejects an unknown task, an invalid status, and an unknown action", async () => {
  const dir = fleetDir();
  const queuePath = join(dir, ".fleet", "queue", "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  addTask({ title: "Fix the thing", role: "luban", accepts: ["tests pass"], path: queuePath, fleet });
  const tools = createFleetTools({ directory: dir });

  const missing = await tools.fleet_queue.execute({ action: "set_status", task_id: "OL-NOPE-001", status: "done" });
  assert.match(missing, /task not found/);
  const invalid = await tools.fleet_queue.execute({ action: "set_status", task_id: "OL-NOPE-001", status: "paused" });
  assert.match(invalid, /invalid status/);
  const unknown = await tools.fleet_queue.execute({ action: "purge" });
  assert.match(unknown, /unknown action/);
});

// ── fleet_waves ───────────────────────────────────────────────────────────

test("fleet_waves: reports per-wave gates, the next ready wave, and no cycle", async () => {
  const dir = fleetDir();
  const queuePath = join(dir, ".fleet", "queue", "overnight-queue.yaml");
  const wavesPath = join(dir, ".fleet", "queue", "waves.yaml");
  mkdirSync(join(dir, ".fleet", "queue"), { recursive: true });
  writeFileSync(
    queuePath,
    [
      "version: 1",
      "policy:",
      "  default_role: luban",
      "tasks:",
      "  - id: t1",
      "    title: Build the thing",
      "    role: luban",
      "    status: todo",
      "    acceptance:",
      "      - done",
      "  - id: t2",
      "    title: Verify the thing",
      "    role: luban",
      "    status: todo",
      "    acceptance:",
      "      - done",
      "",
    ].join("\n"),
  );
  addWave({ id: "W1", title: "Build", tasks: ["t1"], depends_on: [], deps: [], path: wavesPath });
  addWave({ id: "W2", title: "Verify", tasks: ["t2"], depends_on: ["W1"], deps: [], path: wavesPath });

  const tools = createFleetTools({ directory: dir });
  const out = await tools.fleet_waves.execute({});
  assert.match(out, /waves: 2/);
  assert.match(out, /W1: state=todo ready=true/);
  assert.match(out, /W2: state=todo ready=false/);
  assert.match(out, /dependency W1 is todo/);
  assert.match(out, /next ready wave: W1/);
  assert.match(out, /cycle: none/);
});

test("fleet_waves: surfaces a dependency cycle", async () => {
  const dir = fleetDir();
  const wavesPath = join(dir, ".fleet", "queue", "waves.yaml");
  addWave({ id: "W1", title: "A", tasks: [], depends_on: ["W2"], deps: [], path: wavesPath });
  addWave({ id: "W2", title: "B", tasks: [], depends_on: ["W1"], deps: [], path: wavesPath });

  const tools = createFleetTools({ directory: dir });
  const out = await tools.fleet_waves.execute({});
  assert.match(out, /cycle detected: W1 -> W2/);
});

// ── fleet_precheck ────────────────────────────────────────────────────────

test("fleet_precheck: probes, installs via the injected runner, and re-probes", async () => {
  const dir = fleetDir();
  const wavesPath = join(dir, ".fleet", "queue", "waves.yaml");
  addWave({ id: "W1", title: "Build", tasks: [], deps: ["missing-pkg"], path: wavesPath });

  const installed = new Set();
  const resolver = (name) => installed.has(name);
  const runner = (names) => {
    for (const name of names) installed.add(name);
    return { installed: names, failed: [] };
  };
  const tools = createFleetTools({ directory: dir, deps: { resolver, runner } });
  const out = await tools.fleet_precheck.execute({ wave_id: "W1" });
  assert.match(out, /wave: W1/);
  assert.match(out, /ok: true/);
  assert.match(out, /installed: missing-pkg/);
  assert.match(out, /missing: none/);
});

test("fleet_precheck: blocks the wave when the install fails", async () => {
  const dir = fleetDir();
  const wavesPath = join(dir, ".fleet", "queue", "waves.yaml");
  addWave({ id: "W1", title: "Build", tasks: [], deps: ["left-pad"], path: wavesPath });

  const resolver = () => false;
  const runner = (names) => ({ installed: [], failed: names });
  const tools = createFleetTools({ directory: dir, deps: { resolver, runner } });
  const out = await tools.fleet_precheck.execute({ wave_id: "W1" });
  assert.match(out, /ok: false/);
  assert.match(out, /install failed: left-pad/);
  assert.match(out, /missing: left-pad/);
});

test("fleet_precheck: a wave with no deps passes without touching the runner", async () => {
  const dir = fleetDir();
  const wavesPath = join(dir, ".fleet", "queue", "waves.yaml");
  addWave({ id: "W2", title: "Plain", tasks: [], deps: [], path: wavesPath });

  const runner = () => {
    throw new Error("runner must not run");
  };
  const tools = createFleetTools({ directory: dir, deps: { resolver: () => false, runner } });
  const out = await tools.fleet_precheck.execute({ wave_id: "W2" });
  assert.match(out, /ok: true/);
});

test("fleet_precheck: unknown wave id reports not found", async () => {
  const dir = fleetDir();
  const tools = createFleetTools({ directory: dir, deps: { resolver: () => false, runner: () => ({ installed: [], failed: ["x"] }) } });
  const out = await tools.fleet_precheck.execute({ wave_id: "nope" });
  assert.match(out, /wave not found: nope/);
});

// ── fleet_checkpoint ──────────────────────────────────────────────────────

test("fleet_checkpoint: write -> read -> resume round-trip", async () => {
  const dir = fleetDir();
  const runsRoot = join(dir, ".fleet", "runs");
  const runDir = newRun({ roleId: "luban", goal: "g", trigger: "t", baseSha: "s", root: runsRoot, runId: "run-1" });
  writePlan(runDir, [
    { id: "s1", text: "first", done: true },
    { id: "s2", text: "second", done: false },
  ]);
  const tools = createFleetTools({ directory: dir });

  const written = await tools.fleet_checkpoint.execute({
    action: "write",
    run_id: "run-1",
    wave: "1",
    status: "done",
    artifacts: "evidence/a.txt\nevidence/b.txt",
  });
  assert.match(written, /checkpoint written: run-1/);
  assert.match(written, /wave: 1/);
  assert.match(written, /status: done/);
  assert.match(written, /evidence\/a\.txt, evidence\/b\.txt/);

  const read = await tools.fleet_checkpoint.execute({ action: "read", run_id: "run-1" });
  assert.match(read, /wave: 1/);
  assert.match(read, /status: done/);
  assert.match(read, /artifacts: evidence\/a\.txt, evidence\/b\.txt/);
  assert.match(read, /ts: \d{4}-\d{2}-\d{2}T/);

  const resumed = await tools.fleet_checkpoint.execute({ action: "resume", run_id: "run-1" });
  assert.match(resumed, /checkpoint wave: 1/);
  assert.match(resumed, /checkpoint status: done/);
  assert.match(resumed, /next: 2/);
});

test("fleet_checkpoint: unknown action, missing run, and missing write fields", async () => {
  const dir = fleetDir();
  const runsRoot = join(dir, ".fleet", "runs");
  newRun({ roleId: "luban", goal: "g", trigger: "t", baseSha: "s", root: runsRoot, runId: "run-2" });
  const tools = createFleetTools({ directory: dir });

  const unknown = await tools.fleet_checkpoint.execute({ action: "destroy", run_id: "run-2" });
  assert.match(unknown, /unknown action/);
  const noAction = await tools.fleet_checkpoint.execute({ run_id: "run-2" });
  assert.match(noAction, /action is required/);
  const missingRun = await tools.fleet_checkpoint.execute({ action: "read", run_id: "run-1" });
  assert.match(missingRun, /run not found: run-1/);
  const noWave = await tools.fleet_checkpoint.execute({ action: "write", run_id: "run-2", status: "done" });
  assert.match(noWave, /wave is required for write/);
});

// ── fleet_demand ──────────────────────────────────────────────────────────

test("fleet_demand: merges workspace PRs, tags repos, and gates on auto/* backlog", async () => {
  const dir = fleetDir();
  const now = Date.now() / 1000;
  const hour = 3600;
  const collected = {
    ok: true,
    sources: ["nq.fleet", "ontonexus"],
    notes: ["skipped: nexent (missing)"],
    prs: [
      { headRefName: "auto/a", repo: "nq.fleet", createdAt: new Date((now - hour) * 1000).toISOString() },
      { headRefName: "auto/b", repo: "ontonexus", createdAt: new Date((now - hour) * 1000).toISOString() },
      { headRefName: "auto/c", repo: "nq.fleet", createdAt: new Date((now - 80 * hour) * 1000).toISOString() },
    ],
  };
  const tools = createFleetTools({ directory: dir, deps: { collectPrs: async () => collected } });
  const out = await tools.fleet_demand.execute({});
  assert.match(out, /writer_allowed: false/);
  assert.match(out, /reason: BACKLOG_GATE/);
  assert.match(out, /backlog: 3 auto\/\* PRs \(max 2\)/);
  assert.match(out, /stale: 1 PRs \(>72h\)/);
  assert.match(out, /repos: nq\.fleet, ontonexus/);
  assert.match(out, /notes: skipped: nexent \(missing\)/);
});

test("fleet_demand: UNKNOWN carries the resolution reason when no source resolves", async () => {
  const dir = fleetDir();
  const tools = createFleetTools({
    directory: dir,
    deps: { collectPrs: async () => ({ ok: false, reason: "no workspace.yaml found" }) },
  });
  const out = await tools.fleet_demand.execute({});
  assert.match(out, /demand status: UNKNOWN \(no workspace\.yaml found\)/);
});

test("fleet_demand: an empty PR list from a live source is ALLOWED, not UNKNOWN", async () => {
  const dir = fleetDir();
  const tools = createFleetTools({
    directory: dir,
    deps: { collectPrs: async () => ({ ok: true, sources: ["nq.fleet"], notes: [], prs: [] }) },
  });
  const out = await tools.fleet_demand.execute({});
  assert.match(out, /writer_allowed: true/);
  assert.match(out, /backlog: 0/);
});

function autoCollected(n) {
  const now = Date.now() / 1000;
  const hour = 3600;
  const prs = Array.from({ length: n }, (_, i) => ({
    headRefName: `auto/p-${i}`,
    repo: "nq.fleet",
    createdAt: new Date((now - hour) * 1000).toISOString(),
  }));
  return { ok: true, sources: ["nq.fleet"], notes: [], prs };
}

test("fleet_demand: measured capacity from cycle_hours and wip_target caps the backlog", async () => {
  const dir = fleetDir();
  const tools = createFleetTools({ directory: dir, deps: { collectPrs: async () => autoCollected(3) } });
  const out = await tools.fleet_demand.execute({ cycle_hours: "12", wip_target: "48" });
  assert.match(out, /writer_allowed: true/);
  assert.match(out, /reason: ALLOWED/);
  assert.match(out, /backlog: 3 auto\/\* PRs \(max 4\)/);
  assert.match(out, /capacity: 4/);
  assert.match(out, /capacity_used: 4/);
});

test("fleet_demand: capacity 60/6 measures maxAutoPrs 10", async () => {
  const dir = fleetDir();
  const tools = createFleetTools({ directory: dir, deps: { collectPrs: async () => autoCollected(3) } });
  const out = await tools.fleet_demand.execute({ cycle_hours: "6", wip_target: "60" });
  assert.match(out, /capacity: 10/);
  assert.match(out, /capacity_used: 10/);
  assert.match(out, /backlog: 3 auto\/\* PRs \(max 10\)/);
  assert.match(out, /writer_allowed: true/);
});

test("fleet_demand: one capacity arg missing falls back to the default cap", async () => {
  const dir = fleetDir();
  const tools = createFleetTools({ directory: dir, deps: { collectPrs: async () => autoCollected(3) } });
  for (const args of [{ cycle_hours: "12" }, { wip_target: "48" }]) {
    const out = await tools.fleet_demand.execute(args);
    assert.doesNotMatch(out, /capacity:/);
    assert.match(out, /backlog: 3 auto\/\* PRs \(max 2\)/);
    assert.match(out, /writer_allowed: false/);
  }
});

test("fleet_demand: invalid capacity args fall back to defaults without crashing", async () => {
  const dir = fleetDir();
  const tools = createFleetTools({ directory: dir, deps: { collectPrs: async () => autoCollected(3) } });
  const cases = [
    { cycle_hours: "0", wip_target: "48" },
    { cycle_hours: "-5", wip_target: "48" },
    { cycle_hours: "abc", wip_target: "48" },
    { cycle_hours: "12", wip_target: "0" },
    { cycle_hours: "12", wip_target: "-1" },
    { cycle_hours: "12", wip_target: "xyz" },
  ];
  for (const args of cases) {
    const out = await tools.fleet_demand.execute(args);
    assert.doesNotMatch(out, /capacity:/);
    assert.match(out, /backlog: 3 auto\/\* PRs \(max 2\)/);
    assert.match(out, /writer_allowed: false/);
  }
});

// ── verificationSummary (profile-aware verification line) ──────────────────

const { verificationSummary } = await import("../fleet/budget.js");

test("verificationSummary: pangu-free names the token axis, usd inert", () => {
  const line = verificationSummary("pangu-free", { usd: 0, shareUsd: 0, tokensLabel: "34348", shareTokens: 0.159, target: 0.2 });
  assert.match(line, /tokens 34348 \(16%\)/);
  assert.match(line, /usd axis inert/);
});

test("verificationSummary: usd names the dollar axis, token inert", () => {
  const line = verificationSummary("usd", { usd: 1.4, shareUsd: 0.35, tokensLabel: "1.2B", shareTokens: 0.1, target: 0.2 });
  assert.match(line, /\$1\.40 \(35%\)/);
  assert.match(line, /token axis inert/);
});

test("verificationSummary: hybrid reports both axes", () => {
  const line = verificationSummary("hybrid", { usd: 2.2, shareUsd: 0.4, tokensLabel: "530M", shareTokens: 0.159, target: 0.2 });
  assert.match(line, /\$2\.20 \(40%\)/);
  assert.match(line, /tokens 530M \(16%\)/);
});

// ── fleet_needs_you (prioritised awaiting-decision list) ───────────────────

test("fleet_needs_you: a verdict-blocked run is surfaced and sorts first", () => {
  const root = fleetDir();
  const runDir = join(root, ".fleet", "runs", "run-xyz");
  mkdirSync(runDir, { recursive: true });
  writeFileSync(
    join(runDir, "verdict.json"),
    JSON.stringify({ verdict: "FAIL", reason_code: "EVIDENCE_EMPTY", findings: [{ severity: "blocker", title: "no receipt" }], author_id: "luban", judge_id: "panguan", commit_sha: "abc" }),
  );
  const items = collectNeedsYou(root);
  const v = items.find((i) => i.source === "verdict");
  assert.ok(v, "expected a verdict item");
  assert.match(v.label, /run-xyz/);
  assert.match(v.detail, /no receipt/);
  assert.equal(items[0].source, "verdict");
});

test("fleet_needs_you: nothing pending renders the empty line", () => {
  const root = fleetDir();
  const items = collectNeedsYou(root, { queuePath: join(root, "no-such-queue.yaml") });
  assert.equal(items.length, 0);
  assert.match(renderNeedsYou(items), /nothing pending/);
});
