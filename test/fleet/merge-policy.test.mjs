import test from "node:test";
import assert from "node:assert/strict";

import {
  classifyPr,
  decideMerge,
  rollbackPlan,
  capacity,
} from "../../fleet/merge-policy.js";
import { evaluate, triageActions } from "../../fleet/demand.js";

function docPr(files = ["docs/readme.md"]) {
  return { number: 1, repo: "r", title: "docs", body: "", files, commitSha: "abc123" };
}

function passEvidence(overrides = {}) {
  return {
    verdict: "PASS",
    authorFamily: "pangu",
    judgeFamily: "anthropic",
    ciOk: true,
    evidenceIndex: true,
    hasSecrets: false,
    ...overrides,
  };
}

// ── classifyPr ─────────────────────────────────────────────────────────────

test("classifyPr: all docs classify as class A doc", () => {
  const result = classifyPr(docPr(["README.md", "docs/guide.md", "LICENSE"]));
  assert.equal(result.cls, "A");
  assert.equal(result.klass, "doc");
  assert.ok(result.reasons.length > 0);
});

test("classifyPr: all tests classify as class A test", () => {
  const result = classifyPr(docPr(["test/x.test.mjs", "__tests__/y.ts"]));
  assert.equal(result.cls, "A");
  assert.equal(result.klass, "test");
});

test("classifyPr: all lockfiles classify as class A dep", () => {
  const result = classifyPr(docPr(["package-lock.json", "yarn.lock"]));
  assert.equal(result.cls, "A");
  assert.equal(result.klass, "dep");
});

test("classifyPr: [risk:refactor] within maxLines classifies as class B refactor", () => {
  const pr = { ...docPr(["src/x.js"]), title: "refactor [risk:refactor]", body: "", linesChanged: 100 };
  const result = classifyPr(pr);
  assert.equal(result.cls, "B");
  assert.equal(result.klass, "refactor");
});

test("classifyPr: sensitive auth path classifies as class C security", () => {
  const result = classifyPr(docPr(["src/auth/login.ts"]));
  assert.equal(result.cls, "C");
  assert.equal(result.klass, "security");
});

test("classifyPr: migration path classifies as class C data", () => {
  const result = classifyPr(docPr(["db/migrations/001.sql"]));
  assert.equal(result.cls, "C");
  assert.equal(result.klass, "data");
});

test("classifyPr: ordinary source classifies as class C feature", () => {
  const result = classifyPr(docPr(["src/component.tsx"]));
  assert.equal(result.cls, "C");
  assert.equal(result.klass, "feature");
});

// ── decideMerge BLOCK gates ────────────────────────────────────────────────

test("decideMerge: BLOCK when verdict is missing", () => {
  const out = decideMerge(docPr(["docs/x.md"]), { verdict: null }, {});
  assert.equal(out.decision, "BLOCK");
  assert.ok(out.reasons.some((r) => r.includes("verdict missing")));
});

test("decideMerge: BLOCK when verdict is not PASS", () => {
  const out = decideMerge(docPr(["docs/x.md"]), passEvidence({ verdict: "FAIL" }), {});
  assert.equal(out.decision, "BLOCK");
  assert.ok(out.reasons.some((r) => r.includes("not PASS")));
});

test("decideMerge: BLOCK when ciOk is false", () => {
  const out = decideMerge(docPr(["docs/x.md"]), passEvidence({ ciOk: false }), {});
  assert.equal(out.decision, "BLOCK");
  assert.ok(out.reasons.some((r) => r.includes("CI")));
});

test("decideMerge: BLOCK when evidenceIndex is false", () => {
  const out = decideMerge(docPr(["docs/x.md"]), passEvidence({ evidenceIndex: false }), {});
  assert.equal(out.decision, "BLOCK");
  assert.ok(out.reasons.some((r) => r.includes("evidence index")));
});

test("decideMerge: BLOCK when secrets are detected", () => {
  const out = decideMerge(docPr(["docs/x.md"]), passEvidence({ hasSecrets: true }), {});
  assert.equal(out.decision, "BLOCK");
  assert.ok(out.reasons.some((r) => r.includes("secret")));
});

test("decideMerge: BLOCK when judge independence is not satisfied", () => {
  const sameFamily = decideMerge(docPr(["docs/x.md"]), passEvidence({ authorFamily: "deepseek", judgeFamily: "deepseek" }), {});
  assert.equal(sameFamily.decision, "BLOCK");

  const missingJudge = decideMerge(docPr(["docs/x.md"]), passEvidence({ judgeFamily: "" }), {});
  assert.equal(missingJudge.decision, "BLOCK");

  const degraded = decideMerge(docPr(["docs/x.md"]), passEvidence({ degraded: true }), {});
  assert.equal(degraded.decision, "BLOCK");
});

test("decideMerge: independence check is skipped when requireJudgeIndependence is false", () => {
  const out = decideMerge(
    docPr(["docs/x.md"]),
    passEvidence({ authorFamily: "deepseek", judgeFamily: "deepseek" }),
    { requireJudgeIndependence: false },
  );
  assert.notEqual(out.decision, "BLOCK");
});

// ── decideMerge auto / hold / rollback ─────────────────────────────────────

test("decideMerge: doc class A auto-merges", () => {
  const out = decideMerge(docPr(["docs/x.md"]), passEvidence(), {});
  assert.equal(out.decision, "ALLOW_AUTO");
  assert.equal(out.cls, "A");
  assert.equal(out.klass, "doc");
});

test("decideMerge: refactor class B holds by default", () => {
  const pr = { ...docPr(["src/x.js"]), title: "[risk:refactor]", linesChanged: 100 };
  const out = decideMerge(pr, passEvidence(), {});
  assert.equal(out.decision, "HOLD_HUMAN");
  assert.equal(out.cls, "B");
});

test("decideMerge: refactor auto-merges with cfg.bAuto=auto", () => {
  const pr = { ...docPr(["src/x.js"]), title: "[risk:refactor]", linesChanged: 100 };
  const out = decideMerge(pr, passEvidence(), { bAuto: "auto" });
  assert.equal(out.decision, "ALLOW_AUTO");
});

test("decideMerge: class C feature holds", () => {
  const out = decideMerge(docPr(["src/component.tsx"]), passEvidence(), {});
  assert.equal(out.decision, "HOLD_HUMAN");
  assert.equal(out.cls, "C");
});

test("decideMerge: linesChanged over maxLines holds even for class A", () => {
  const out = decideMerge(docPr(["docs/x.md"]), passEvidence({ linesChanged: 500 }), { maxLines: 400 });
  assert.equal(out.decision, "HOLD_HUMAN");
});

test("decideMerge: autoMergeClasses can promote feature but never data/security", () => {
  const feature = decideMerge(docPr(["src/component.tsx"]), passEvidence(), { autoMergeClasses: ["feature"] });
  assert.equal(feature.decision, "ALLOW_AUTO");

  const data = decideMerge(docPr(["db/migrations/001.sql"]), passEvidence(), { autoMergeClasses: ["data"] });
  assert.equal(data.decision, "HOLD_HUMAN");

  const security = decideMerge(docPr(["src/auth/login.ts"]), passEvidence(), { autoMergeClasses: ["security"] });
  assert.equal(security.decision, "HOLD_HUMAN");
});

test("decideMerge: rollback carries the revert command when a sha is present", () => {
  const out = decideMerge(docPr(["docs/x.md"]), passEvidence(), {});
  assert.deepEqual(out.rollback, { command: "git revert --no-edit abc123" });
});

test("decideMerge: rollback is null without a sha", () => {
  const pr = { ...docPr(["docs/x.md"]), commitSha: undefined };
  const out = decideMerge(pr, passEvidence(), {});
  assert.equal(out.rollback, null);
});

// ── rollbackPlan ───────────────────────────────────────────────────────────

test("rollbackPlan: returns the revert command with a sha", () => {
  const plan = rollbackPlan({ commitSha: "def456" }, "def456");
  assert.deepEqual(plan, { ok: true, command: "git revert --no-edit def456", notes: "" });
});

test("rollbackPlan: fails without a sha", () => {
  const plan = rollbackPlan({}, "");
  assert.deepEqual(plan, { ok: false, command: "", notes: "missing commit sha" });
});

// ── capacity ───────────────────────────────────────────────────────────────

test("capacity: measures maxAutoPrs from wipTarget and cycleHours", () => {
  assert.equal(capacity({ cycleHours: 12, wipTarget: 48 }).maxAutoPrs, 4);
  assert.equal(capacity({ cycleHours: 24, wipTarget: 48 }).maxAutoPrs, 2);
  assert.equal(capacity({ cycleHours: 12, wipTarget: 96 }).maxAutoPrs, 8);
});

test("capacity: floors maxAutoPrs at 1 and cycleHours at 0.5", () => {
  assert.equal(capacity({ cycleHours: 100, wipTarget: 48 }).maxAutoPrs, 1);
  assert.equal(capacity({ cycleHours: 0, wipTarget: 48 }).maxAutoPrs, 96);
  assert.equal(capacity({ cycleHours: 12, wipTarget: 0 }).maxAutoPrs, 1);
});

test("capacity: defaults to cycleHours 12 and wipTarget 48", () => {
  const result = capacity({});
  assert.equal(result.maxAutoPrs, 4);
  assert.equal(result.cycleHours, 12);
  assert.equal(result.wipTarget, 48);
  assert.equal(result.autoOpen, 0);
});

// ── demand.evaluate integration ────────────────────────────────────────────

test("demand: evaluate default is unchanged without capacityCfg", () => {
  const prs = [{ branch: "auto/p-1", number: 1, age_hours: 1 }];
  const result = evaluate(prs);
  assert.equal(result.max_auto_prs, 2);
  assert.equal(result.writer_allowed, true);
  assert.ok(!("capacity_used" in result));
});

test("demand: evaluate applies capacityCfg and reports capacity_used", () => {
  const prs = [1, 2, 3, 4, 5].map((n) => ({ branch: `auto/p-${n}`, number: n, age_hours: 1 }));
  const result = evaluate(prs, { capacityCfg: { cycleHours: 12, wipTarget: 48 } });
  assert.equal(result.max_auto_prs, 4);
  assert.equal(result.capacity_used, 4);
  assert.equal(result.writer_allowed, false);
  assert.equal(result.reason_code, "BACKLOG_GATE");
});

test("demand: triageActions behavior is unchanged", () => {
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
