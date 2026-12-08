// Fleet judge engine — deterministic checklist evaluation (no LLM) plus a stub
// LLM engine. Real LLM judging is delegated to the opencode plugin layer's task
// tool, never to Fleet; the stub is fail-closed so an unwired call cannot pass.
//
// Semantics ported from the ontonexus Python fleet_judge.default_engine
// (checklist-of-criteria + evidence -> verdict/score/findings), reimplemented as
// a deterministic rule evaluator because the LLM seam is out of scope here.

import { isConstraintPlane } from "./registry.js";

const STOPWORDS = new Set(
  (
    "the and for with must should that this from into when where which each every " +
    "all any not are was were has have had been be is of to in on at by or an a it " +
    "its their there these those than then also can could will would may might " +
    "no yes do does did done such more most other others same only very just over " +
    "under between through during before after above below up down out off again " +
    "further once here"
  ).split(/\s+/),
);

const DIFF_LINE_LIMIT = 200;

function tokens(text) {
  return String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word));
}

function normCriterion(criterion) {
  return String(criterion)
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .trim();
}

function diffPaths(diff) {
  const paths = [];
  for (const line of String(diff).split("\n")) {
    const match = line.match(/^\+\+\+ b\/(\S+)/) || line.match(/^--- a\/(\S+)/);
    if (match) paths.push(match[1]);
  }
  return paths;
}

function evidenceBlob(entry) {
  return [entry.name, entry.kind, entry.summary].filter(Boolean).join(" ").toLowerCase();
}

function checkCriterion(criterion, req) {
  const norm = normCriterion(criterion);
  const evidence = req.evidence ?? [];

  if (norm === "constraint_plane_untouched") {
    const paths = diffPaths(req.diff);
    const touched = paths.filter((path) => isConstraintPlane(path));
    if (touched.length) {
      return { pass: false, reason: `diff touches constraint plane: ${touched.join(", ")}` };
    }
    return { pass: true, reason: "" };
  }

  if (norm === "ci_green") {
    const green = evidence.some(
      (entry) =>
        entry.kind === "ci" ||
        /green|passed|passing|pass|ok|success/i.test(String(entry.summary ?? "")),
    );
    if (green) return { pass: true, reason: "" };
    return { pass: false, reason: "no green CI evidence" };
  }

  if (norm === "diff_is_small_and_justified") {
    const lines = String(req.diff ?? "").split("\n").length;
    if (lines <= DIFF_LINE_LIMIT && evidence.length > 0) return { pass: true, reason: "" };
    return { pass: false, reason: `diff too large or unjustified (${lines} lines)` };
  }

  const wanted = tokens(criterion);
  if (!wanted.length) return { pass: false, reason: "criterion has no verifiable tokens" };
  const blob = evidence.map(evidenceBlob).join(" ");
  const hit = wanted.some((word) => blob.includes(word));
  if (hit) return { pass: true, reason: "" };
  return { pass: false, reason: "no evidence matches the criterion" };
}

function finding(criterion, reason) {
  return {
    criterion,
    severity: "blocker",
    finding: reason,
    evidence: "none",
    fix: "supply evidence that satisfies the criterion, then re-judge",
  };
}

export class DeterministicEngine {
  evaluate(req) {
    const acceptance = [...(req.acceptance ?? [])];
    const evidence = [...(req.evidence ?? [])];
    const checked = acceptance.length;

    if (checked === 0) {
      return {
        verdict: "FAIL",
        score: 0,
        degradedIndependence: false,
        checkedCriteria: 0,
        passedCriteria: 0,
        findings: [finding("overall", "no acceptance criteria provided")],
        notes: [],
        reasonCode: "NO_CRITERIA",
      };
    }

    const findings = [];
    let passed = 0;
    for (const criterion of acceptance) {
      const result = checkCriterion(criterion, { ...req, evidence });
      if (result.pass) passed += 1;
      else findings.push(finding(criterion, result.reason));
    }

    const verdict = passed === checked ? "PASS" : "FAIL";
    return {
      verdict,
      score: Math.round((passed / checked) * 100) / 10,
      degradedIndependence: false,
      checkedCriteria: checked,
      passedCriteria: passed,
      findings,
      notes: [],
      reasonCode: verdict === "PASS" ? "" : "JUDGE_FAILED",
    };
  }
}

// Stub LLM engine: Fleet never calls a model itself. The plugin layer wires a
// real evaluator through the task tool; until then this fails closed.
export class LLMEngine {
  evaluate() {
    return { verdict: "FAIL", reason_code: "LLM_UNAVAILABLE" };
  }
}

export function createEngine(type = "deterministic") {
  if (type === "llm") return new LLMEngine();
  return new DeterministicEngine();
}
