// Fleet failure taxonomy — owner × scope × recoverability, plus a class.
//
// Ported from poteto/noodle's internal/failure/taxonomy.go: failures are
// attributed to one owner (backend, scheduler_agent, cook_agent, runtime), one
// scope (system, order, stage, session), and one recoverability (hard,
// recoverable, degrade). That turns "failed" into a decision the next dispatch
// can use: a cook-agent mistake is fed back into the kickoff, a backend
// invariant is a blocker, a degrade is a warning.
//
// Kept dependency-free so the ledger and the judge can both import it.

export const FAILURE_OWNERS = ["backend", "scheduler_agent", "cook_agent", "runtime"];
export const FAILURE_SCOPES = ["system", "order", "stage", "session"];
export const FAILURE_RECOVERABILITY = ["hard", "recoverable", "degrade"];

export const FAILURE_CLASSES = [
  "backend_invariant",
  "backend_recoverable",
  "agent_mistake",
  "agent_start_unrecoverable",
  "agent_start_retryable",
  "warning_only",
];

const AGENT_OWNERS = new Set(["scheduler_agent", "cook_agent"]);

function oneOf(value, allowed, label) {
  const v = String(value ?? "").trim();
  if (!allowed.includes(v)) {
    throw new Error(`${label} must be one of ${allowed.join(", ")}; got "${v}"`);
  }
  return v;
}

// Class from owner × recoverability. Deterministic, so the same failure always
// lands in the same bucket.
function classify(owner, recoverability) {
  if (owner === "backend") {
    return recoverability === "hard" ? "backend_invariant" : "backend_recoverable";
  }
  if (AGENT_OWNERS.has(owner)) {
    if (recoverability === "hard") return "agent_start_unrecoverable";
    if (recoverability === "recoverable") return "agent_start_retryable";
    return "agent_mistake";
  }
  return recoverability === "degrade" ? "warning_only" : "backend_recoverable";
}

export function classifyFailure({ owner, scope, recoverability, reason = "" } = {}) {
  const o = oneOf(owner, FAILURE_OWNERS, "failure.owner");
  const s = oneOf(scope, FAILURE_SCOPES, "failure.scope");
  const r = oneOf(recoverability, FAILURE_RECOVERABILITY, "failure.recoverability");
  return {
    owner: o,
    scope: s,
    recoverability: r,
    class: classify(o, r),
    reason: String(reason ?? ""),
  };
}

// One line for logs and kickoff prompts: "owner/recoverability (scope): reason".
export function failureLine(failure) {
  const f = failure ?? {};
  return `${f.owner ?? "?"}/${f.recoverability ?? "?"} (${f.scope ?? "?"}): ${f.reason ?? ""}`;
}

// True when the next dispatch should carry this reason back to the agent.
export function shouldFeedback(failure) {
  return AGENT_OWNERS.has(String(failure?.owner ?? "")) && String(failure?.recoverability ?? "") !== "hard";
}
