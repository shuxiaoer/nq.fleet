import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  newRun,
  writePlan,
  appendAction,
  recordEvidence,
  writeVerdict,
  writeCost,
  writeCheckpoint,
  loadCheckpoint,
  resumeRun,
  checkComplete,
} from "../fleet/ledger.js";
import { read_jsonl } from "../fleet/journal.js";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "fleet-checkpoint-"));
}

function makeRun(root, runId, steps) {
  const runDir = newRun({ roleId: "luban", goal: "g", trigger: "t", baseSha: "s", root, runId });
  writePlan(runDir, steps);
  return runDir;
}

// ── writeCheckpoint ───────────────────────────────────────────────────────

test("checkpoint: writeCheckpoint writes checkpoint.json and appends an action", () => {
  const root = tempDir();
  const runDir = makeRun(root, "run-1", [{ id: "s1", text: "first", done: false }]);

  const target = writeCheckpoint(runDir, { wave: 1, status: "done", artifacts: ["evidence/a.txt"] });
  assert.equal(target, join(runDir, "checkpoint.json"));

  const saved = JSON.parse(readFileSync(target, "utf8"));
  assert.equal(saved.wave, 1);
  assert.equal(saved.status, "done");
  assert.deepEqual(saved.artifacts, ["evidence/a.txt"]);
  assert.ok(saved.ts, "checkpoint has a timestamp");

  const actions = read_jsonl(join(runDir, "actions.jsonl"));
  const last = actions[actions.length - 1];
  assert.equal(last.action, "checkpoint");
  assert.equal(last.wave, 1);
  assert.equal(last.status, "done");
  assert.deepEqual(last.artifacts, ["evidence/a.txt"]);
  assert.equal(last.ts, saved.ts, "action ts matches checkpoint ts");
});

test("checkpoint: writeCheckpoint validates wave, status, and artifacts", () => {
  const root = tempDir();
  const runDir = makeRun(root, "run-2", [{ text: "step", done: false }]);
  assert.throws(() => writeCheckpoint(runDir, { status: "done", artifacts: [] }), /wave/);
  assert.throws(() => writeCheckpoint(runDir, { wave: 1, artifacts: [] }), /status/);
  assert.throws(() => writeCheckpoint(runDir, { wave: 1, status: "done", artifacts: "x" }), /artifacts/);
});

// ── loadCheckpoint ────────────────────────────────────────────────────────

test("checkpoint: loadCheckpoint round-trips and returns null when absent", () => {
  const root = tempDir();
  const runDir = makeRun(root, "run-3", [{ text: "only", done: false }]);

  assert.equal(loadCheckpoint(runDir), null, "no checkpoint yet");

  writeCheckpoint(runDir, { wave: 1, status: "running", artifacts: [] });
  const loaded = loadCheckpoint(runDir);
  assert.equal(loaded.wave, 1);
  assert.equal(loaded.status, "running");
  assert.deepEqual(loaded.artifacts, []);
  assert.ok(loaded.ts);
});

// ── resumeRun ─────────────────────────────────────────────────────────────

test("checkpoint: resumeRun derives the next wave from checkpoint + plan", () => {
  const root = tempDir();
  const steps = [
    { id: "s1", text: "first", done: true },
    { id: "s2", text: "second", done: false },
    { id: "s3", text: "third", done: false },
  ];
  const runDir = makeRun(root, "run-4", steps);

  // No checkpoint -> first undone step (step 1 is done, so step 2).
  assert.equal(resumeRun(runDir).next, 2);

  // Checkpoint wave 1 done -> first undone after it is step 2.
  writeCheckpoint(runDir, { wave: 1, status: "done", artifacts: [] });
  assert.equal(resumeRun(runDir).next, 2);

  // Checkpoint wave 2 running -> retry wave 2.
  writeCheckpoint(runDir, { wave: 2, status: "running", artifacts: [] });
  assert.equal(resumeRun(runDir).next, 2);

  // Checkpoint wave 2 done -> first undone after it is step 3.
  writeCheckpoint(runDir, { wave: 2, status: "done", artifacts: [] });
  assert.equal(resumeRun(runDir).next, 3);

  // Every step done -> nothing left to run.
  writePlan(runDir, steps.map((step) => ({ ...step, done: true })));
  writeCheckpoint(runDir, { wave: 3, status: "done", artifacts: [] });
  const done = resumeRun(runDir);
  assert.equal(done.next, null);
  assert.equal(done.wave, 3);
  assert.equal(done.status, "done");
  assert.deepEqual(done.artifacts, []);
});

// ── checkComplete unaffected ──────────────────────────────────────────────

test("checkpoint: checkComplete ignores checkpoint.json", () => {
  const root = tempDir();
  const runDir = makeRun(root, "run-5", [{ text: "step", done: true }]);
  appendAction(runDir, { action: "edit", file: "src/x.js" });
  recordEvidence(runDir, "out.txt", "ok");
  writeVerdict(runDir, { verdict: "PASS", findings: [] });
  writeCost(runDir, { usd: 1 });
  writeCheckpoint(runDir, { wave: 1, status: "done", artifacts: [] });

  const result = checkComplete(runDir);
  assert.equal(result.complete, true);
  assert.deepEqual(result.missing, []);
});

test("checkpoint: a checkpoint does not satisfy a missing required file", () => {
  const root = tempDir();
  const runDir = makeRun(root, "run-6", [{ text: "step", done: true }]);
  recordEvidence(runDir, "out.txt", "ok");
  writeCost(runDir, { usd: 0 });
  writeCheckpoint(runDir, { wave: 1, status: "done", artifacts: [] });

  const result = checkComplete(runDir);
  assert.equal(result.complete, false);
  assert.ok(result.missing.includes("verdict.json"));
  assert.ok(!result.missing.includes("checkpoint.json"));
});
