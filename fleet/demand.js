// Fleet demand-side gate — forbid starting a new writer when the backlog is
// over the cap. Principle: fleet throughput is bounded by the slowest downstream,
// not the fastest writer. Pure functions; no I/O.
//
// Semantics ported from the ontonexus Python fleet_demand.

const DEFAULT_MAX_AUTO_PRS = 2;
const DEFAULT_MAX_WIP = 10;
const DEFAULT_STALE_HOURS = 72;

function isAuto(pr) {
  return String(pr?.branch ?? "").startsWith("auto/");
}

export function evaluate(
  openPrs,
  { wipCount = 0, maxAutoPrs = DEFAULT_MAX_AUTO_PRS, maxWip = DEFAULT_MAX_WIP, staleHours = DEFAULT_STALE_HOURS } = {},
) {
  const prs = (openPrs ?? []).map((pr) => ({ ...pr }));
  const auto = prs.filter(isAuto);
  const backlog = auto.length;
  const stale = auto.filter((pr) => Number(pr?.age_hours ?? 0) >= staleHours);

  let allowed;
  let reason;
  if (backlog > maxAutoPrs) {
    allowed = false;
    reason = "BACKLOG_GATE";
  } else if (wipCount > maxWip) {
    allowed = false;
    reason = "WIP_LIMIT";
  } else {
    allowed = true;
    reason = "ALLOWED";
  }

  return {
    writer_allowed: allowed,
    reason_code: reason,
    backlog,
    auto_prs: auto,
    stale,
    wip_count: wipCount,
    max_auto_prs: maxAutoPrs,
    max_wip: maxWip,
    stale_hours: staleHours,
  };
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
