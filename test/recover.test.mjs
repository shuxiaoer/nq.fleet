import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { addTask, listTasks, setStatus, updateTask } from "../fleet/queue.js";
import { deliverableOnDisk, acceptancePasses, recoverTask, recoverQueue } from "../fleet/recover.js";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "fleet-recover-"));
}

// ── deliverableOnDisk ─────────────────────────────────────────────────────

test("recover: deliverableOnDisk ok when every path exists", () => {
  const root = tempDir();
  const abs = join(root, "out/report.md");
  mkdirSync(join(root, "out"), { recursive: true });
  writeFileSync(abs, "x");
  const result = deliverableOnDisk({ paths: ["out/report.md"] }, { root, exists: (p) => p === abs });
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing, []);
});

test("recover: deliverableOnDisk reports missing paths", () => {
  const root = tempDir();
  const result = deliverableOnDisk({ paths: ["out/a.md", "out/b.md"] }, { root, exists: (p) => p === resolve(root, "out/a.md") });
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, ["out/b.md"]);
});

// ── acceptancePasses ──────────────────────────────────────────────────────

test("recover: acceptancePasses default runner requires non-empty files", () => {
  const root = tempDir();
  mkdirSync(join(root, "out"), { recursive: true });
  writeFileSync(join(root, "out/report.md"), "content");
  writeFileSync(join(root, "out/empty.md"), "");
  const result = acceptancePasses({ paths: ["out/report.md", "out/empty.md"] }, { root });
  assert.equal(result.ok, false);
  assert.equal(result.results.find((r) => r.path === "out/report.md").ok, true);
  assert.equal(result.results.find((r) => r.path === "out/empty.md").ok, false);
});

test("recover: acceptancePasses uses an injected runner", () => {
  const result = acceptancePasses({ acceptance: ["tests pass"] }, { runner: (t) => [{ ok: t.acceptance.length > 0 }] });
  assert.equal(result.ok, true);
});

// ── recoverTask ───────────────────────────────────────────────────────────

test("recover: recoverTask marks done when deliverable + acceptance confirm", () => {
  const root = tempDir();
  const abs = join(root, "out/report.md");
  mkdirSync(join(root, "out"), { recursive: true });
  writeFileSync(abs, "content");
  const decision = recoverTask({ id: "OL-1", paths: ["out/report.md"] }, { root, exists: (p) => p === abs });
  assert.equal(decision.action, "done");
});

test("recover: recoverTask reruns when the deliverable is missing", () => {
  const root = tempDir();
  const decision = recoverTask({ id: "OL-2", paths: ["out/missing.md"] }, { root, exists: () => false });
  assert.equal(decision.action, "rerun");
  assert.match(decision.reason, /missing/);
});

test("recover: recoverTask waits when the deliverable exists but acceptance fails", () => {
  const root = tempDir();
  const abs = join(root, "out/empty.md");
  mkdirSync(join(root, "out"), { recursive: true });
  writeFileSync(abs, "");
  const decision = recoverTask({ id: "OL-3", paths: ["out/empty.md"] }, { root, exists: (p) => p === abs });
  assert.equal(decision.action, "wait");
});

// ── recoverQueue ──────────────────────────────────────────────────────────

test("recover: recoverQueue recovers running tasks and rewrites statuses", () => {
  const root = tempDir();
  const queuePath = join(root, "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  const added = addTask({ title: "Fix the thing", role: "luban", paths: ["out/report.md"], accepts: ["tests pass"], path: queuePath, fleet });
  setStatus(queuePath, added.id, "running");
  mkdirSync(join(root, "out"), { recursive: true });
  writeFileSync(join(root, "out/report.md"), "content");

  const actions = recoverQueue(queuePath, { root });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].id, added.id);
  assert.equal(actions[0].action, "done");
  assert.equal(listTasks(queuePath).find((t) => t.id === added.id).status, "done");
});

test("recover: recoverQueue re-queues a running task whose deliverable is missing", () => {
  const root = tempDir();
  const queuePath = join(root, "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  const added = addTask({ title: "Fix", role: "luban", paths: ["out/missing.md"], accepts: ["tests pass"], path: queuePath, fleet });
  setStatus(queuePath, added.id, "running");

  const actions = recoverQueue(queuePath, { root, exists: () => false });
  assert.equal(actions[0].action, "rerun");
  assert.equal(listTasks(queuePath).find((t) => t.id === added.id).status, "todo");
});

// ── queue setStatus / updateTask round-trip ───────────────────────────────

test("queue: setStatus round-trips in YAML", () => {
  const root = tempDir();
  const queuePath = join(root, "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  const added = addTask({ title: "Fix the thing", role: "luban", paths: ["src/x.js"], accepts: ["tests pass"], path: queuePath, fleet });

  setStatus(queuePath, added.id, "running");
  assert.equal(listTasks(queuePath).find((t) => t.id === added.id).status, "running");

  setStatus(queuePath, added.id, "done");
  const tasks = listTasks(queuePath);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].status, "done");
  assert.equal(tasks[0].title, "Fix the thing");
  assert.equal(tasks[0].role, "luban");
  assert.deepEqual(tasks[0].paths, ["src/x.js"]);
  assert.deepEqual(tasks[0].acceptance, ["tests pass"]);
});

test("queue: setStatus round-trips in JSON", () => {
  const root = tempDir();
  const queuePath = join(root, "overnight-queue.json");
  writeFileSync(queuePath, JSON.stringify({ version: 1, tasks: [{ id: "OL-1", title: "T", role: "luban", status: "running", acceptance: ["a"] }] }));
  setStatus(queuePath, "OL-1", "done");
  assert.equal(listTasks(queuePath)[0].status, "done");
});

test("queue: setStatus rejects an invalid status", () => {
  const root = tempDir();
  const queuePath = join(root, "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  const added = addTask({ title: "t", role: "luban", accepts: ["a"], path: queuePath, fleet });
  assert.throws(() => setStatus(queuePath, added.id, "paused"), /invalid status/);
});

test("queue: updateTask patches a task and preserves the rest", () => {
  const root = tempDir();
  const queuePath = join(root, "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }, { id: "moke", name: "墨客" }] };
  const a = addTask({ title: "A", role: "luban", accepts: ["a1"], path: queuePath, fleet });
  const b = addTask({ title: "B", role: "moke", accepts: ["b1"], path: queuePath, fleet });

  const updated = updateTask(queuePath, a.id, { risk: "high", note: "x" });
  assert.equal(updated.risk, "high");
  assert.equal(updated.note, "x");

  const tasks = listTasks(queuePath);
  assert.equal(tasks.length, 2);
  assert.equal(tasks.find((t) => t.id === a.id).note, "x");
  assert.equal(tasks.find((t) => t.id === b.id).title, "B");
});
