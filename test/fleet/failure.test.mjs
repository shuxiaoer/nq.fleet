import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { classifyFailure, failureLine, shouldFeedback, FAILURE_OWNERS, FAILURE_SCOPES, FAILURE_RECOVERABILITY } from "../../fleet/failure.js";
import { newRun, appendFailure } from "../../fleet/ledger.js";
import { DeterministicEngine } from "../../fleet/engine.js";
import { JudgeRequest, judge, verdictIsBlocking } from "../../fleet/judge.js";
import { read_jsonl } from "../../fleet/journal.js";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "fleet-failure-"));
}

function fakeLedger() {
  return {
    emit(fields) {
      return { ...fields, id: "rcpt_x", hash: "abc123", prev_hash: "" };
    },
  };
}

test("failure: classifies owner x recoverability into a stable bucket", () => {
  assert.equal(classifyFailure({ owner: "backend", scope: "system", recoverability: "hard", reason: "schema drift" }).class, "backend_invariant");
  assert.equal(classifyFailure({ owner: "backend", scope: "order", recoverability: "recoverable" }).class, "backend_recoverable");
  assert.equal(classifyFailure({ owner: "cook_agent", scope: "stage", recoverability: "hard" }).class, "agent_start_unrecoverable");
  assert.equal(classifyFailure({ owner: "cook_agent", scope: "stage", recoverability: "recoverable" }).class, "agent_start_retryable");
  assert.equal(classifyFailure({ owner: "scheduler_agent", scope: "session", recoverability: "degrade" }).class, "agent_mistake");
});

test("failure: rejects an owner outside the taxonomy", () => {
  assert.throws(() => classifyFailure({ owner: "unknown", scope: "system", recoverability: "hard" }), /failure\.owner/);
  assert.equal(FAILURE_OWNERS.length, 4);
  assert.equal(FAILURE_SCOPES.length, 4);
  assert.equal(FAILURE_RECOVERABILITY.length, 3);
});

test("failure: line renders and agent mistakes are feedable", () => {
  const f = classifyFailure({ owner: "cook_agent", scope: "stage", recoverability: "recoverable", reason: "wrong path" });
  assert.equal(failureLine(f), "cook_agent/recoverable (stage): wrong path");
  assert.equal(shouldFeedback(f), true);
  const b = classifyFailure({ owner: "backend", scope: "system", recoverability: "hard", reason: "x" });
  assert.equal(shouldFeedback(b), false);
});

test("failure: appendFailure writes a typed action into actions.jsonl", () => {
  const root = tempDir();
  const runDir = newRun({ roleId: "luban", goal: "g", trigger: "manual", baseSha: "abc", root, runId: "run-f" });
  const typed = appendFailure(runDir, { owner: "scheduler_agent", scope: "order", recoverability: "degrade", reason: "bad plan" });
  assert.equal(typed.class, "agent_mistake");
  const rows = read_jsonl(join(runDir, "actions.jsonl"));
  const failureRow = rows.find((row) => row.action === "failure");
  assert.ok(failureRow, "failure action present");
  assert.equal(failureRow.owner, "scheduler_agent");
  assert.equal(failureRow.reason, "bad plan");
  assert.ok(failureRow.ts, "timestamp added");
});

test("judge: FAIL verdict blocks and PASS does not", () => {
  const req = new JudgeRequest({
    runId: "r1", authorId: "a", judgeId: "b", commitSha: "s",
    evidence: [{ name: "ci.log", hash: "h", kind: "ci", summary: "ci green" }],
    acceptance: ["ci_green"],
  });
  const failReq = new JudgeRequest({ runId: "r1", authorId: "a", judgeId: "a", commitSha: "s", evidence: [{ hash: "h" }], acceptance: ["ci_green"] });
  const fail = judge(failReq, { ledger: fakeLedger(), writeLedger: false });
  assert.equal(fail.verdict, "FAIL");
  assert.equal(verdictIsBlocking(fail), true);
  assert.equal(fail.blocking, true);

  const pass = judge(req, { engine: new DeterministicEngine(), ledger: fakeLedger(), writeLedger: false });
  assert.equal(pass.verdict, "PASS");
  assert.equal(verdictIsBlocking(pass), false);
});
