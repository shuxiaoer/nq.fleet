# nq.fleet Feature Tree

> A hierarchical inventory of every feature in nq.fleet, grouped by the layer that owns it.
> Each entry names the file that implements it and says, in one line, what it does.
>
> **Live tree**: GitHub Project「nq.fleet PI」(#5) — L1/L2/L3 as issues + sub-issues,
> with `Layer` / `Area` fields. Regenerate with `node scripts/create-feature-tree.mjs`
> (idempotent; `--dry-run` previews). This page is the human-readable snapshot.

nq.fleet is three systems in one opencode plugin. The **pstack** layer (vendored under
`vendor/pstack/`, generated into `skills/`, `agents/`, `commands/`) is the capability layer:
skills, playbooks, and the worker rules that say how work is done. The **Fleet** layer
(`fleet/`) is the governance layer: ten roles with personas, autonomy ceilings, permissions,
and budgets, plus the engine that enforces them. The **Plugin** layer (`src/`) is the glue:
opencode hooks that register the agents and commands, inject the delegation table, and drive
the auto-continue loop. The split is deliberate — pstack has no concept of roles, Fleet has no
orchestrator, and the plugin is the only code that knows about both.

## How to read this tree

- **Status** — `shipped` features are on `main` today. `in progress` features are the
  overnight-run hardening work (finalized plan, code landing incrementally); they are listed
  with their target file paths so the tree stays accurate as they land.
- **Layer** — `Fleet` = `fleet/`, `Plugin` = `src/`, `pstack` = `vendor/pstack/` + generated
  trees.
- **File paths** are relative to the repository root.

## 1. Fleet layer — governance engine (`fleet/`)

The engine is deterministic functions over filesystem state under `.fleet/`, with zero new
services. Semantics are ported from the ontonexus Python fleet modules.

### 1.1 Role registry & validation

| Feature | File | Status | What it does |
|---|---|---|---|
| Role registry (single source of truth) | `fleet/fleet.yaml` | shipped | Declares the 10 roles with persona, activation, autonomy ceiling, daily budgets, and permission flags. |
| Registry loader & validator | `fleet/registry.js` | shipped | `loadFleet` parses the YAML; `validateFleet` enforces registry rules (L3 forbidden, standing ≤ 4, judge present, budget caps); `checkPermission` decides autonomy/permission per action; `isConstraintPlane` guards protected paths. |
| Autonomy rank | `fleet/scope.js` | shipped | `AUTONOMY_RANK` / `AUTONOMY_NAMES` define L0 Observe → L1 Recommend → L2 Act-with-approval → L3 Act-autonomous. |

### 1.2 Persona & delegation

| Feature | File | Status | What it does |
|---|---|---|---|
| Persona prompt builder | `fleet/agents.js` | shipped | `buildFleetAgents` registers one `fleet-<id>` agent per role; `buildFleetRolePrompt` assembles persona + pstack worker rules + skill guidance + collaboration guide; `ROLE_SKILLS` recommends pstack skills per role; judge agents get `edit: deny`. |
| Delegation metadata | `fleet/metadata.js` | shipped | `FLEET_ROLE_METADATA` holds each role's category, cost class, triggers, `useWhen`, and `avoidWhen`, rendered into the injected `<fleet-delegation-table>`. |

### 1.3 Budget

| Feature | File | Status | What it does |
|---|---|---|---|
| Budget envelope | `fleet/budget.js` | shipped | `BudgetLedger` keeps a per-day ledger under `.fleet/budget/`; `preflight` is the pre-call check (`ALLOWED` / `BUDGET_EXCEEDED` / `DEGRADED_H3`); `record` / `recordFailure` / `verificationShare` track spend and the 20% verification line; an advisory day lock guards writes. |

### 1.4 Run ledger & judge

| Feature | File | Status | What it does |
|---|---|---|---|
| Run ledger | `fleet/ledger.js` | shipped | Writes the six-piece run record under `.fleet/runs/<run_id>/` (`run.yaml`, `plan.md`, `actions.jsonl`, `evidence/`, `verdict.json`, `cost.json`); `checkComplete` is the completeness gate. |
| Judge bench | `fleet/judge.js` | shipped | `judge` is a fail-closed gate sequence (author ≠ judge, evidence present, engine runnable); `judgeSwarm` aggregates N independent verifiers; `isStale` binds a receipt to a commit SHA; `verifierProviders` lists independent families. |
| Judge engine | `fleet/engine.js` | shipped | `DeterministicEngine` evaluates acceptance criteria against evidence (no LLM); `LLMEngine` is a fail-closed stub; `createEngine` picks one. |
| Receipt chain | `fleet/receipt.js` | shipped | `ReceiptLedger` chains receipts through `prev_hash`; `verify` / `chain_valid` check the record offline. |

### 1.5 Demand & report

| Feature | File | Status | What it does |
|---|---|---|---|
| Demand gate | `fleet/demand.js` | shipped | `evaluate` returns `writer_allowed` / backlog / stale from the open `auto/*` PRs (cap + WIP + staleness); `triageActions` lists close/review actions. |
| Daily report | `fleet/report.js` | shipped | `buildReport` collects the human queue, the spend/verification split, and the demand status; `renderMarkdown` formats it; `writeReport` writes `.fleet/latest.md` and `.fleet/daily/<day>.md`. |

### 1.6 Overnight queue & optimization

| Feature | File | Status | What it does |
|---|---|---|---|
| Overnight queue | `fleet/queue.js` | shipped | Read/write facade for `.fleet/queue/overnight-queue.yaml` (JSON fallback): `listTasks`, `addTask`, `policy`, `roleMap`, `summaryRows`, plus a built-in YAML parser. |
| Axis seeding | `fleet/optimize.js` | shipped | Reads `.fleet/axes/ontology-axes.yaml`; `planSeeds` turns RED/YELLOW axes into low-risk queue tasks; idempotent by `source=fleet-optimize:<axis>`. |

### 1.7 Multi-terminal sessions

| Feature | File | Status | What it does |
|---|---|---|---|
| File-ownership registry | `fleet/sessions.js` | shipped | `SessionRegistry` over `.fleet/sessions/<id>/manifest.json`: `claim` / `release` / `heartbeat` / `sweep` / `ownerOf` / `list`, lock-protected, so parallel terminals never collide on a file. |

### 1.8 Shared primitives

| Feature | File | Status | What it does |
|---|---|---|---|
| Atomic journal | `fleet/journal.js` | shipped | `atomic_write` (tempfile + rename), `append_jsonl`, `read_jsonl` — the crash-safe write primitives every engine module reuses. |
| Path helpers | `fleet/paths.js` | shipped | `fleetRoot`, `fleetDataDir`, `defaultFleetYaml` resolve the package `fleet/` dir and the project `.fleet/` dir. |

### 1.9 Governance tools

| Feature | File | Status | What it does |
|---|---|---|---|
| Governance tools | `fleet/tools.js` | shipped | `createFleetTools` exposes ten tools: `fleet_registry`, `fleet_ledger`, `fleet_budget`, `fleet_demand`, `fleet_report`, `fleet_judge`, `fleet_queue`, `fleet_waves`, `fleet_precheck`, `fleet_checkpoint`. |

### 1.10 AI explanation levels (Karpathy 4-level model)

| Feature | File | Status | What it does |
|---|---|---|---|
| STE100 checker (L1) | `fleet/ste100.js` | shipped | Deterministic, dependency-free readability checker: `splitSentences`, `passiveVoice`, `multiIdea`, `ruleCoverage`, `score`. Grades text against ASD-STE100 rules (one idea per sentence, short operation sentences, active voice); quotes/citations exempt. Palantir original 0.82 vs rewrite 1.00. |
| STE100 skill (L1) | `fleet/skills/ste100/SKILL.md` | shipped | The STE100 rule set + Measure-it command + bilingual before/after; auto-registers as `/ste100`. |
| Diagram skill (L2) | `fleet/skills/diagram/SKILL.md` + `fleet/diagram.js` | shipped | Structure → diagram decision table + Mermaid validator (`pickDiagramType`, `validateMermaid`); turns a multi-read flow into a glanceable diagram. |
| HTML explain skill (L3) | `fleet/skills/html-explain/SKILL.md` | shipped | Self-contained interactive single-file HTML explainer (Stitch tokens, WCAG 2.2 AA, no CDN); layout-pattern table + a11y checklist. |
| Explainer video skill (L4) | `fleet/skills/explainer-video/SKILL.md` | shipped | 3Blue1Brown-style script + storyboard + render pipeline + no-key fallback; voice render is human-only. |
| Native skill loader | `src/fleetSkills.js` | shipped | `buildFleetSkillsCommands(root)` scans `fleet/skills/*/SKILL.md` and registers each as a `/<name>` command; wired in `src/index.js`. |

## 2. Plugin layer — hooks & tools (`src/`)

The plugin is the only code that knows about both the Fleet engine and the pstack capability
layer. `src/plugin.js` exports one default function; `src/index.js` does the wiring.

| Feature | File | Status | What it does |
|---|---|---|---|
| Plugin entrypoint | `src/plugin.js` | shipped | Single default export that calls `createPlugin`; opencode treats each named export as a plugin. |
| Hook wiring | `src/index.js` | shipped | `createPlugin` wires `config` (agents + commands + skills path), `command.execute.before`, `chat.message`, `experimental.chat.system.transform` (delegation table + sticky block), `experimental.session.compacting`, `tool.execute.before` (worker-rule injection), and `event` (`session.idle` loop tick + luban PR monitor). |
| Auto-continue loop | `src/loop.js` | shipped | `createLoop` exposes `arm` / `cancel` / `status` / `tick`; 8s cooldown; ticks on `session.idle`; `continuation` builds the re-prompt; `LOOP_MARKER` guards self-ticks. |
| pstack tools | `src/tools.js` | shipped | `createTools` exposes five tools: `pstack_history`, `pstack_models`, `pstack_doctor`, `pstack_decision_log`, `pstack_worktree_audit`. |
| Agent builder | `src/agents.js` | shipped | `buildAgents` registers `poteto-agent`, `comment-sicko`, and one agent per configured pstack model role. |
| Command builder | `src/commands.js` | shipped | `buildCommands` + `commandTemplate` turn manifest entries into `@path` + `$ARGUMENTS` templates; `parseLoopArgs` parses `/pstack-loop` flags. |
| Command templates | `src/extras.js` | shipped | `EXTRAS` holds the 15 plugin command templates (9 `/pstack-*` + 6 `/fleet-*`). |
| Model roles | `src/models.js` | shipped | `readModels` parses `pstack-models.json`; `roleAgents` maps each role to an agent; `modelFor` resolves a role's model. |
| Sticky & loop state | `src/store.js` | shipped | `createStore` persists sticky mode and armed loops to `state.json` via atomic write. |
| Path helpers | `src/paths.js` | shipped | `packageRoot`, `opencodeConfigDir`, `stateDir`, `modelsPath`, `atPath`. |
| Transcript access | `src/history.js` | shipped | `fetchMessages`, `renderTranscript`, `countMessages` read the session transcript through the opencode client. |

## 3. pstack layer — capabilities (`vendor/pstack/` + generated trees)

pstack is pinned in `UPSTREAM.json` (upstream `cursor/plugins`, plugin `0.15.51`) and vendored
verbatim under `vendor/pstack/`. `scripts/build.mjs` generates `skills/`, `agents/`,
`commands/`, `docs/`, and `manifest.json` from that snapshot plus the adaptation rules in
`adapters/`.

| Feature | File | Status | What it does |
|---|---|---|---|
| Skills | `skills/` (from `vendor/pstack/skills/`) | shipped | 60 skills, 24 of them `principle-*` skills you can name mid-task. |
| Playbooks | `skills/poteto-mode/playbooks/` | shipped | 22 playbooks (`bug-fix`, `feature`, `shipping`, `investigation`, `autopilot-full`, …). |
| Worker rules | `skills/poteto-mode/worker.md` | shipped | Rules every pstack worker follows: kickoff first line, PRs open ready for review, fixed PR-body headings. |
| poteto-agent | `agents/poteto-agent.md` | shipped | The pstack delegate for code work and helper tasks. |
| Model-role agents | `agents/` + `src/models.js` | shipped | One agent per configured pstack role (bug-fix, perf-issue, arena runners, …). |
| Build pipeline | `scripts/build.mjs` + `adapters/` | shipped | Generates the output trees from the vendored snapshot and adaptation rules; `scripts/check.mjs` fails on drift. |

## 4. Overnight-run hardening (in progress)

Six suggestions from an overnight long-task run, mapped onto the engine's existing modules and
the plugin's hook surface. Finalized plan in `.omo/plans/nq-fleet-governance-hardening.md`;
code lands incrementally, one atomic commit per verified increment. New modules are
deterministic with injected I/O for tests, and take the project directory as a parameter.

| Feature | File | Status | What it does |
|---|---|---|---|
| Wave engine | `fleet/waves.js` | in progress | `loadWaves`, `addWave`, `waveState`, `waveReady`, `checkWaveGates`, `nextReadyWave`, `detectCycle` — waves in `.fleet/queue/waves.yaml`; a wave runs only when every `depends_on` wave is `done`; cycle detection guards deadlocks. |
| Dependency pre-check | `fleet/deps.js` | in progress | `probeDeps` (import probe), `installDeps` (npm via injected runner), `precheckWave` composes probe → install → re-probe; blocks the wave on a failed install. |
| Stall recovery | `fleet/recover.js` + `fleet/queue.js` | in progress | `deliverableOnDisk`, `acceptancePasses`, `recoverTask`, `recoverQueue` plus `queue.setStatus` — on `session.idle`, mark a stalled `running` task `done` when deliverable + acceptance are confirmed (mark-after-success). |
| Run checkpoint | `fleet/ledger.js` | in progress | `writeCheckpoint`, `loadCheckpoint`, `resumeRun` — atomic `checkpoint.json` at each wave end; resume a run after a power cut. |
| Decision rights | `fleet/agents.js` | in progress | `buildDecisionRightsSection` renders the autonomy ceiling, permission flags, may-decide-autonomously list, and escalate-to-human list into every fleet role prompt. |
| Loop heartbeat | `src/loop.js` | in progress | `startHeartbeat` / `stopHeartbeat` timer-driven tick so the loop survives a turn-end-stop (no `session.idle` event); armed on `/pstack-loop`, stopped on cancel/complete. |
| New governance tools | `fleet/tools.js` | shipped | `fleet_queue`, `fleet_waves`, `fleet_precheck`, `fleet_checkpoint` — added as tools only, so the 97-command count stays pinned. |
| Hook wiring | `src/index.js` | in progress | `session.idle` → `recoverQueue`; `tool.execute.before` → append decision-rights block to pstack prompts; `/pstack-loop` → `startHeartbeat`, cancel → `stopHeartbeat`. |

## 5. Counts at a glance

| Surface | Count | Source |
|---|---|---|
| Fleet roles | 10 | `fleet/fleet.yaml` |
| Skills | 60 (24 `principle-*`) + 4 native (`fleet/skills/`) | `manifest.json` + `fleet/skills/` |
| Playbooks | 22 | `manifest.json` |
| Commands | 97 (60 skills + 22 playbooks + 15 plugin) + 4 native (`/ste100` `/diagram` `/html-explain` `/explainer-video`) | `manifest.json` + `src/fleetSkills.js` |
| Base agents | 12 (10 Fleet + `poteto-agent` + `comment-sicko`) + model-role agents | `src/agents.js`, `fleet/agents.js` |
| Tools | 15 (5 pstack + 10 fleet) | `src/tools.js`, `fleet/tools.js` |

> The README's "10 tools" line predates `fleet_judge` and the four governance tools; the plugin registers 15 today.
