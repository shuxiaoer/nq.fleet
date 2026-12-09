// Fleet stall recovery — a task left "running" whose run died without a verdict
// is recovered by checking the disk: did the deliverable actually land, and does
// it pass acceptance? Mark-after-success: a task is marked done only when both
// are confirmed; a missing deliverable is re-queued (rerun); a deliverable that
// exists but is not yet confirmed is left for the next cycle (wait).
//
// Deterministic: the probes (exists, runner) are injectable so the decision is
// testable without touching the real filesystem.

import { existsSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { listTasks, setStatus } from "./queue.js";

function deliverableAbs(root, rel) {
  return resolve(root ?? ".", rel);
}

export function deliverableOnDisk(task, { root, exists } = {}) {
  const check = exists ?? existsSync;
  const missing = [];
  for (const rel of task?.paths ?? []) {
    const abs = deliverableAbs(root, rel);
    if (!check(abs)) missing.push(rel);
  }
  return { ok: missing.length === 0, missing };
}

function pathNonEmpty(abs) {
  const st = statSync(abs);
  if (st.isDirectory()) return readdirSync(abs).length > 0;
  return st.size > 0;
}

function defaultAcceptanceRunner(task, { root }) {
  const results = [];
  for (const rel of task?.paths ?? []) {
    const abs = deliverableAbs(root, rel);
    if (!existsSync(abs)) {
      results.push({ path: rel, ok: false, reason: "missing" });
      continue;
    }
    const ok = pathNonEmpty(abs);
    results.push({ path: rel, ok, reason: ok ? "present" : "empty" });
  }
  return results;
}

export function acceptancePasses(task, { root, runner } = {}) {
  const run = runner ?? defaultAcceptanceRunner;
  const raw = run(task, { root }) ?? [];
  const results = Array.isArray(raw) ? raw : [raw];
  const ok = results.length > 0 && results.every((r) => Boolean(r?.ok));
  return { ok, results };
}

export function recoverTask(task, { root, exists, runner } = {}) {
  const disk = deliverableOnDisk(task, { root, exists });
  const accept = acceptancePasses(task, { root, runner });
  if (disk.ok && accept.ok) {
    return { action: "done", reason: "deliverable + acceptance confirmed" };
  }
  if (!disk.ok) {
    return { action: "rerun", reason: `missing: ${disk.missing.join(", ")}` };
  }
  return { action: "wait", reason: "deliverable present, acceptance not confirmed" };
}

export function recoverQueue(path, { root, exists, runner } = {}) {
  const actions = [];
  for (const task of listTasks(path)) {
    if (String(task?.status ?? "") !== "running") continue;
    const decision = recoverTask(task, { root, exists, runner });
    if (decision.action === "done") setStatus(path, task.id, "done");
    else if (decision.action === "rerun") setStatus(path, task.id, "todo");
    actions.push({ id: task.id, action: decision.action, reason: decision.reason });
  }
  return actions;
}
