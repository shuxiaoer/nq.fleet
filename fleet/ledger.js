// Fleet run ledger — the six-piece run record (goal/plan/actions/evidence/verdict/cost).
//
// Layout (runtime, never committed):
//   .fleet/runs/<run_id>/
//       run.yaml
//       plan.md
//       actions.jsonl
//       evidence/index.jsonl + evidence files
//       verdict.json
//       cost.json
//       checkpoint.json # wave checkpoint (crash-safe resume)
//       retro.md        # optional
//
// Design: journal.atomic_write for whole-file writes; append-only jsonl for the
// running log; evidence indexed by content hash. Semantics ported from the
// ontonexus Python fleet_ledger (same validation rules, same completeness gate).

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { atomic_write, append_jsonl } from "./journal.js";
import { fleetRoot } from "./paths.js";
import { classifyFailure } from "./failure.js";

const REQUIRED_FILES = ["run.yaml", "plan.md", "actions.jsonl", "verdict.json", "cost.json"];
const VALID_VERDICTS = new Set(["PASS", "FAIL"]);

function pad2(value) {
  return String(value).padStart(2, "0");
}

// Local-time ISO stamp, e.g. 2026-12-08T09:30:00+0800 (matches Python strftime %z).
export function nowStamp(date = new Date()) {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const oh = pad2(Math.floor(Math.abs(offset) / 60));
  const om = pad2(Math.abs(offset) % 60);
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}` +
    `${sign}${oh}${om}`
  );
}

function runStamp(date = new Date()) {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
  );
}

function runDir(root, runId) {
  const safe = String(runId).replace(/[/\\]/g, "_");
  if (!safe || safe === "." || safe === "..") {
    throw new Error("run_id must be a non-empty safe name");
  }
  return join(root, safe);
}

// Flat YAML dump for run.yaml (scalars only). Strings are double-quoted so the
// reader can round-trip any content, including colons.
function dumpRunYaml(meta) {
  const lines = [];
  for (const [key, value] of Object.entries(meta)) {
    if (typeof value === "number" && Number.isFinite(value)) lines.push(`${key}: ${value}`);
    else lines.push(`${key}: ${JSON.stringify(String(value ?? ""))}`);
  }
  return lines.join("\n") + "\n";
}

// Minimal reader for the flat run.yaml we write above.
function parseRunYaml(text) {
  const out = {};
  for (const line of String(text).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf(":");
    if (idx < 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value);
      } catch {
        value = value.slice(1, -1);
      }
    } else if (/^[+-]?\d+(\.\d+)?$/.test(value)) {
      value = Number(value);
    }
    out[key] = value;
  }
  return out;
}

export function newRun({
  roleId,
  goal,
  trigger,
  baseSha,
  runId = null,
  root = join(fleetRoot(), "runs"),
  budgetUsd = 0.0,
  model = "",
  stoppingCondition = "",
} = {}) {
  if (!roleId || !goal) throw new Error("role_id and goal are required");
  const rid = runId || `${runStamp()}-${roleId}`;
  mkdirSync(root, { recursive: true });
  const dir = runDir(root, rid);
  if (existsSync(dir)) throw new Error(`run already exists: ${dir}`);
  mkdirSync(join(dir, "evidence"), { recursive: true });
  atomic_write(join(dir, "run.yaml"), dumpRunYaml({
    run_id: rid,
    role_id: roleId,
    goal,
    trigger,
    base_sha: baseSha,
    budget_usd: Number(budgetUsd) || 0.0,
    model,
    stopping_condition: stoppingCondition,
    created_at: nowStamp(),
  }));
  atomic_write(join(dir, "plan.md"), "# Plan\n\n");
  atomic_write(join(dir, "actions.jsonl"), "");
  atomic_write(join(dir, "evidence", "index.jsonl"), "");
  return dir;
}

export function writePlan(runDir, steps) {
  const lines = ["# Plan", ""];
  for (const raw of steps || []) {
    const step = { ...raw };
    const text = String(step.text ?? "").trim();
    if (!text) throw new Error("each plan step needs non-empty text");
    const sid = String(step.id ?? "").trim();
    const prefix = sid ? `${sid} ` : "";
    const done = Boolean(step.done);
    lines.push(`- [${done ? "x" : " "}] ${prefix}${text}`);
    if ("skip" in step) {
      const reason = String(step.skip ?? "").trim();
      if (!reason) throw new Error(`step ${sid || JSON.stringify(text)} has skip without reason`);
      lines.push(`  skip: ${reason}`);
    }
  }
  lines.push("");
  const target = join(runDir, "plan.md");
  atomic_write(target, lines.join("\n"));
  return target;
}

export function appendAction(runDir, action) {
  const payload = { ...action };
  if (!payload.ts) payload.ts = nowStamp();
  append_jsonl(join(runDir, "actions.jsonl"), payload);
}

export function appendFailure(runDir, failure) {
  const typed = classifyFailure(failure);
  appendAction(runDir, { action: "failure", ...typed });
  return typed;
}

export function recordEvidence(runDir, name, content, { kind = "file", summary = "" } = {}) {
  const safeName = String(name).split(/[\\/]/).pop();
  if (!safeName || safeName === "." || safeName === "..") {
    throw new Error("evidence name must be a safe file name");
  }
  const raw = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
  const digest = createHash("sha256").update(raw).digest("hex");
  const evidenceDir = join(runDir, "evidence");
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, safeName), raw);
  append_jsonl(join(evidenceDir, "index.jsonl"), {
    name: safeName,
    hash: digest,
    bytes: raw.length,
    kind,
    summary,
    ts: nowStamp(),
  });
  return digest;
}

export function writeVerdict(runDir, verdict) {
  const payload = { ...verdict };
  if (!VALID_VERDICTS.has(payload.verdict)) throw new Error("verdict must be PASS or FAIL");
  if (!Array.isArray(payload.findings)) throw new Error("verdict.findings must be a list");
  const target = join(runDir, "verdict.json");
  atomic_write(target, JSON.stringify(payload, null, 2) + "\n");
  return target;
}

export function writeCost(runDir, cost) {
  const payload = { ...cost };
  const usd = Number(payload.usd ?? 0);
  if (!Number.isFinite(usd) || usd < 0) throw new Error("cost.usd must be >= 0");
  payload.usd = usd;
  const target = join(runDir, "cost.json");
  atomic_write(target, JSON.stringify(payload, null, 2) + "\n");
  return target;
}

export function writeCheckpoint(runDir, { wave, status, artifacts } = {}) {
  if (wave === undefined || wave === null || wave === "") throw new Error("checkpoint.wave is required");
  if (!status) throw new Error("checkpoint.status is required");
  const list = artifacts === undefined ? [] : artifacts;
  if (!Array.isArray(list)) throw new Error("checkpoint.artifacts must be a list");
  const ts = nowStamp();
  const target = join(runDir, "checkpoint.json");
  atomic_write(target, JSON.stringify({ wave, status, artifacts: list, ts }, null, 2) + "\n");
  appendAction(runDir, { action: "checkpoint", wave, status, artifacts: list, ts });
  return target;
}

function hasEvidence(runDir) {
  const index = join(runDir, "evidence", "index.jsonl");
  if (!existsSync(index)) return false;
  try {
    return readFileSync(index, "utf8").split("\n").some((line) => line.trim());
  } catch {
    return false;
  }
}

function verdictValid(runDir) {
  const path = join(runDir, "verdict.json");
  if (!existsSync(path)) return false;
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    return VALID_VERDICTS.has(data.verdict);
  } catch {
    return false;
  }
}

export function checkComplete(runDir) {
  const missing = REQUIRED_FILES.filter((name) => !existsSync(join(runDir, name)));
  if (!hasEvidence(runDir)) missing.push("evidence");
  if (!missing.includes("verdict.json") && !verdictValid(runDir)) missing.push("verdict:valid");
  return { complete: missing.length === 0, missing };
}

export function loadRun(runDir) {
  const metaPath = join(runDir, "run.yaml");
  const meta = existsSync(metaPath) ? parseRunYaml(readFileSync(metaPath, "utf8")) : {};
  const verdictPath = join(runDir, "verdict.json");
  const verdict = existsSync(verdictPath) ? safeJson(readFileSync(verdictPath, "utf8")) : {};
  const costPath = join(runDir, "cost.json");
  const cost = existsSync(costPath) ? safeJson(readFileSync(costPath, "utf8")) : {};
  return { meta, verdict, cost, ...checkComplete(runDir) };
}

// Parse the plan.md written by writePlan: "- [x] <text>" / "- [ ] <text>", with an
// optional "  skip: <reason>" line under a step. Steps keep their order.
function parsePlan(text) {
  const steps = [];
  for (const raw of String(text).split("\n")) {
    const line = raw.trimEnd();
    const match = line.match(/^-\s*\[([ xX])\]\s*(.*)$/);
    if (match) {
      steps.push({ text: match[2].trim(), done: match[1].toLowerCase() === "x", skip: "" });
      continue;
    }
    const skip = line.match(/^\s*skip:\s*(.*)$/);
    if (skip && steps.length) steps[steps.length - 1].skip = skip[1].trim();
  }
  return steps;
}

function loadPlanSteps(runDir) {
  const path = join(runDir, "plan.md");
  if (!existsSync(path)) return [];
  try {
    return parsePlan(readFileSync(path, "utf8"));
  } catch {
    return [];
  }
}

// Resolve a checkpoint wave to a 1-based plan-step index. Numeric waves are used
// directly; string waves are matched against the step text.
function waveIndex(steps, wave) {
  if (typeof wave === "number" && Number.isInteger(wave) && wave >= 1 && wave <= steps.length) return wave;
  const key = String(wave ?? "").trim();
  if (!key) return null;
  const byText = steps.findIndex((step) => step.text === key);
  return byText >= 0 ? byText + 1 : null;
}

function firstUndone(steps, from) {
  for (let i = Math.max(1, from); i <= steps.length; i++) {
    if (!steps[i - 1].done) return i;
  }
  return null;
}

const CHECKPOINT_DONE = new Set(["done", "complete", "completed", "pass", "passed", "ok", "success"]);

export function loadCheckpoint(runDir) {
  const path = join(runDir, "checkpoint.json");
  if (!existsSync(path)) return null;
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    return {
      wave: data.wave,
      status: data.status,
      artifacts: Array.isArray(data.artifacts) ? data.artifacts : [],
      ts: data.ts ?? null,
    };
  } catch {
    return null;
  }
}

// After a power cut, resume from the last checkpoint: a checkpoint whose wave ended
// successfully advances to the first undone step after it; any other status retries
// that wave (unless plan.md already marks it done). With no checkpoint, start at the
// first undone step. `next` is a 1-based plan-step index, or null when the plan is done.
export function resumeRun(runDir) {
  const checkpoint = loadCheckpoint(runDir);
  const steps = loadPlanSteps(runDir);
  let next = null;
  if (!checkpoint) {
    next = firstUndone(steps, 1);
  } else {
    const idx = waveIndex(steps, checkpoint.wave);
    const done = CHECKPOINT_DONE.has(String(checkpoint.status ?? "").toLowerCase());
    next = done ? firstUndone(steps, (idx ?? 0) + 1) : firstUndone(steps, idx ?? 1);
  }
  return {
    wave: checkpoint?.wave ?? null,
    status: checkpoint?.status ?? null,
    artifacts: checkpoint?.artifacts ?? [],
    next,
  };
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
