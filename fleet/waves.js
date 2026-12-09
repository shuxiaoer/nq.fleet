// Fleet wave engine — waves group queue tasks into ordered stages with
// dependency gates. A wave runs only when every depends_on wave is "done";
// detectCycle guards against deadlock. Deterministic pure functions; the
// waves file lives alongside the queue file (fleet/queue/waves.yaml).
//
// Semantics: waves group the overnight queue's tasks by id; waveState derives
// done/running/todo from the queue task statuses; waveReady is the gate.

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { atomic_write } from "./journal.js";
import { fleetRoot } from "./paths.js";
import { parseYaml, yamlStr } from "./queue.js";

function defaultWavesPath() {
  return join(fleetRoot(), "queue", "waves.yaml");
}

function resolveWavesFile(path) {
  if (existsSync(path)) return path;
  const jsonSibling = path.replace(/\.yaml$/, ".json");
  if (jsonSibling !== path && existsSync(jsonSibling)) return jsonSibling;
  return null;
}

function parseWavesText(text) {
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

export function loadWaves(path = defaultWavesPath()) {
  const file = resolveWavesFile(path);
  if (!file) return { waves: [] };
  try {
    const data = parseWavesText(readFileSync(file, "utf8"));
    const waves = Array.isArray(data?.waves) ? data.waves : [];
    return { waves };
  } catch {
    return { waves: [] };
  }
}

function seqBlock(key, items) {
  if (!items.length) return `    ${key}: []`;
  const lines = [`    ${key}:`];
  for (const item of items) lines.push(`      - ${yamlStr(item)}`);
  return lines.join("\n");
}

function waveBlock(wave) {
  return [
    `  - id: ${wave.id}`,
    `    title: ${yamlStr(wave.title)}`,
    seqBlock("tasks", wave.tasks),
    seqBlock("depends_on", wave.depends_on),
    seqBlock("deps", wave.deps),
  ].join("\n") + "\n";
}

export function addWave({ id, title, tasks, depends_on, deps, path = defaultWavesPath() } = {}) {
  const waveId = String(id ?? "").trim();
  if (!waveId) throw new Error("wave id must not be empty");
  const taskList = (tasks ?? []).map((t) => String(t).trim()).filter(Boolean);
  const depList = (depends_on ?? []).map((d) => String(d).trim()).filter(Boolean);
  const depModuleList = (deps ?? []).map((d) => String(d).trim()).filter(Boolean);
  const waveTitle = String(title ?? "").trim();

  const existing = loadWaves(path);
  if (existing.waves.some((w) => String(w?.id ?? "") === waveId)) {
    throw new Error(`wave id already exists: ${waveId}`);
  }

  const file = resolveWavesFile(path);
  const isJson = file ? file.endsWith(".json") : path.endsWith(".json");
  const wave = { id: waveId, title: waveTitle, tasks: taskList, depends_on: depList, deps: depModuleList };

  if (isJson) {
    const data = file ? parseWavesText(readFileSync(file, "utf8")) : {};
    const waves = Array.isArray(data?.waves) ? data.waves : [];
    waves.push(wave);
    data.waves = waves;
    mkdirSync(dirname(file ?? path), { recursive: true });
    atomic_write(file ?? path, JSON.stringify(data, null, 2) + "\n");
    return { id: waveId, written: true };
  }

  const target = file ?? path;
  mkdirSync(dirname(target), { recursive: true });
  const text = existsSync(target) ? readFileSync(target, "utf8") : "version: 1\nwaves:\n";
  const normalized = text.endsWith("\n") ? text : text + "\n";
  atomic_write(target, normalized + waveBlock(wave));
  return { id: waveId, written: true };
}

export function waveState(wave, tasks) {
  const ids = (Array.isArray(wave?.tasks) ? wave.tasks : []).map((t) => String(t));
  const byId = new Map();
  for (const task of tasks ?? []) {
    if (task && typeof task === "object") byId.set(String(task.id ?? ""), task);
  }
  let running = false;
  let done = 0;
  for (const id of ids) {
    const status = String(byId.get(id)?.status ?? "todo").toLowerCase();
    if (status === "done") done += 1;
    else if (status === "running" || status === "in_progress") running = true;
  }
  if (done === ids.length) return "done";
  if (running) return "running";
  return "todo";
}

export function waveReady(wave, waves, tasks) {
  const deps = (Array.isArray(wave?.depends_on) ? wave.depends_on : []).map(String);
  const byId = new Map();
  for (const w of waves ?? []) {
    if (w && typeof w === "object") byId.set(String(w.id ?? ""), w);
  }
  for (const depId of deps) {
    const dep = byId.get(depId);
    if (!dep) return { ready: false, reason: `missing dependency: ${depId}` };
    const state = waveState(dep, tasks);
    if (state !== "done") return { ready: false, reason: `dependency ${depId} is ${state}` };
  }
  return { ready: true, reason: "" };
}

export function checkWaveGates(waves, tasks) {
  const rows = [];
  for (const wave of waves ?? []) {
    if (!wave || typeof wave !== "object") continue;
    const state = waveState(wave, tasks);
    const { ready, reason } = waveReady(wave, waves, tasks);
    rows.push({ id: String(wave.id ?? ""), state, ready, reason });
  }
  return rows;
}

export function nextReadyWave(waves, tasks) {
  for (const wave of waves ?? []) {
    if (!wave || typeof wave !== "object") continue;
    if (waveState(wave, tasks) !== "todo") continue;
    const { ready } = waveReady(wave, waves, tasks);
    if (ready) return wave;
  }
  return null;
}

export function detectCycle(waves) {
  const byId = new Map();
  for (const w of waves ?? []) {
    if (w && typeof w === "object") byId.set(String(w.id ?? ""), w);
  }
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map();
  const path = [];

  function visit(id) {
    const c = color.get(id) ?? WHITE;
    if (c === GRAY) {
      const idx = path.indexOf(id);
      return { cycle: true, path: path.slice(idx) };
    }
    if (c === BLACK) return null;
    color.set(id, GRAY);
    path.push(id);
    const wave = byId.get(id);
    const deps = wave && Array.isArray(wave.depends_on) ? wave.depends_on.map(String) : [];
    for (const dep of deps) {
      const result = visit(dep);
      if (result) return result;
    }
    path.pop();
    color.set(id, BLACK);
    return null;
  }

  for (const w of waves ?? []) {
    if (!w || typeof w !== "object") continue;
    const id = String(w.id ?? "");
    if (!id) continue;
    const result = visit(id);
    if (result) return result;
  }
  return { cycle: false, path: [] };
}
