// Append-only JSONL ledger of every task dispatch the plugin sees. The fleet
// dispatch guard rewrites category-only calls onto a fleet role; this ledger is
// the observable that tells us whether the rewrite is landing on the right role
// and where the default category->role map needs tuning.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { stateDir } from "./paths.js";

export function dispatchLedgerPath(dir = stateDir()) {
  return join(dir, "dispatches.jsonl");
}

// One line per dispatch. Callers pass the facts; ts is stamped here so the
// clock is the only thing the ledger owns.
export function recordDispatch(entry, dir = stateDir()) {
  const file = dispatchLedgerPath(dir);
  mkdirSync(dir, { recursive: true });
  const line = JSON.stringify({ ts: new Date().toISOString(), ...entry });
  appendFileSync(file, line + "\n");
}

export function readDispatches({ dir = stateDir(), limit = 50 } = {}) {
  const file = dispatchLedgerPath(dir);
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  return lines
    .slice(-limit)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

// Count by guardAction and by resolved role, for the observe->optimize loop.
export function summarizeDispatches({ dir = stateDir(), limit = 500 } = {}) {
  const rows = readDispatches({ dir, limit });
  const byAction = {};
  const byRole = {};
  for (const row of rows) {
    const action = row.guardAction || "unknown";
    byAction[action] = (byAction[action] ?? 0) + 1;
    const role = row.subagent_type || row.category || "-";
    byRole[role] = (byRole[role] ?? 0) + 1;
  }
  return { total: rows.length, byAction, byRole, recent: rows.slice(-5).reverse() };
}
