// Fleet judge — the independent verdict bench's gates and receipts.
//
// Responsibilities:
// - enforce author != judge;
// - same-family marks degraded_independence (the merge gate must reject it);
// - accept artifact evidence only (empty evidence -> FAIL);
// - receipts bind the commit SHA and verify offline;
// - fail-closed: judge unavailable / invalid output -> FAIL.
//
// Semantics ported from the ontonexus Python fleet_judge (same gate order, same
// reason codes, same receipt structure). LLM evaluation is out of scope for
// Fleet; the deterministic engine is the default and the LLM engine is a stub.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ReceiptLedger } from "./receipt.js";
import { writeVerdict } from "./ledger.js";
import { createEngine } from "./engine.js";

const VALID_VERDICTS = new Set(["PASS", "FAIL"]);

export class JudgeRequest {
  constructor({
    runId,
    taskId = "",
    authorId,
    authorFamily = "",
    judgeId,
    judgeFamily = "",
    commitSha = "",
    diff = "",
    evidence = [],
    acceptance = [],
    judgeModel = "",
    judgeProvider = "",
    runDir = null,
    runKind = "",
    toolchainModule = "",
  } = {}) {
    this.runId = runId;
    this.taskId = taskId;
    this.authorId = authorId;
    this.authorFamily = authorFamily;
    this.judgeId = judgeId;
    this.judgeFamily = judgeFamily;
    this.commitSha = commitSha;
    this.diff = diff;
    this.evidence = evidence;
    this.acceptance = acceptance;
    this.judgeModel = judgeModel;
    this.judgeProvider = judgeProvider;
    this.runDir = runDir;
    // demo = toolchain probe: a demo run must name the toolchain module it
    // validates (Rules / Action / Registry / OLDK / ...); artifacts are samples,
    // not the deliverable. Empty module on a demo run -> fail-closed.
    this.runKind = String(runKind ?? "").trim();
    this.toolchainModule = String(toolchainModule ?? "").trim();
  }
}

function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function normFamily(value) {
  return String(value ?? "").trim().toLowerCase();
}

function pick(raw, ...keys) {
  for (const key of keys) {
    if (raw && raw[key] !== undefined && raw[key] !== null) return raw[key];
  }
  return undefined;
}

function runEngine(engine, req) {
  return typeof engine === "function" ? engine(req) : engine.evaluate(req);
}

function blocked(req, reason, degraded = false) {
  return {
    verdict: "FAIL",
    score: 0.0,
    degraded_independence: degraded,
    checked_criteria: req.acceptance.length,
    passed_criteria: 0,
    blocking: true,
    yield: "",
    findings: [
      {
        criterion: "judge_contract",
        severity: "blocker",
        finding: reason,
        evidence: "none",
        fix: "satisfy the judge contract and re-run",
      },
    ],
    notes: [],
    reason_code: reason,
  };
}

function emitReceipt(ledger, req, payload) {
  const evidenceHashes = (req.evidence ?? [])
    .map((entry) => String(entry?.hash ?? ""))
    .filter(Boolean)
    .sort();
  const inputDigest = sha256Hex(
    canonicalJson({
      diff: req.diff,
      evidence: evidenceHashes,
      acceptance: [...(req.acceptance ?? [])],
    }),
  );
  return ledger.emit({
    subject: req.judgeId,
    act_chain: [req.authorId],
    action: "judge",
    resource: req.runId,
    decision: String(payload.verdict),
    reason_code: String(payload.reason_code ?? ""),
    input_digest: inputDigest,
    metadata: {
      commit_sha: req.commitSha,
      author_family: req.authorFamily,
      judge_family: req.judgeFamily,
      degraded_independence: Boolean(payload.degraded_independence),
    },
  });
}

function finalize(req, payload, ledger, writeLedger) {
  const receipt = emitReceipt(ledger, req, payload);
  payload.receipt = receipt;
  payload.receipt_hash = receipt.hash ?? "";
  if (writeLedger && req.runDir) {
    writeVerdict(req.runDir, payload);
  }
  return payload;
}

export function judge(req, { engine = null, ledger = null, writeLedger = true } = {}) {
  const book = ledger ?? new ReceiptLedger();

  if (req.authorId === req.judgeId) {
    return finalize(req, blocked(req, "JUDGE_IS_AUTHOR"), book, writeLedger);
  }

  if (!req.evidence || !req.evidence.some((entry) => String(entry?.hash ?? "").trim())) {
    return finalize(req, blocked(req, "EVIDENCE_EMPTY"), book, writeLedger);
  }

  // demo = toolchain probe: a demo run must declare which toolchain module it
  // validates; artifacts (YAML/samples/surface) are not the deliverable.
  if (req.runKind === "demo" && !req.toolchainModule) {
    return finalize(req, blocked(req, "DEMO_TOOLCHAIN_MODULE_MISSING"), book, writeLedger);
  }

  const degraded = normFamily(req.authorFamily) === normFamily(req.judgeFamily);

  const run = engine ?? createEngine();
  let raw;
  try {
    raw = runEngine(run, req);
  } catch (error) {
    return finalize(req, blocked(req, `JUDGE_UNAVAILABLE: ${error.message}`, degraded), book, writeLedger);
  }

  const verdict = String(raw?.verdict ?? "").toUpperCase();
  if (!VALID_VERDICTS.has(verdict)) {
    return finalize(req, blocked(req, "JUDGE_INVALID_OUTPUT", degraded), book, writeLedger);
  }

  const payload = {
    verdict,
    score: Number(pick(raw, "score") ?? 0) || 0,
    degraded_independence: Boolean(pick(raw, "degraded_independence", "degradedIndependence")) || degraded,
    checked_criteria: Number(pick(raw, "checked_criteria", "checkedCriteria") ?? req.acceptance.length) || 0,
    passed_criteria: Number(pick(raw, "passed_criteria", "passedCriteria") ?? 0) || 0,
    findings: Array.isArray(pick(raw, "findings")) ? raw.findings : [],
    notes: Array.isArray(pick(raw, "notes")) ? raw.notes : [],
    reason_code: String(pick(raw, "reason_code", "reasonCode") ?? ""),
    blocking: raw && typeof raw.blocking === "boolean" ? raw.blocking : verdict === "FAIL",
    yield: pick(raw, "yield", "yield_status") ?? "",
    run_kind: req.runKind,
    toolchain_module: req.toolchainModule,
    author_id: req.authorId,
    judge_id: req.judgeId,
    commit_sha: req.commitSha,
  };
  return finalize(req, payload, book, writeLedger);
}

// pstack-style merge gate: N independent verifiers each judge the same head SHA,
// then the lanes aggregate. PASS requires every lane PASS and no degradation.
// Lane count is not a completion condition — the aggregation decides.
export function judgeSwarm(req, { engines = [], engineFamilies = null, ledger = null, writeLedger = true } = {}) {
  const book = ledger ?? new ReceiptLedger();
  if (!req.commitSha) {
    return finalize(req, blocked(req, "SWARM_NO_HEAD_SHA"), book, writeLedger);
  }
  if (!engines.length) {
    return finalize(req, blocked(req, "SWARM_NO_VERIFIERS"), book, writeLedger);
  }

  const laneFamilies = engineFamilies ?? [];
  const author = normFamily(req.authorFamily);
  const lanes = [];
  let anyFail = false;
  let anyDegraded = false;
  let passed = 0;

  engines.forEach((engine, index) => {
    const lane = judge(req, { engine, writeLedger: false });
    const family =
      index < laneFamilies.length && laneFamilies[index]
        ? normFamily(laneFamilies[index])
        : normFamily(req.judgeFamily);
    const isPass = lane.verdict === "PASS";
    const degraded = Boolean(lane.degraded_independence) || !author || author === family;
    lanes.push({
      lane: index,
      family,
      verdict: lane.verdict,
      degraded,
      reason: lane.reason_code,
    });
    if (isPass && !degraded) passed += 1;
    if (!isPass) anyFail = true;
    if (degraded) anyDegraded = true;
  });

  const verdict = !anyFail && !anyDegraded ? "PASS" : "FAIL";
  const payload = {
    verdict,
    score: passed,
    degraded_independence: anyDegraded,
    checked_criteria: req.acceptance.length,
    passed_criteria: passed,
    findings: lanes.filter((lane) => lane.verdict !== "PASS"),
    notes: [`swarm lanes=${lanes.length} pass=${passed} degraded=${anyDegraded}`],
    reason_code: verdict === "PASS" ? "" : "SWARM_VERIFIER_FAILED",
    blocking: verdict === "FAIL",
    yield: "",
    author_id: req.authorId,
    judge_id: `swarm[${lanes.length}]`,
    commit_sha: req.commitSha,
    lanes,
    swarm_size: lanes.length,
  };
  return finalize(req, payload, book, writeLedger);
}

// A verdict blocks the merge gate. FAIL always blocks; an engine may assert
// blocking:false only when its PASS explicitly says the surface was exercised
// and the artifact path is present.
export function verdictIsBlocking(payload) {
  if (!payload) return false;
  if (payload.blocking !== undefined) return Boolean(payload.blocking);
  return String(payload.verdict ?? "").toUpperCase() === "FAIL";
}

// True if the receipt is bound to a different commit than the current head.
export function isStale(receipt, currentSha) {
  const bound = String(receipt?.metadata?.commit_sha ?? "");
  return Boolean(bound) && bound !== currentSha;
}

function modelsFile() {
  const xdg = process.env.XDG_CONFIG_HOME;
  const base = xdg && xdg.trim() ? xdg : join(homedir(), ".config");
  return join(base, "opencode", "pstack-models.json");
}

function providerFamilies() {
  const file = modelsFile();
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    const families = new Set();
    for (const value of Object.values(parsed.roles ?? {})) {
      const list = Array.isArray(value) ? value : [value];
      for (const model of list) {
        if (typeof model !== "string" || !model.trim()) continue;
        const provider = model.split("/")[0].trim();
        if (provider) families.add(provider);
      }
    }
    return [...families];
  } catch {
    return [];
  }
}

function hasApiKey(provider) {
  const envKey = `${provider.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_API_KEY`;
  return Boolean(process.env[envKey]);
}

// Independent verifier providers: have a key and differ from the author family.
export function verifierProviders(authorProvider = "", { pool = null, limit = 3 } = {}) {
  const author = normFamily(authorProvider);
  const names = pool ?? providerFamilies();
  const out = [];
  for (const name of names) {
    if (normFamily(name) === author) continue;
    if (!hasApiKey(name)) continue;
    out.push(name);
    if (out.length >= limit) break;
  }
  return out;
}
