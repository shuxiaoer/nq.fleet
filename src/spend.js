// Fleet budget recorder helpers — pure functions, no I/O. Each session's
// assistant spend is charged to the day ledger at idle time using a cumulative
// watermark so repeated idle events stay idempotent (see src/index.js).

// Sum cost (USD) and output tokens per assistant agent from a raw message list.
// User messages and messages without a non-empty string agent are ignored.
export function assistantTotals(messages) {
  const totals = {};
  for (const m of messages ?? []) {
    const info = m?.info;
    if (!info || info.role !== "assistant") continue;
    const agent = info.agent;
    if (typeof agent !== "string" || agent.length === 0) continue;
    const t = (totals[agent] ??= { usd: 0, tokens: 0 });
    t.usd += Number(info.cost) || 0;
    t.tokens += Number(info.tokens?.output) || 0;
  }
  for (const agent of Object.keys(totals)) {
    totals[agent].usd = Math.round(totals[agent].usd * 1e6) / 1e6;
  }
  return totals;
}

// Charge only the growth since the watermark. Negatives (history shrinking after
// compaction/revert) are clamped to zero so record() never throws; the returned
// watermark adopts the full cumulative totals (so it can shrink too).
export function spendDeltas(totals, watermark) {
  const records = [];
  const base = watermark ?? {};
  for (const [agent, t] of Object.entries(totals ?? {})) {
    const prev = base[agent] ?? {};
    const dUsd = Math.round(Math.max(0, (t.usd ?? 0) - (prev.usd ?? 0)) * 1e6) / 1e6;
    const dTokens = Math.max(0, (t.tokens ?? 0) - (prev.tokens ?? 0));
    if (dUsd > 0 || dTokens > 0) {
      records.push({ agent, usd: dUsd, tokens: dTokens });
    }
  }
  return { records, watermark: totals };
}

// Keep only records whose agent is a fleet role (agent id starts with "fleet-").
export function fleetRecords(records) {
  return (records ?? []).filter(
    (r) => typeof r?.agent === "string" && r.agent.startsWith("fleet-"),
  );
}

// Map a fleet agent id to the bare role id in fleet.yaml (fleet-panguan → panguan).
export function budgetKey(agent) {
  return String(agent).replace(/^fleet-/, "");
}

// True when the registry role matching budgetKey(agent) is activation "judge".
// With no fleet (null or empty roles), fall back to the panguan role id.
export function isVerificationAgent(agent, fleet) {
  const key = budgetKey(agent);
  const roles = fleet?.roles;
  if (roles && roles.length) {
    const role = roles.find((r) => r?.id === key);
    return role?.activation === "judge";
  }
  return key === "panguan";
}
