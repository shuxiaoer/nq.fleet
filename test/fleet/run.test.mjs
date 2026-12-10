import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  newRun,
  writePlan,
  appendAction,
  recordEvidence,
  writeVerdict,
  writeCost,
  checkComplete,
  loadRun,
} from "../../fleet/ledger.js";
import { BudgetLedger } from "../../fleet/budget.js";
import { DeterministicEngine, LLMEngine, createEngine } from "../../fleet/engine.js";
import { JudgeRequest, judge, judgeSwarm, isStale } from "../../fleet/judge.js";
import { evaluate, triageActions } from "../../fleet/demand.js";
import { loadQueue, listTasks, policy, roleMap, addTask, summaryRows, parseYaml } from "../../fleet/queue.js";
import { collectHitl, collectSpend, renderMarkdown, writeReport } from "../../fleet/report.js";
import { loadAxes, planSeeds, coverage } from "../../fleet/optimize.js";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "fleet-test-"));
}

function fakeLedger() {
  return {
    emit(fields) {
      return { ...fields, id: "rcpt_x", hash: "abc123", prev_hash: "" };
    },
  };
}

// ── ledger ────────────────────────────────────────────────────────────────

test("ledger: a complete run passes checkComplete", () => {
  const root = tempDir();
  const runDir = newRun({ roleId: "luban", goal: "ship the thing", trigger: "manual", baseSha: "abc123", root, runId: "run-1" });
  writePlan(runDir, [{ id: "s1", text: "do the work", done: true }]);
  appendAction(runDir, { action: "edit", file: "src/x.js" });
  const hash = recordEvidence(runDir, "test-out.txt", "12 passed", { kind: "test", summary: "pytest output" });
  assert.match(hash, /^[0-9a-f]{64}$/);
  writeVerdict(runDir, { verdict: "PASS", findings: [] });
  writeCost(runDir, { usd: 1.5 });

  const result = checkComplete(runDir);
  assert.equal(result.complete, true);
  assert.deepEqual(result.missing, []);

  const loaded = loadRun(runDir);
  assert.equal(loaded.meta.role_id, "luban");
  assert.equal(loaded.verdict.verdict, "PASS");
  assert.equal(loaded.cost.usd, 1.5);
  assert.equal(loaded.complete, true);
});

test("ledger: a run without a verdict is not complete", () => {
  const root = tempDir();
  const runDir = newRun({ roleId: "luban", goal: "g", trigger: "t", baseSha: "s", root, runId: "run-2" });
  writePlan(runDir, [{ text: "step" }]);
  recordEvidence(runDir, "e.txt", "data");
  writeCost(runDir, { usd: 0 });
  const result = checkComplete(runDir);
  assert.equal(result.complete, false);
  assert.ok(result.missing.includes("verdict.json"));
});

test("ledger: writePlan rejects a skip without a reason", () => {
  const root = tempDir();
  const runDir = newRun({ roleId: "luban", goal: "g", trigger: "t", baseSha: "s", root, runId: "run-3" });
  assert.throws(() => writePlan(runDir, [{ id: "s1", text: "skip me", skip: "" }]), /skip without reason/);
});

// ── budget ────────────────────────────────────────────────────────────────

test("budget: preflight allows within caps", () => {
  const root = tempDir();
  const ledger = new BudgetLedger(root, 10, 2, { luban: 1 }, 3);
  const decision = ledger.preflight("luban", 0.5, { day: "2026-12-08" });
  assert.equal(decision.allowed, true);
  assert.equal(decision.reasonCode, "ALLOWED");
  assert.equal(decision.remainingUsd, 0.5);
  assert.equal(decision.degrade, "none");
});

test("budget: preflight rejects over budget", () => {
  const root = tempDir();
  const ledger = new BudgetLedger(root, 10, 2, { luban: 1 }, 3);
  ledger.record("luban", 0.8, { day: "2026-12-08" });
  const decision = ledger.preflight("luban", 0.5, { day: "2026-12-08" });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reasonCode, "BUDGET_EXCEEDED");
  assert.equal(decision.remainingUsd, 0.2);
});

test("budget: preflight degrades after repeated failures", () => {
  const root = tempDir();
  const ledger = new BudgetLedger(root, 10, 2, { luban: 1 }, 3);
  ledger.recordFailure("luban", { day: "2026-12-08" });
  ledger.recordFailure("luban", { day: "2026-12-08" });
  ledger.recordFailure("luban", { day: "2026-12-08" });
  const decision = ledger.preflight("luban", 0.1, { day: "2026-12-08" });
  assert.equal(decision.allowed, true);
  assert.equal(decision.reasonCode, "DEGRADED_H3");
  assert.equal(decision.degrade, "H3");
});

test("budget: record and verificationShare", () => {
  const root = tempDir();
  const ledger = new BudgetLedger(root, 10, 2, {}, 3);
  ledger.record("luban", 4, { day: "2026-12-08" });
  ledger.record("judge", 1, { verification: true, day: "2026-12-08" });
  assert.equal(ledger.verificationShare({ day: "2026-12-08" }), 0.2);
  const snapshot = ledger.snapshot({ day: "2026-12-08" });
  assert.equal(snapshot.fleet_usd, 5);
  assert.equal(snapshot.agents.luban, 4);
});

test("budget: agentCap falls back to the default cap", () => {
  const ledger = new BudgetLedger(tempDir(), 10, 2, { luban: 1 }, 3);
  assert.equal(ledger.agentCap("luban"), 1);
  assert.equal(ledger.agentCap("moke"), 2);
});

test("budget: token preflight allows within caps", () => {
  const root = tempDir();
  const ledger = new BudgetLedger(root, 0, 0, {}, 3, 3_000_000_000, 0, { luban: 300_000_000 });
  const decision = ledger.preflight("luban", 0, { estimatedTokens: 100_000_000, day: "2026-12-08" });
  assert.equal(decision.allowed, true);
  assert.equal(decision.reasonCode, "ALLOWED");
  assert.equal(decision.remainingTokens, 200_000_000);
});

test("budget: token preflight rejects over token cap", () => {
  const root = tempDir();
  const ledger = new BudgetLedger(root, 0, 0, {}, 3, 3_000_000_000, 0, { luban: 300_000_000 });
  ledger.record("luban", 0, { actualTokens: 250_000_000, day: "2026-12-08" });
  const decision = ledger.preflight("luban", 0, { estimatedTokens: 100_000_000, day: "2026-12-08" });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reasonCode, "TOKEN_BUDGET_EXCEEDED");
  assert.equal(decision.remainingTokens, 50_000_000);
});

test("budget: record tracks tokens alongside usd", () => {
  const root = tempDir();
  const ledger = new BudgetLedger(root, 0, 0, {}, 3, 3_000_000_000, 0, {});
  ledger.record("luban", 0, { actualTokens: 120_000_000, day: "2026-12-08" });
  ledger.record("judge", 0, { actualTokens: 30_000_000, verification: true, day: "2026-12-08" });
  const snapshot = ledger.snapshot({ day: "2026-12-08" });
  assert.equal(snapshot.fleet_tokens, 150_000_000);
  assert.equal(snapshot.agents_tokens.luban, 120_000_000);
  assert.equal(snapshot.verification_tokens, 30_000_000);
});

test("budget: fromFleet parses token caps from fleet.yaml", () => {
  const ledger = BudgetLedger.fromFleet();
  assert.equal(ledger.fleetDailyTokens, 3_000_000_000);
  assert.equal(ledger.costModel, "pangu-free");
  assert.equal(ledger.costUsdPerToken, 0);
  assert.ok(ledger.agentTokenCap("ningque") > 0);
});

// ── engine ────────────────────────────────────────────────────────────────

test("engine: createEngine returns deterministic or llm stub", () => {
  assert.ok(createEngine("deterministic") instanceof DeterministicEngine);
  const llm = createEngine("llm");
  assert.ok(llm instanceof LLMEngine);
  assert.equal(llm.evaluate({}).verdict, "FAIL");
  assert.equal(llm.evaluate({}).reason_code, "LLM_UNAVAILABLE");
});

test("engine: deterministic engine evaluates criteria against evidence", () => {
  const engine = new DeterministicEngine();
  const req = {
    acceptance: ["ci_green", "diff_is_small_and_justified"],
    evidence: [{ name: "ci.log", kind: "ci", summary: "all green" }],
    diff: "+++ b/src/x.js\n@@\n+foo",
  };
  const result = engine.evaluate(req);
  assert.equal(result.verdict, "PASS");
  assert.equal(result.checkedCriteria, 2);
  assert.equal(result.passedCriteria, 2);
});

test("engine: constraint_plane_untouched fails when the diff touches the plane", () => {
  const engine = new DeterministicEngine();
  const req = {
    acceptance: ["constraint_plane_untouched"],
    evidence: [{ name: "x", hash: "h", summary: "s" }],
    diff: "+++ b/opencode.jsonc\n@@\n+edit",
  };
  const result = engine.evaluate(req);
  assert.equal(result.verdict, "FAIL");
  assert.equal(result.passedCriteria, 0);
});

// ── judge ─────────────────────────────────────────────────────────────────

test("judge: author == judge fails closed", () => {
  const req = new JudgeRequest({
    runId: "r1", authorId: "a", judgeId: "a", authorFamily: "x", judgeFamily: "y",
    commitSha: "s", diff: "", evidence: [{ hash: "h" }], acceptance: ["c"],
  });
  const verdict = judge(req, { ledger: fakeLedger(), writeLedger: false });
  assert.equal(verdict.verdict, "FAIL");
  assert.equal(verdict.reason_code, "JUDGE_IS_AUTHOR");
});

test("judge: empty evidence fails", () => {
  const req = new JudgeRequest({
    runId: "r1", authorId: "a", judgeId: "b", commitSha: "s", evidence: [], acceptance: ["c"],
  });
  const verdict = judge(req, { ledger: fakeLedger(), writeLedger: false });
  assert.equal(verdict.verdict, "FAIL");
  assert.equal(verdict.reason_code, "EVIDENCE_EMPTY");
});

test("judge: same family marks degraded independence", () => {
  const req = new JudgeRequest({
    runId: "r1", authorId: "a", judgeId: "b", authorFamily: "DeepSeek", judgeFamily: "deepseek",
    commitSha: "s", diff: "", evidence: [{ hash: "h" }], acceptance: ["c"],
  });
  const engine = {
    evaluate: () => ({ verdict: "PASS", score: 10, checkedCriteria: 1, passedCriteria: 1, findings: [], notes: [], reasonCode: "" }),
  };
  const verdict = judge(req, { engine, ledger: fakeLedger(), writeLedger: false });
  assert.equal(verdict.verdict, "PASS");
  assert.equal(verdict.degraded_independence, true);
});

test("judge: engine exception fails closed", () => {
  const req = new JudgeRequest({
    runId: "r1", authorId: "a", judgeId: "b", authorFamily: "x", judgeFamily: "y",
    commitSha: "s", diff: "", evidence: [{ hash: "h" }], acceptance: ["c"],
  });
  const engine = {
    evaluate: () => {
      throw new Error("boom");
    },
  };
  const verdict = judge(req, { engine, ledger: fakeLedger(), writeLedger: false });
  assert.equal(verdict.verdict, "FAIL");
  assert.match(verdict.reason_code, /^JUDGE_UNAVAILABLE/);
});

test("judge: swarm requires all lanes PASS and no degradation", () => {
  const req = new JudgeRequest({
    runId: "r1", authorId: "a", judgeId: "b", authorFamily: "x", judgeFamily: "y",
    commitSha: "sha", diff: "", evidence: [{ hash: "h" }], acceptance: ["c"],
  });
  const passEngine = {
    evaluate: () => ({ verdict: "PASS", score: 10, checkedCriteria: 1, passedCriteria: 1, findings: [], notes: [], reasonCode: "" }),
  };
  const failEngine = {
    evaluate: () => ({ verdict: "FAIL", score: 0, checkedCriteria: 1, passedCriteria: 0, findings: [], notes: [], reasonCode: "JUDGE_FAILED" }),
  };
  const swarm = judgeSwarm(req, { engines: [passEngine, passEngine], engineFamilies: ["f1", "f2"], ledger: fakeLedger(), writeLedger: false });
  assert.equal(swarm.verdict, "PASS");
  assert.equal(swarm.swarm_size, 2);
  const swarmFail = judgeSwarm(req, { engines: [passEngine, failEngine], engineFamilies: ["f1", "f2"], ledger: fakeLedger(), writeLedger: false });
  assert.equal(swarmFail.verdict, "FAIL");
  assert.equal(swarmFail.reason_code, "SWARM_VERIFIER_FAILED");
});

test("judge: isStale detects a different commit", () => {
  const receipt = { metadata: { commit_sha: "abc" } };
  assert.equal(isStale(receipt, "abc"), false);
  assert.equal(isStale(receipt, "def"), true);
  assert.equal(isStale({ metadata: {} }, "def"), false);
});

// ── demand ────────────────────────────────────────────────────────────────

test("demand: backlog gate blocks a new writer", () => {
  const prs = [1, 2, 3].map((n) => ({ branch: `auto/pr-${n}`, number: n, age_hours: 1 }));
  const result = evaluate(prs, { wipCount: 0 });
  assert.equal(result.writer_allowed, false);
  assert.equal(result.reason_code, "BACKLOG_GATE");
  assert.equal(result.backlog, 3);
});

test("demand: wip limit blocks a new writer", () => {
  const result = evaluate([], { wipCount: 11, maxWip: 10 });
  assert.equal(result.writer_allowed, false);
  assert.equal(result.reason_code, "WIP_LIMIT");
});

test("demand: within limits allows a writer", () => {
  const prs = [{ branch: "auto/pr-1", number: 1, age_hours: 1 }];
  const result = evaluate(prs, { wipCount: 5 });
  assert.equal(result.writer_allowed, true);
  assert.equal(result.reason_code, "ALLOWED");
});

test("demand: triage closes stale PRs and reviews fresh ones", () => {
  const prs = [
    { branch: "auto/old", number: 1, age_hours: 73 },
    { branch: "auto/new", number: 2, age_hours: 10 },
    { branch: "manual/pr", number: 3, age_hours: 100 },
  ];
  const actions = triageActions(prs, { staleHours: 72 });
  assert.equal(actions.length, 2);
  assert.equal(actions[0].action, "close");
  assert.equal(actions[1].action, "review");
});

// ── queue ─────────────────────────────────────────────────────────────────

test("queue: parseYaml handles nested mappings, sequences, and flow lists", () => {
  const text = [
    "version: 1",
    "policy:",
    "  default_role: luban",
    "  allowed_risk: [low]",
    "  no_merge: true",
    "tasks:",
    "  - id: OL-1-001",
    "    title: 审计：八类构件",
    "    role: luban",
    "    paths:",
    "      - docs/x.md",
    "    acceptance:",
    "      - 逐类给出缺口",
    "      - 不改生产代码",
    "",
  ].join("\n");
  const data = parseYaml(text);
  assert.equal(data.version, 1);
  assert.equal(data.policy.default_role, "luban");
  assert.deepEqual(data.policy.allowed_risk, ["low"]);
  assert.equal(data.policy.no_merge, true);
  assert.equal(data.tasks[0].id, "OL-1-001");
  assert.equal(data.tasks[0].title, "审计：八类构件");
  assert.deepEqual(data.tasks[0].paths, ["docs/x.md"]);
  assert.deepEqual(data.tasks[0].acceptance, ["逐类给出缺口", "不改生产代码"]);
});

test("queue: addTask validates role, title, and acceptance", () => {
  const root = tempDir();
  const queuePath = join(root, "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }, { id: "moke", name: "墨客" }] };
  assert.throws(() => addTask({ title: "t", role: "nobody", accepts: ["a"], path: queuePath, fleet }), /invalid role/);
  assert.throws(() => addTask({ title: "", role: "luban", accepts: ["a"], path: queuePath, fleet }), /title must not be empty/);
  assert.throws(() => addTask({ title: "t", role: "luban", accepts: [], path: queuePath, fleet }), /acceptance/);

  const result = addTask({ title: "Fix the thing", role: "luban", paths: ["src/x.js"], accepts: ["tests pass"], path: queuePath, fleet });
  assert.equal(result.written, true);
  assert.equal(result.role, "luban");
  assert.equal(result.name, "鲁班");

  const tasks = listTasks(queuePath);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].title, "Fix the thing");
  assert.equal(tasks[0].role, "luban");
  assert.equal(tasks[0].status, "todo");
  assert.deepEqual(tasks[0].acceptance, ["tests pass"]);
  assert.equal(policy(queuePath).default_role, "luban");
  assert.equal(summaryRows(queuePath).length, 1);
});

test("queue: roleMap resolves id and name", () => {
  const fleet = { roles: [{ id: "luban", name: "鲁班" }, { id: "moke", name: "墨客" }] };
  const map = roleMap(fleet);
  assert.equal(map.luban.name, "鲁班");
  assert.equal(map["墨客"].id, "moke");
});

test("queue: loadQueue reads YAML and JSON", () => {
  const root = tempDir();
  const yamlPath = join(root, "q.yaml");
  writeFileSync(
    yamlPath,
    "version: 1\npolicy:\n  default_role: luban\ntasks:\n  - id: OL-1-001\n    title: hi\n    role: luban\n    status: todo\n    acceptance:\n      - tests pass\n",
  );
  const data = loadQueue(yamlPath);
  assert.equal(data.version, 1);
  assert.equal(data.policy.default_role, "luban");
  assert.equal(data.tasks[0].id, "OL-1-001");
  assert.equal(data.tasks[0].acceptance[0], "tests pass");

  const jsonPath = join(root, "q.json");
  writeFileSync(jsonPath, JSON.stringify({ version: 1, tasks: [{ id: "OL-2-001", title: "yo" }] }));
  assert.equal(loadQueue(jsonPath).tasks[0].id, "OL-2-001");
});

// ── report ────────────────────────────────────────────────────────────────

test("report: collectHitl finds HITL verdicts", () => {
  const root = tempDir();
  const runsDir = join(root, ".fleet", "runs");
  mkdirSync(join(runsDir, "run-a"), { recursive: true });
  writeFileSync(
    join(runsDir, "run-a", "verdict.json"),
    JSON.stringify({ verdict: "FAIL", reason_code: "JUDGE_IS_AUTHOR", findings: [{ severity: "blocker", finding: "x" }], author_id: "a", judge_id: "a", commit_sha: "abc123" }),
  );
  mkdirSync(join(runsDir, "run-b"), { recursive: true });
  writeFileSync(
    join(runsDir, "run-b", "verdict.json"),
    JSON.stringify({ verdict: "PASS", reason_code: "", findings: [], author_id: "a", judge_id: "b", commit_sha: "def" }),
  );
  const items = collectHitl(root);
  assert.equal(items.length, 1);
  assert.equal(items[0].run, "run-a");
  assert.equal(items[0].reason_code, "JUDGE_IS_AUTHOR");
});

test("report: collectHitl skips incomplete runs without verdict.json", () => {
  const root = tempDir();
  const runsDir = join(root, ".fleet", "runs");
  mkdirSync(join(runsDir, "run-incomplete"), { recursive: true }); // no verdict.json yet
  mkdirSync(join(runsDir, "run-hitl"), { recursive: true });
  writeFileSync(
    join(runsDir, "run-hitl", "verdict.json"),
    JSON.stringify({ verdict: "FAIL", reason_code: "EVIDENCE_EMPTY", findings: [{ severity: "blocker", finding: "x" }], author_id: "a", judge_id: "b", commit_sha: "abc" }),
  );
  let items;
  assert.doesNotThrow(() => {
    items = collectHitl(root);
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].run, "run-hitl");
});

test("report: collectSpend reads the budget ledger", () => {
  const root = tempDir();
  const ledger = new BudgetLedger(join(root, ".fleet", "budget"), 10, 2, {}, 3);
  ledger.record("luban", 4, { day: "2026-12-08" });
  ledger.record("judge", 1, { verification: true, day: "2026-12-08" });
  const spend = collectSpend(root, "2026-12-08");
  assert.equal(spend.fleet_usd, 5);
  assert.equal(spend.verification_usd, 1);
  assert.equal(spend.verification_share, 0.2);
});

test("report: renderMarkdown includes the human queue and spend", () => {
  const report = {
    generated_at: "2026-12-08 09:00",
    day: "2026-12-08",
    hitl: [{ run: "run-a", verdict: "FAIL", reason_code: "JUDGE_IS_AUTHOR", author: "a", judge: "a", commit_sha: "abc123" }],
    spend: { fleet_usd: 4, fleet_cap_usd: 10, verification_usd: 1, verification_share: 0.2, verification_target: 0.2, top_agents: [["luban", 4]] },
    demand: { status: "OK", writer_allowed: false, reason_code: "BACKLOG_GATE", backlog: 3 },
  };
  const md = renderMarkdown(report);
  assert.match(md, /run-a/);
  assert.match(md, /JUDGE_IS_AUTHOR/);
  assert.match(md, /\$4\.00/);
  assert.match(md, /BACKLOG_GATE/);
});

test("report: writeReport writes latest.md and daily/<day>.md", () => {
  const root = tempDir();
  const outDir = join(root, ".fleet");
  const report = {
    generated_at: "2026-12-08 09:00",
    day: "2026-12-08",
    hitl: [],
    spend: { fleet_usd: 0, fleet_cap_usd: 10, verification_usd: 0, verification_share: 0, verification_target: 0.2, top_agents: [] },
    demand: { status: "UNKNOWN", reason: "gh not found", backlog: null },
  };
  const latest = writeReport(report, outDir);
  assert.equal(latest, join(outDir, "latest.md"));
  assert.ok(readFileSync(latest, "utf8").includes("Fleet Daily Report"));
  assert.ok(readFileSync(join(outDir, "daily", "2026-12-08.md"), "utf8").includes("Fleet Daily Report"));
});

// ── optimize ──────────────────────────────────────────────────────────────

test("optimize: planSeeds only RED/YELLOW axes and is idempotent by source", () => {
  const axes = {
    domain: "public_safety",
    axes: [
      { id: "language", name: "表达力", status: "RED", owner_role: "ningque", seed: { title: "audit language", paths: ["docs/x.md"], acceptance: ["gap list"] } },
      { id: "engine", name: "引擎", status: "YELLOW", owner_role: "ningque", seed: { title: "audit engine", paths: [], acceptance: ["baseline"] } },
      { id: "delivery", name: "交付", status: "GREEN", owner_role: "huashi", seed: { title: "audit delivery", paths: [], acceptance: ["x"] } },
    ],
  };
  const seeds = planSeeds(axes, [], { maxSeed: 2 });
  assert.equal(seeds.length, 2);
  assert.equal(seeds[0].axis, "language");
  assert.equal(seeds[0].source, "fleet-optimize:language");
  assert.equal(seeds[1].axis, "engine");

  const existing = [{ source: "fleet-optimize:language" }];
  const after = planSeeds(axes, existing, { maxSeed: 2 });
  assert.equal(after.length, 1);
  assert.equal(after[0].axis, "engine");
});

test("optimize: coverage reports queued axes", () => {
  const axes = { axes: [{ id: "language", name: "L", status: "RED", owner_role: "r" }] };
  const rows = coverage(axes, [{ source: "fleet-optimize:language" }]);
  assert.equal(rows[0].queued, true);
  assert.equal(rows[0].status, "RED");
});

test("optimize: loadAxes reads YAML and JSON", () => {
  const root = tempDir();
  const yamlPath = join(root, "axes.yaml");
  writeFileSync(
    yamlPath,
    "domain: public_safety\nplatform: gotham-like\naxes:\n  - id: language\n    name: 表达力\n    status: RED\n    owner_role: ningque\n    seed:\n      title: audit\n      acceptance:\n        - gap list\n",
  );
  const axes = loadAxes(yamlPath);
  assert.equal(axes.domain, "public_safety");
  assert.equal(axes.axes[0].id, "language");
  assert.equal(axes.axes[0].seed.title, "audit");
  assert.deepEqual(axes.axes[0].seed.acceptance, ["gap list"]);
});

// ── fleet_judge tool wrapper (regression: evidence must be hashed objects) ──

test("fleet_judge tool: text evidence lines become hashed objects and can PASS", async () => {
  const { createFleetTools } = await import("../../fleet/tools.js");
  const dir = tempDir();
  const tools = createFleetTools({ directory: dir });
  const criteria = [
    "npm pack dry run ships assets and 689 files",
    "npm test passes 113",
    "npm run check is ok and deterministic",
    "load test packageRoot resolves and registers commands agents tools",
    "commit only three files and leaves gitignore untouched",
  ];
  const out = await tools.fleet_judge.execute({
    run_id: "install-chain-coherence-pr79",
    author_id: "luban",
    author_family: "pangu",
    judge_id: "panguan",
    judge_family: "pangu",
    commit_sha: "4908dea649953ec8fd9ef4f6ee4810138a422542",
    evidence: criteria.join("\n"),
    acceptance: criteria.join("\n"),
  });
  assert.match(out, /^verdict: PASS/m, `expected PASS, got: ${out}`);
  assert.doesNotMatch(out, /EVIDENCE_EMPTY/);
});
