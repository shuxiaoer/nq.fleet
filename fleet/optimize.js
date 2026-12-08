// Fleet optimizer — five-axis gaps -> overnight queue auto-fill (deterministic,
// zero LLM).
//
// Responsibilities (W5 · autonomous optimization aimer):
// - read .fleet/axes/ontology-axes.yaml (rules as data);
// - for RED/YELLOW axes not yet queued, generate low-risk audit tasks and feed
//   them to the existing queue.addTask;
// - idempotent by source=fleet-optimize:<axis>;
// - at most --max per round (default 2); never edits production code, never merges.
//
// Semantics ported from the ontonexus Python fleet_optimize.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fleetRoot } from "./paths.js";
import { parseYaml, listTasks, addTask } from "./queue.js";

const SEEDABLE = new Set(["RED", "YELLOW"]);
const VALID_STATUS = new Set(["GREEN", "YELLOW", "RED", "UNKNOWN"]);

function defaultAxesPath() {
  return join(fleetRoot(), "axes", "ontology-axes.yaml");
}

function parseAxesText(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  try {
    return parseYaml(text) ?? {};
  } catch {
    return {};
  }
}

export function loadAxes(path = defaultAxesPath()) {
  const file = existsSync(path) ? path : path.replace(/\.yaml$/, ".json");
  if (!existsSync(file)) return {};
  try {
    const data = parseAxesText(readFileSync(file, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

function existingSources(tasks) {
  return new Set(
    (tasks ?? [])
      .filter((task) => task && typeof task === "object")
      .map((task) => String(task.source ?? "")),
  );
}

function axisSource(axisId) {
  return `fleet-optimize:${axisId}`;
}

export function planSeeds(axes, existingTasks, { maxSeed = 2 } = {}) {
  const seeds = [];
  if (maxSeed <= 0) return seeds;
  const existing = existingSources(existingTasks);
  for (const axis of axes?.axes ?? []) {
    if (!axis || typeof axis !== "object") continue;
    const status = String(axis.status ?? "").toUpperCase();
    if (!SEEDABLE.has(status)) continue;
    const seed = axis.seed ?? {};
    if (!seed || typeof seed !== "object" || Array.isArray(seed)) continue;
    const title = String(seed.title ?? "").trim();
    if (!title) continue;
    const axisId = String(axis.id ?? "").trim();
    const source = axisSource(axisId);
    if (existing.has(source)) continue;
    seeds.push({
      axis: axisId,
      title,
      role: String(axis.owner_role ?? seed.role ?? "").trim(),
      paths: (seed.paths ?? []).map((p) => String(p)).filter((p) => p.trim()),
      acceptance: (seed.acceptance ?? []).map((a) => String(a)).filter((a) => a.trim()),
      source,
      risk: "low",
    });
    if (seeds.length >= maxSeed) break;
  }
  return seeds;
}

export function coverage(axes, existingTasks) {
  const existing = existingSources(existingTasks);
  const rows = [];
  for (const axis of axes?.axes ?? []) {
    if (!axis || typeof axis !== "object") continue;
    const axisId = String(axis.id ?? "").trim();
    rows.push({
      axis: axisId,
      name: String(axis.name ?? ""),
      status: String(axis.status ?? "UNKNOWN").toUpperCase(),
      owner_role: String(axis.owner_role ?? ""),
      queued: existing.has(axisSource(axisId)),
    });
  }
  return rows;
}

export function seed({ axesPath = null, maxSeed = 2, dryRun = false, addTask: writer = addTask } = {}) {
  const axes = loadAxes(axesPath ?? defaultAxesPath());
  const planned = planSeeds(axes, listTasks(), { maxSeed });
  const added = [];
  for (const task of planned) {
    if (dryRun) {
      added.push({ ...task, written: false });
      continue;
    }
    const result = writer({
      title: task.title,
      role: task.role,
      paths: task.paths,
      accepts: task.acceptance,
      risk: task.risk,
      source: task.source,
    });
    added.push({
      ...task,
      written: true,
      id: result?.id,
      role_name: result?.name,
    });
  }
  return added;
}
