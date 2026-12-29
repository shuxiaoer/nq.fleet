// Fleet merge policy — decide whether a reviewed PR may auto-merge, is held for
// a human, or is blocked outright. Pure and deterministic: no I/O, no network,
// no process state. Every input is injected.
//
// Non-obvious invariants (the parts a reader would otherwise guess wrong):
// - Risk tiers are the core model: cls "A" (doc/test/dep) is the safe tier and
//   auto-merges by default; cls "B" (refactor) is opt-in, auto only when
//   cfg.bAuto === "auto"; cls "C" (feature/data/security) never auto-merges.
// - data and security are excluded from cfg.autoMergeClasses even when listed
//   there — an operator can promote "feature" but can never promote a data or
//   security change to auto-merge.
// - BLOCK checks run before classification and short-circuit in the fixed order
//   below, so a blocked PR never reaches the auto/hold decision.
// - The refactor classifier uses the module default maxLines (400); decideMerge
//   applies cfg.maxLines as a separate hold, so the two never disagree on the
//   final "hold" outcome.

const DEFAULT_MAX_LINES = 400;
const DEFAULT_CYCLE_HOURS = 12;
const DEFAULT_WIP_TARGET = 48;
const MIN_CYCLE_HOURS = 0.5;
const MIN_MAX_AUTO_PRS = 1;

const DOC_EXTENSIONS = new Set([".md", ".txt", ".rst"]);
const DOC_STEMS = new Set(["readme", "license", "licence", "changelog", "contributing", "authors", "notice", "code_of_conduct"]);

const LOCKFILE_NAMES = new Set([
  "package-lock.json",
  "bun.lock",
  "bun.lockb",
  "yarn.lock",
  "pnpm-lock.yaml",
  "go.sum",
  "poetry.lock",
  "requirements.txt",
  "pyproject.toml",
]);

const TEST_DIRS = new Set(["test", "tests", "__tests__", "spec", "specs"]);

const SECURITY_KEYWORDS = ["auth", "security", "permission", "secret"];
const DATA_KEYWORDS = ["migration", "schema", "data", "delete"];

function normalizePath(path) {
  return String(path ?? "").replace(/\\/g, "/");
}

function pathSegments(path) {
  return normalizePath(path).split("/");
}

function baseName(path) {
  const segments = pathSegments(path);
  return segments[segments.length - 1] ?? "";
}

function extensionOf(base) {
  const idx = base.lastIndexOf(".");
  return idx >= 0 ? base.slice(idx).toLowerCase() : "";
}

function stemOf(base) {
  const idx = base.lastIndexOf(".");
  return idx >= 0 ? base.slice(0, idx) : base;
}

function isDocFile(path) {
  const norm = normalizePath(path).toLowerCase();
  const segments = norm.split("/");
  const base = segments[segments.length - 1] ?? "";
  if (segments.includes("docs")) return true;
  if (DOC_STEMS.has(stemOf(base))) return true;
  return DOC_EXTENSIONS.has(extensionOf(base));
}

function isTestFile(path) {
  const norm = normalizePath(path).toLowerCase();
  const segments = norm.split("/");
  const base = segments[segments.length - 1] ?? "";
  if (segments.some((seg) => TEST_DIRS.has(seg))) return true;
  return /\.(test|spec)\.[^/]+$/.test(base);
}

function isLockfile(path) {
  return LOCKFILE_NAMES.has(baseName(path).toLowerCase());
}

function pathHasKeyword(files, keyword) {
  const kw = keyword.toLowerCase();
  return files.some((file) => normalizePath(file).toLowerCase().includes(kw));
}

function filesOf(pr) {
  return Array.isArray(pr?.files) ? pr.files.map(String) : [];
}

// Classify a PR into a risk tier (cls) and a change kind (klass). Pure and
// deterministic; order matters — doc/test/dep win over refactor, and refactor
// wins over the sensitive-path check, exactly as the policy is written.
export function classifyPr(pr) {
  const files = filesOf(pr);
  const title = String(pr?.title ?? "");
  const body = String(pr?.body ?? "");
  const linesChanged = Number(pr?.linesChanged ?? 0);

  if (files.length > 0 && files.every(isDocFile)) {
    return { cls: "A", klass: "doc", reasons: ["all changed files are docs"] };
  }
  if (files.length > 0 && files.every(isTestFile)) {
    return { cls: "A", klass: "test", reasons: ["all changed files are tests"] };
  }
  if (files.length > 0 && files.every(isLockfile)) {
    return { cls: "A", klass: "dep", reasons: ["all changed files are lockfiles"] };
  }

  const refactorMarked = title.includes("[risk:refactor]") || body.includes("[risk:refactor]");
  if (refactorMarked && linesChanged <= DEFAULT_MAX_LINES) {
    return { cls: "B", klass: "refactor", reasons: ["[risk:refactor] marker within maxLines"] };
  }

  for (const keyword of SECURITY_KEYWORDS) {
    if (pathHasKeyword(files, keyword)) {
      return { cls: "C", klass: "security", reasons: [`path includes "${keyword}"`] };
    }
  }
  for (const keyword of DATA_KEYWORDS) {
    if (pathHasKeyword(files, keyword)) {
      return { cls: "C", klass: "data", reasons: [`path includes "${keyword}"`] };
    }
  }

  return { cls: "C", klass: "feature", reasons: ["no specialized class matched; default feature"] };
}

function norm(value) {
  return String(value ?? "").trim().toLowerCase();
}

// Returns the first BLOCK reason, or null when the PR clears every block gate.
// The six gates are evaluated in the policy's fixed order and short-circuit.
function blockReason(evidence, cfg) {
  const verdict = evidence?.verdict;
  if (verdict === null || verdict === undefined || verdict === "") {
    return "verdict missing";
  }
  if (verdict !== "PASS") {
    return `verdict is ${verdict}, not PASS`;
  }
  if (evidence?.ciOk === false) {
    return "CI not ok";
  }
  if (evidence?.evidenceIndex === false) {
    return "evidence index missing";
  }
  if (evidence?.hasSecrets === true) {
    return "secrets detected";
  }
  if (cfg?.requireJudgeIndependence !== false) {
    const judge = norm(evidence?.judgeFamily);
    if (!judge) {
      return "judge family missing (independence required)";
    }
    if (norm(evidence?.authorFamily) === judge) {
      return "author and judge share a family";
    }
    if (evidence?.degraded === true) {
      return "judge independence degraded";
    }
  }
  return null;
}

function rollbackFor(pr) {
  const sha = String(pr?.commitSha ?? "").trim();
  return sha ? { command: `git revert --no-edit ${sha}` } : null;
}

// Decide the merge disposition for a reviewed PR. BLOCK is decided first and is
// terminal; otherwise the tier decides ALLOW_AUTO vs HOLD_HUMAN, and the
// cfg.maxLines cap is a final hold that overrides any auto decision.
export function decideMerge(pr, evidence, cfg = {}) {
  const { cls, klass, reasons } = classifyPr(pr);
  const out = { cls, klass, reasons: [...reasons] };

  const blocked = blockReason(evidence, cfg);
  if (blocked) {
    out.reasons.push(`blocked: ${blocked}`);
    return {
      decision: "BLOCK",
      cls,
      klass,
      reasons: out.reasons,
      rollback: rollbackFor(pr),
    };
  }

  const maxLines = Number(cfg?.maxLines ?? DEFAULT_MAX_LINES);
  const autoMergeClasses = Array.isArray(cfg?.autoMergeClasses) ? cfg.autoMergeClasses.map(String) : [];
  const linesChanged = Number(evidence?.linesChanged ?? pr?.linesChanged ?? 0);

  const inAutoMerge = autoMergeClasses.includes(klass) && klass !== "data" && klass !== "security";

  let decision;
  if (inAutoMerge) {
    decision = "ALLOW_AUTO";
    out.reasons.push(`klass "${klass}" listed in autoMergeClasses`);
  } else if (cls === "A") {
    decision = "ALLOW_AUTO";
    out.reasons.push("class A auto-merges by default");
  } else if (klass === "refactor" && cfg?.bAuto === "auto") {
    decision = "ALLOW_AUTO";
    out.reasons.push("refactor auto-merge enabled by bAuto=auto");
  } else if (cls === "C") {
    decision = "HOLD_HUMAN";
    out.reasons.push("class C requires human review");
  } else if (klass === "refactor") {
    decision = "HOLD_HUMAN";
    out.reasons.push("refactor held (bAuto not auto)");
  } else {
    decision = "HOLD_HUMAN";
    out.reasons.push("no auto-merge rule matched");
  }

  if (linesChanged > maxLines) {
    decision = "HOLD_HUMAN";
    out.reasons.push(`linesChanged ${linesChanged} exceeds maxLines ${maxLines}`);
  }

  return {
    decision,
    cls,
    klass,
    reasons: out.reasons,
    rollback: rollbackFor(pr),
  };
}

// Build the revert command for a merged PR. Returns ok:false with a note when
// no commit sha is available — nothing to revert against.
export function rollbackPlan(pr, commitSha) {
  const sha = String(commitSha ?? pr?.commitSha ?? "").trim();
  if (!sha) {
    return { ok: false, command: "", notes: "missing commit sha" };
  }
  return { ok: true, command: `git revert --no-edit ${sha}`, notes: "" };
}

function toNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

// Measure the auto-PR capacity from throughput: how many PRs the fleet can have
// open given a WIP target and a cycle time. Clamped to >= 1 so the gate never
// silently opens the floodgates, and cycleHours is floored at 0.5 so the ratio
// stays finite. `maxAutoPrs` is accepted for API symmetry with the demand gate
// but is not part of the measurement — capacity is computed, not supplied.
export function capacity({ autoOpen = 0, cycleHours, wipTarget, maxAutoPrs = 2 } = {}) {
  const cycle = Math.max(toNumber(cycleHours, DEFAULT_CYCLE_HOURS), MIN_CYCLE_HOURS);
  const wip = toNumber(wipTarget, DEFAULT_WIP_TARGET);
  const measured = Math.max(MIN_MAX_AUTO_PRS, Math.floor(wip / cycle));
  return {
    maxAutoPrs: measured,
    autoOpen: toNumber(autoOpen, 0),
    cycleHours: cycle,
    wipTarget: wip,
  };
}
