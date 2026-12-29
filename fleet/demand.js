// Fleet demand-side gate — forbid starting a new writer when the backlog is
// over the cap. Principle: fleet throughput is bounded by the slowest downstream,
// not the fastest writer. Pure functions; no I/O.
//
// Semantics ported from the ontonexus Python fleet_demand.

import { capacity } from "./merge-policy.js";

const DEFAULT_MAX_AUTO_PRS = 2;
const DEFAULT_MAX_WIP = 10;
const DEFAULT_STALE_HOURS = 72;

function isAuto(pr) {
  return String(pr?.branch ?? "").startsWith("auto/");
}

export function evaluate(
  openPrs,
  {
    wipCount = 0,
    maxAutoPrs = DEFAULT_MAX_AUTO_PRS,
    maxWip = DEFAULT_MAX_WIP,
    staleHours = DEFAULT_STALE_HOURS,
    capacityCfg = null,
  } = {},
) {
  const prs = (openPrs ?? []).map((pr) => ({ ...pr }));
  const auto = prs.filter(isAuto);
  const backlog = auto.length;
  const stale = auto.filter((pr) => Number(pr?.age_hours ?? 0) >= staleHours);

  // A measured cap replaces the fixed default only when the caller opts in with
  // capacityCfg; otherwise the existing maxAutoPrs semantics are untouched.
  let effectiveMaxAutoPrs = maxAutoPrs;
  let capacityUsed = null;
  if (capacityCfg) {
    const measured = capacity({
      autoOpen: backlog,
      cycleHours: capacityCfg.cycleHours,
      wipTarget: capacityCfg.wipTarget,
    });
    effectiveMaxAutoPrs = measured.maxAutoPrs;
    capacityUsed = measured.maxAutoPrs;
  }

  let allowed;
  let reason;
  if (backlog > effectiveMaxAutoPrs) {
    allowed = false;
    reason = "BACKLOG_GATE";
  } else if (wipCount > maxWip) {
    allowed = false;
    reason = "WIP_LIMIT";
  } else {
    allowed = true;
    reason = "ALLOWED";
  }

  const result = {
    writer_allowed: allowed,
    reason_code: reason,
    backlog,
    auto_prs: auto,
    stale,
    wip_count: wipCount,
    max_auto_prs: effectiveMaxAutoPrs,
    max_wip: maxWip,
    stale_hours: staleHours,
  };
  if (capacityUsed !== null) {
    result.capacity_used = capacityUsed;
  }
  return result;
}

export function triageActions(openPrs, { staleHours = DEFAULT_STALE_HOURS } = {}) {
  const actions = [];
  for (const pr of openPrs ?? []) {
    if (!isAuto(pr)) continue;
    const age = Number(pr?.age_hours ?? 0);
    const number = pr?.number;
    if (age >= staleHours) {
      actions.push({
        action: "close",
        number,
        branch: pr?.branch ?? "",
        reason: `stale: >${staleHours}h`,
      });
    } else {
      actions.push({
        action: "review",
        number,
        branch: pr?.branch ?? "",
        reason: `age: ${age.toFixed(0)}h`,
      });
    }
  }
  return actions;
}
