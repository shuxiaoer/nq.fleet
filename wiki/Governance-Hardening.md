# Governance Hardening

nq.fleet's governance engine was hardened after the OntoLoom OS overnight run (2026-12-08) produced 6 AI-fleet optimization suggestions. Each suggestion is mapped to a deterministic function in the fleet engine — rules as code, not prompt slogans.

## The 6 optimizations

| # | Suggestion | Implementation | File |
|---|---|---|---|
| 1 | Subagent stall recovery (disk-check) | `recoverQueue` — deliverable on disk + acceptance pass → done, no rerun | `fleet/recover.js` + `fleet/queue.js` |
| 2 | Decision delegation | `buildDecisionRightsSection` — autonomy ceiling + permissions + may-decide + escalate lists | `fleet/agents.js` |
| 3 | Wave dependency gating | `waves.js` — `depends_on` gates + cycle detection | `fleet/waves.js` |
| 4 | Auto-continue (heartbeat) | `startHeartbeat`/`stopHeartbeat` — timer-driven, survives turn-end | `src/loop.js` + `src/index.js` |
| 5 | Dependency pre-check | `deps.js` — import probe + install + re-probe | `fleet/deps.js` |
| 6 | Power-cut resilience | `writeCheckpoint`/`loadCheckpoint`/`resumeRun` — checkpoint + ledger | `fleet/ledger.js` |

### 1. Subagent stall recovery (disk-check)

Overnight runs stall and abort subagents, but their deliverables often land on disk. `recoverQueue` checks the disk before re-running: deliverable present + acceptance passes → mark `done`, do not re-run (mark-after-success).

- `deliverableOnDisk` — checks `task.paths` on disk (injectable `exists`).
- `acceptancePasses` — runs the acceptance checks (injectable `runner`; default = deliverable exists and is non-empty).
- `recoverTask` — `done` only when deliverable + acceptance confirmed; missing → `rerun`; present but unverified → `wait`.
- `fleet/queue.js` gains `setStatus`/`updateTask` (read → modify → atomic write).

### 2. Decision delegation

`buildDecisionRightsSection(role)` renders the decision-rights block from `fleet.yaml` (`autonomy_max` + `permissions`), never hardcoded per role. It is included in `buildFleetRolePrompt` after the persona section, and appended to pstack agent prompts by the `tool.execute.before` hook.

- Autonomy ceiling (L0 observe / L1 recommend / L2 act-with-approval).
- Permission flags.
- May-decide-autonomously list (cumulative by level).
- Escalate-to-human list (merge / publish / prod-data / constraint-plane + `HUMAN_ONLY` actions).

### 3. Wave dependency gating

Waves group queue tasks into ordered stages. A wave runs only when every `depends_on` wave is `done`; `detectCycle` guards against deadlock.

- `waveState` — derives done/running/todo from the queue task statuses.
- `waveReady` — ready only when every `depends_on` wave is `done`.
- `checkWaveGates` / `nextReadyWave` — per-wave readiness report / next ready wave.
- `detectCycle` — DFS cycle detection over `depends_on`.

### 4. Auto-continue (heartbeat)

`src/loop.js` gains `startHeartbeat`/`stopHeartbeat` (injectable interval functions, `heartbeatMs` default 60_000, env `PSTACK_LOOP_HEARTBEAT_MS`). The heartbeat iterates armed sessions and calls `tick` (all guards reused), self-stopping when none remain. `src/index.js` starts it on `/pstack-loop`, stops it on `/pstack-loop-cancel`, and resumes it on plugin restart.

### 5. Dependency pre-check

`fleet/deps.js` probes a wave's `deps` before it runs:

- `probeDeps(required, { resolver })` — checks each module name via an injected resolver (default = a find_spec-style `createRequire` + `require.resolve` import probe) → `{ ok, missing, present }`.
- `installDeps(missing, { runner, cwd })` — installs missing modules via an injected runner (default = `npm install --no-audit --no-fund`) → `{ ok, installed, failed }`.
- `precheckWave(wave, { resolver, runner, cwd })` — composes probe → install → re-probe; blocks the wave on a failed install or modules still missing.

Install is explicit (tool-triggered), never silent — nothing installs at import time.

### 6. Power-cut resilience (checkpoint + ledger)

`fleet/ledger.js` gains checkpoint functions so a power cut can resume:

- `writeCheckpoint(runDir, { wave, status, artifacts })` — atomic `checkpoint.json` + ledger action.
- `loadCheckpoint(runDir)` — reads the checkpoint back.
- `resumeRun(runDir)` — derives the next wave from the checkpoint + `plan.md`.

`checkpoint.json` is not a required file, so `checkComplete` is unaffected.

## Governance tools

`fleet/tools.js` adds 4 governance tools (no new slash commands — the command count stays 97):

| Tool | What it does |
|---|---|
| `fleet_queue` | List queue tasks / set status |
| `fleet_waves` | Wave readiness gate report + cycle detection |
| `fleet_precheck` | Dependency probe + install for a wave (injected runner, no real npm) |
| `fleet_checkpoint` | Write / read / resume a run checkpoint |

## Verification

| Suite | Tests |
|---|---|
| `test/waves.test.mjs` | 7 |
| `test/recover.test.mjs` | 13 |
| `test/checkpoint.test.mjs` | 6 |
| `test/deps.test.mjs` | 12 |
| `test/plugin.test.mjs` | 20 |
| `test/loop.test.mjs` | 11 |
| `npm run verify` | green (check + tests + smoke + smoke --tarball) |

## Related

- [Feature tree](https://github.com/shuxiaoer/nq.fleet/blob/main/fleet/docs/feature-tree.md) — all features and implementation files
- [Case study](https://github.com/shuxiaoer/nq.fleet/blob/main/fleet/docs/case-study-overnight-run.md) — 6 AI-fleet optimizations → governance engine
- [Architecture](./Architecture) — the three-system fusion architecture
