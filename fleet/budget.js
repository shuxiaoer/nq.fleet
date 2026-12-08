// Fleet budget — per-agent pre-call budget envelope (run/day/fleet tiers).
//
// Design:
// - state lives on the filesystem (.fleet/budget/<day>.json), zero new services;
// - preflight decides before the provider call; over-budget is rejected up front;
// - 3 consecutive failures mark H3 (report/deterministic-only), which does not
//   block read-only work;
// - verification spend is tracked separately for the 20% verification line.
//
// Semantics ported from the ontonexus Python fleet_budget. Node has no fcntl
// flock, so the cross-process critical section is an advisory lock file with a
// stale-lock sweep — the same mutual-exclusion contract, JS-native.

import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import { atomic_write } from "./journal.js";
import { defaultFleetYaml, fleetRoot } from "./paths.js";
import { loadFleet } from "./registry.js";

const DEFAULT_FLEET_DAILY_USD = 10.0;
const DEFAULT_AGENT_DAILY_USD = 2.0;
const FAILURES_THRESHOLD = 3;
const LOCK_TIMEOUT_MS = 5000;
const LOCK_STALE_MS = 30000;

function pad2(value) {
  return String(value).padStart(2, "0");
}

export function today(day = null) {
  if (day) return day;
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function round6(value) {
  return Math.round(value * 1e6) / 1e6;
}

// Advisory cross-process lock: O_EXCL create; a lock left by a dead process is
// reclaimed after LOCK_STALE_MS. Short spin waits keep the API synchronous.
function withDayLock(root, day, fn) {
  mkdirSync(root, { recursive: true });
  const lockPath = join(root, `${day}.lock`);
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    let fd;
    try {
      fd = openSync(lockPath, "wx");
      writeSync(fd, `${process.pid}\n`);
      closeSync(fd);
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      let stale = false;
      try {
        stale = Date.now() - statSync(lockPath).mtimeMs > LOCK_STALE_MS;
        if (stale) unlinkSync(lockPath);
      } catch {
        // lock vanished between stat and unlink — retry
      }
      if (!stale && Date.now() > deadline) {
        throw new Error(`budget lock timeout: ${lockPath}`);
      }
      const wake = Date.now() + 20;
      while (Date.now() < wake) {
        /* brief spin; operations are short so contention is rare */
      }
    }
  }
  try {
    return fn();
  } finally {
    try {
      unlinkSync(lockPath);
    } catch {
      // already released
    }
  }
}

export class BudgetLedger {
  constructor(
    root = join(fleetRoot(), "budget"),
    fleetDailyUsd = DEFAULT_FLEET_DAILY_USD,
    defaultAgentDailyUsd = DEFAULT_AGENT_DAILY_USD,
    agentCaps = {},
    failuresThreshold = FAILURES_THRESHOLD,
  ) {
    this.root = root;
    this.fleetDailyUsd = Number(fleetDailyUsd) || 0;
    this.defaultAgentDailyUsd = Number(defaultAgentDailyUsd) || 0;
    this.agentCaps = { ...agentCaps };
    this.failuresThreshold = Number(failuresThreshold) || 0;
  }

  static fromFleet(path = defaultFleetYaml(), root = join(fleetRoot(), "budget")) {
    try {
      const fleet = loadFleet(path);
      const caps = {};
      for (const role of fleet.roles ?? []) {
        caps[role.id] = Number(role.daily_budget_usd ?? role.dailyBudgetUsd ?? 0) || 0;
      }
      return new BudgetLedger(
        root,
        Number(fleet.fleet_daily_usd ?? fleet.fleetDailyUsd ?? 0) || 0,
        DEFAULT_AGENT_DAILY_USD,
        caps,
      );
    } catch {
      // A missing registry must not break budget calls.
      return new BudgetLedger(root);
    }
  }

  agentCap(agent) {
    return Number(this.agentCaps[agent] ?? this.defaultAgentDailyUsd) || 0;
  }

  _empty(day) {
    return { day, fleet_usd: 0.0, agents: {}, verification_usd: 0.0, failures: {} };
  }

  _path(day) {
    return join(this.root, `${day}.json`);
  }

  _load(day) {
    const path = this._path(day);
    const state = this._empty(day);
    if (!existsSync(path)) return state;
    let data;
    try {
      data = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      return state;
    }
    if (!data || typeof data !== "object") return state;
    for (const key of Object.keys(state)) {
      if (data[key] !== undefined) state[key] = data[key];
    }
    return state;
  }

  _save(day, state) {
    atomic_write(this._path(day), JSON.stringify(state, null, 2) + "\n");
  }

  snapshot({ day = null } = {}) {
    const d = today(day);
    return withDayLock(this.root, d, () => this._load(d));
  }

  preflight(agent, estimatedUsd, { day = null } = {}) {
    const estimate = Number(estimatedUsd);
    if (!Number.isFinite(estimate) || estimate < 0) {
      return { allowed: false, reasonCode: "INVALID_ESTIMATE", remainingUsd: 0.0, degrade: "none" };
    }
    const d = today(day);
    return withDayLock(this.root, d, () => {
      const state = this._load(d);
      const fleetLeft = Math.max(0.0, this.fleetDailyUsd - Number(state.fleet_usd ?? 0));
      const agentLeft = Math.max(0.0, this.agentCap(agent) - Number(state.agents?.[agent] ?? 0));
      const failures = Number(state.failures?.[agent] ?? 0);

      if (failures >= this.failuresThreshold) {
        return {
          allowed: true,
          reasonCode: "DEGRADED_H3",
          remainingUsd: round6(Math.min(fleetLeft, agentLeft)),
          degrade: "H3",
        };
      }

      const remaining = Math.min(fleetLeft, agentLeft);
      if (estimate > remaining + 1e-9) {
        return {
          allowed: false,
          reasonCode: "BUDGET_EXCEEDED",
          remainingUsd: round6(remaining),
          degrade: "none",
        };
      }
      return {
        allowed: true,
        reasonCode: "ALLOWED",
        remainingUsd: round6(remaining - estimate),
        degrade: "none",
      };
    });
  }

  record(agent, actualUsd, { verification = false, day = null } = {}) {
    const usd = Number(actualUsd);
    if (!Number.isFinite(usd) || usd < 0) throw new Error("actual_usd must be >= 0");
    const d = today(day);
    return withDayLock(this.root, d, () => {
      const state = this._load(d);
      state.fleet_usd = round6(Number(state.fleet_usd ?? 0) + usd);
      const agents = { ...(state.agents ?? {}) };
      agents[agent] = round6(Number(agents[agent] ?? 0) + usd);
      state.agents = agents;
      if (verification) {
        state.verification_usd = round6(Number(state.verification_usd ?? 0) + usd);
      }
      this._save(d, state);
      return state;
    });
  }

  recordFailure(agent, { day = null } = {}) {
    const d = today(day);
    return withDayLock(this.root, d, () => {
      const state = this._load(d);
      const failures = { ...(state.failures ?? {}) };
      failures[agent] = Number(failures[agent] ?? 0) + 1;
      state.failures = failures;
      this._save(d, state);
      return failures[agent];
    });
  }

  reset({ agent = null, day = null } = {}) {
    const d = today(day);
    return withDayLock(this.root, d, () => {
      const state = this._load(d);
      if (agent === null) {
        Object.assign(state, this._empty(d));
      } else {
        state.agents = Object.fromEntries(
          Object.entries(state.agents ?? {}).filter(([key]) => key !== agent),
        );
        state.failures = Object.fromEntries(
          Object.entries(state.failures ?? {}).filter(([key]) => key !== agent),
        );
      }
      this._save(d, state);
      return state;
    });
  }

  verificationShare({ day = null } = {}) {
    const d = today(day);
    return withDayLock(this.root, d, () => {
      const state = this._load(d);
      const total = Number(state.fleet_usd ?? 0);
      if (total <= 0) return 0.0;
      return Number(state.verification_usd ?? 0) / total;
    });
  }
}
