# nq.fleet

[![CI](https://img.shields.io/badge/CI-pending-lightgrey)](https://github.com/shuxiaoer/nq.fleet/actions)
[![npm v0.2.0](https://img.shields.io/badge/npm-v0.2.0-blue)](https://www.npmjs.com/package/nq.fleet)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/shuxiaoer/nq.fleet?style=social)](https://github.com/shuxiaoer/nq.fleet/stargazers)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

> The AI Fleet governance plugin for opencode. 11 alien roles, 60 skills, 22 playbooks, one orchestrator.

**中文文档**: [README.zh.md](./README.zh.md) — 简体中文版，面向中国开发者。

nq.fleet is three systems in one plugin. **pstack**, Lauren Tan's engineering rigor stack, brings the skills and playbooks. The **Fleet layer** adds eleven roles with personas, permission boundaries, autonomy ceilings, and daily budgets. **Sisyphus**, the orchestrator from oh-my-openagent, reads the Fleet delegation table and sends each task to the role whose domain matches. This is an independent open-source port, MIT licensed, not affiliated with Cursor.

## Two installs, three capabilities

nq.fleet ships three capabilities in one repo. Two are installed separately; the third is optional and advanced.

| Capability | Tool | Install |
|---|---|---|
| AI fleet governance (opencode plugin) | `nq.fleet` (npm) | `opencode plugin nq.fleet` |
| Multi-repo workspace CLI | `nq.fleetcli` | `node scripts/install-cli.mjs` (from a clone) |
| Operational dashboard (optional, advanced) | `fleet/ontology.py` (Python) | from a clone; needs ontoloom + Postgres |

The plugin stays pure Node; the CLI is a Python+zsh terminal tool, not bundled into the npm package. Both share one governance philosophy — irreversible actions stay human-only. See the [CLI README](./tools/nq.fleetcli/README.md) and the step-by-step [Tutorial](./tutorial/tutorial.md).

**The dashboard is optional.** The fleet plugin is complete without it: `opencode plugin nq.fleet` gives you all 11 roles, 60 skills, 22 playbooks, the 15 tools, `/pstack-loop`, the judge, and the budget engine. The dashboard is a read-only operational surface for inspecting the fleet; it does not run the fleet, and the fleet does not import it. It needs Python 3.11+, the `ontoloom` package, and a Postgres `ontoloom` database (default `127.0.0.1:6436`); those are not part of the npm install. See [fleet/docs/ontology/README.md](./fleet/docs/ontology/README.md). To use only the fleet, skip `python3 fleet/ontology.py` and the `test:ontology` script.

<a href="./assets/nq.fleet-poster.png"><img src="./assets/nq.fleet-poster.png" alt="nq.fleet launch poster" width="520"></a>

## Why nq.fleet?

A plain coding agent is one generalist with no fixed duties and no spending limit. pstack gives that generalist discipline. nq.fleet gives it an org chart: named roles, each with a human owner, a budget, and a line it cannot cross.

| | Plain LLM session | pstack only | nq.fleet (Fleet + pstack) |
| --- | --- | --- | --- |
| Who does the work | One generalist | `poteto-agent` plus one agent per model role | 11 Fleet personas beside the pstack agents, each with its own prompt and model |
| How work is routed | You re-explain every task | You pick the skill or playbook | The orchestrator reads the delegation table and matches the request to a role by intent |
| Spend control | None | None | Per-role daily caps inside a fleet-wide envelope, with a preflight check and a per-day ledger |
| Permission boundary | Session-wide | Session-wide | Per role. The permission check refuses merge, publish, prod-data writes, and constraint-plane edits |
| Verification | Self-report | Real-artifact checks through playbooks | The same checks, plus an independent judge with SHA-bound receipts |
| Unattended runs | Drift | Bounded `/pstack-loop` | Run ledgers, budget tracking, and a daily report behind the loop |

## Three-System Architecture

```
+----------------------------------------------------------------------------+
| oh-my-openagent (framework)                                                |
| Sisyphus, the orchestrator, reads the Fleet delegation table, matches the  |
| request to a role by semantic intent, and dispatches with the task tool    |
+-------------------------------------+--------------------------------------+
                                      | task(subagent_type="fleet-<roleId>")
+-------------------------------------v--------------------------------------+
| nq.fleet Fleet (governance)                                                |
| fleet.yaml is the single source of truth: 11 roles, personas, autonomy,    |
| permissions, budgets                                                      |
| registry -> permission check -> budget preflight -> run ledger            |
|           -> judge verdict and receipt -> daily report                     |
+-------------------------------------+--------------------------------------+
                                      | every role loads skills with skill()
+-------------------------------------v--------------------------------------+
| pstack (capabilities)                                                      |
| 60 skills, 22 playbooks, worker rules, poteto-agent, model-role agents     |
+----------------------------------------------------------------------------+
```

<a href="./assets/nq.fleet-fusion-poster.png"><img src="./assets/nq.fleet-fusion-poster.png" alt="nq.fleet three-system fusion" width="520"></a>

Three facts make the wiring work:

- **The delegation table is injected, not configured.** On every turn the plugin pushes a `<fleet-delegation-table>` block into the system prompt through opencode's `experimental.chat.system.transform` hook. Each role lists its domains and triggers, written for semantic matching rather than keywords.
- **Every role is also a plain opencode agent.** The `config` hook registers `fleet-<roleId>` for all eleven roles, so you can spawn one by name from any session, with or without an orchestrator: `task(subagent_type="fleet-luban", prompt="...")`.
- **Fleet roles and oh-my-openagent agents share the fan-out.** The table tells Sisyphus that Fleet roles and the built-ins (`oracle`, `librarian`, `explore`, `metis`, `momus`) can be dispatched in parallel. nq.fleet does not bundle oh-my-openagent; install it separately if you want Sisyphus to do the routing.

## Fleet Roles (11 alien personas)

Every role is a person, not a function name. Its persona, human owner, autonomy ceiling, budget, and scorecard dimension live in [`fleet/fleet.yaml`](./fleet/fleet.yaml), the single source of truth.

| Agent | Persona | Activation | Autonomy | Model | $/day | Specialty |
| --- | --- | --- | --- | --- | --- | --- |
| `fleet-xiaomantou` | 小馒头, "little steamed bun" | standing | L1 | `pangu/deepseek-v4.1-flash` | 0.80 | Full-stack delivery: small features, prototypes, MVPs, end-to-end closure |
| `fleet-ningque` | 寕缺, the CTO | standing | L2 | `pangu/Pangu_505B_ultra` | 2.50 | Architecture, tech selection, decoupling, three-system fusion |
| `fleet-tingtingyuli` | 亭亭玉立, "standing graceful" | on-demand | L1 | `pangu/Pangu_505B_ultra` | 0.80 | UI and UX: visual design, interaction, page layout |
| `fleet-zhuomuniao` | 啄木鸟, the woodpecker | standing | L2 | `pangu/Pangu_505B_ultra` | 1.50 | Repository governance: code review, quality, technical debt, lint |
| `fleet-luban` | 鲁班, Lu Ban the master craftsman | standing | L2 | `pangu/deepseek-v4-pro` | 1.00 | Engineering: implementation, refactoring, module splits |
| `fleet-moke` | 墨客, "man of letters" | rotating | L1 | `pangu/glm-5.4` | 0.80 | Spec-driven development: OpenSpec changes, PRDs, technical docs |
| `fleet-huashi` | 画师, the painter | on-demand | L2 | `pangu/deepseek-v4-pro` | 0.80 | React: components, pages, front-end coding |
| `fleet-suanpan` | 算盘, the abacus | on-demand | L1 | `pangu/deepseek-v4-pro` | 0.80 | Demand gate: backlog checks, admission, priority |
| `fleet-maotouying` | 猫头鹰, the owl | on-demand | L0 | `pangu/glm-5.4` | 0.30 | Engineering insight: code review, architecture audit, risk discovery |
| `fleet-panguan` | 判官, the judge | judge | L0 | `pangu/glm-5.4` | 0.80 | Independent verdicts: receipt verification, ledger checks |
| `fleet-yanzhe` | 燕子, the swallow | on-demand | L1 | `cannbot/glm-5.4` | 0.80 | Visual analysis: vision, multimodal, visual-consistency, screenshot analysis |

Activation decides when a role exists. **Standing** roles are always on, and the registry allows at most four. **Rotating** and **on-demand** roles are spawned when a task matches their domain. The **judge** is always L0, never counts toward the standing limit, cannot open a PR, and its agent is registered with `edit: deny`.

Each role's prompt is built from its persona and permission boundary in `fleet.yaml`, the pstack worker rules, a short list of pstack skills recommended for its function, and a collaboration guide (insight hands off to engineering, architecture hands off to engineering, any role can hand its output to the judge).

## Quick Start

**1. Install.** Two paths. The package is on npm, so one command installs it:

```bash
opencode plugin nq.fleet
```

To install from source instead (to run a checkout, or before the package existed), clone the repo, install deps, and run the configurator, which points opencode at the entry file for you:

```bash
git clone https://github.com/shuxiaoer/nq.fleet
cd nq.fleet && npm install
node scripts/install-plugin.mjs            # this project's opencode.json
node scripts/install-plugin.mjs --global   # every project (~/.config/opencode/opencode.json)
```

The configurator writes an absolute `file://` entry (the form opencode's loader accepts), backs up `opencode.json` to `.bak`, and is safe to re-run. To wire it by hand instead, add `"plugin": ["file:///absolute/path/to/nq.fleet/src/plugin.js"]` to `opencode.json` (or `plugins` for builds that read that key). Restart opencode after changing the file.

**2. Map models to roles (once).** Run `/setup-pstack` in the opencode TUI. It lists the models `opencode models` prints, asks for a budget, and writes `~/.config/opencode/pstack-models.json`. Any role you leave out runs on the parent chat's model.

**3. Confirm, then dispatch.** Run `/pstack-doctor` to see what the plugin loaded and `/fleet-status` to print the role table with any validation errors. Then give the orchestrator a task:

```text
Design the auth module. Write the spec first, then implement it.
```

With oh-my-openagent loaded, Sisyphus reads the delegation table and sends the spec to `fleet-moke`, the architecture to `fleet-ningque`, and the implementation to `fleet-luban`. To call a role yourself, name it:

```text
Use fleet-luban to extract the retry logic in src/client.js into its own module. Open a PR, do not merge.
```

Invoke commands from the TUI. `opencode run "/skill"` sends plain text rather than a command, so the skill does not load that way.

## What it registers

Loading the plugin gives you, with no other setup:

- **109 commands**: 60 skills (24 of them `/principle-*` skills you can name mid-task), 22 playbooks under `/pstack-*`, 15 plugin commands (9 `/pstack-*` and 6 `/fleet-*`), and 12 Fleet-native skills (`/ambition`, `/diagram`, `/html-explain`, `/explainer-video`, `/search-optimize`, `/ste100`, `/wechat-publish`, `/free-first-model-config`, `/judge-rubric`, `/verification-boundary`, `/property-test`, `/browser-evidence`).
- **13 agents out of the box**: the 11 Fleet roles plus `poteto-agent` for code work and `comment-sicko` for comment review. Each pstack model role you configure adds one more agent; a list role adds one per entry.
- **15 tools**: 5 pstack tools (`pstack_history`, `pstack_models`, `pstack_doctor`, `pstack_decision_log`, `pstack_worktree_audit`) and 10 Fleet tools (`fleet_registry`, `fleet_ledger`, `fleet_budget`, `fleet_demand`, `fleet_report`, `fleet_judge`, `fleet_queue`, `fleet_waves`, `fleet_precheck`, `fleet_checkpoint`).
- **Sticky poteto mode** and a **bounded loop** (`/pstack-loop`, `/pstack-loop-cancel`, `/pstack-off`).

Every command, what it attaches, and whether it is a skill, playbook, or plugin command is indexed in [`commands/README.md`](./commands/README.md).

## HarmonyOS & ArkTS capability

Opening a HarmonyOS project (detected by an `app`-declaring `build-profile.json5`) automatically wires the official ArkTS rule pack, the bundled `deveco-*`/`hmos-*` skills, the `deveco-mcp` and `harmonyos_developer_knowledge` servers, and a system-prompt block that says how to write and verify `.ets`. A general repo receives nothing, and a user's own MCP entry always wins. Details in [`fleet/docs/harmonyos-capability.md`](./fleet/docs/harmonyos-capability.md).

## Model Roles

opencode's `task` tool has no per-call model, so pstack's per-role mapping becomes one agent per role. `/setup-pstack` writes `pstack-models.json`; the plugin reads it at startup and registers agents from it.

| pstack role | Agent to spawn |
| --- | --- |
| `feature, refactoring` | `poteto-agent` |
| `bug-fix` | `pstack-agent-bug-fix` |
| `perf-issue` | `pstack-agent-perf-issue` |
| `hillclimb` | `pstack-agent-hillclimb` |
| `judgment and prose` | `pstack-agent-judgment` |
| `swarm workers` | `pstack-agent-swarm-worker` |
| `arena runners` (list) | `pstack-agent-arena-1`, `pstack-agent-arena-2`, ... one per entry |
| `arena cross-judge pool` (list) | `pstack-agent-judge`, `pstack-agent-judge-2`, ... |
| `interrogate reviewers` (list) | `pstack-agent-interrogate-1`, `pstack-agent-interrogate-2`, ... |

A role with no model, or with the value `inherit-parent` or `auto`, gets no dedicated agent; `poteto-agent` then runs on the parent chat's model. A panel role's list length sets the fan-out, so a three-entry list gives three runners. Delete a role's line to fall back to the parent model, and re-run `/setup-pstack` after changing providers.

## Fleet Governance

The Fleet layer is a small engine in [`fleet/`](./fleet/). Its semantics are ported from the Python fleet modules of the ontonexus platform, and the rules below are functions with tests behind them, not lines in a prompt.

### Autonomy levels

A role's `autonomy_max` is a ceiling. `checkPermission` refuses any action that asks for a higher level, and refuses L3 for every role.

| Level | Name | Reads as |
| --- | --- | --- |
| L0 | Observe | Read, audit, report |
| L1 | Recommend | Propose a change and open a PR |
| L2 | Act with approval | Carry a task end to end within its boundary |
| L3 | Act autonomously | Defined in `fleet/scope.js`, granted to nobody; the registry rejects a role that asks for it |

The names come from `fleet/scope.js`. Whether a role may open a PR is a separate setting in `fleet.yaml`, validated on its own.

### Permissions

- Every role may open a PR. No role may merge, publish, write production data, or edit the constraint plane. `validateFleet` fails the registry if a role sets any of those flags.
- Nine actions are human-only and return `HUMAN_ONLY`: `merge_main`, `publish_external`, `deploy_prod`, `delete_data`, `migrate_data`, `rotate_secret`, `raise_budget`, `edit_guardlist`, `release`.
- The constraint plane, which includes `fleet/fleet.yaml` and `opencode.jsonc`, is read-only for every role.

### Budget ceilings

| Ceiling | Value | Source |
| --- | --- | --- |
| Fleet, per day | $10.00 | `budget.fleet_daily_usd` |
| Standing roles, per day | $6.00 | `budget.standing_daily_usd` (the four standing roles sum to $5.60) |
| Verification share | 20% minimum | `budget.verification_share_min` |
| Per role, per day | $0.30 to $2.50 | `daily_budget_usd` on each role |

`fleet/budget.js` keeps a per-day ledger in `.fleet/budget/` and offers a preflight check: an estimate above what is left returns `BUDGET_EXCEEDED` before the provider is called. Three consecutive failures mark an agent `DEGRADED_H3`, which still allows read-only work. Verification spend is tracked separately so the 20% line is measurable. `/fleet-budget` prints the envelope and the per-agent spend.

### Delegation table injection

`fleet/metadata.js` holds each role's category, cost class, triggers, `useWhen`, and `avoidWhen`. The plugin renders those into the `<fleet-delegation-table>` block and pushes it into the system prompt on every turn, so the orchestrator can route "review this design" to `fleet-maotouying` and "write the spec" to `fleet-moke` without a keyword table. `/fleet-report` closes the loop with the human queue, the spend and verification split, and the demand gate.

### Feature tree

The L1/L2/L3 feature tree (capability domain → feature → requirement) lives in GitHub Project [nq.fleet PI](https://github.com/orgs/shuxiaoer/projects/5), not the wiki. `fleet/docs/feature-tree.md` is the human-readable snapshot; regenerate the tree with `npm run feature-tree` (idempotent).

## Use Cases

### A long task, dispatched overnight

You have a spec for a retry-with-backoff client and no time to babysit it. Sisyphus splits the work by domain: `fleet-moke` turns the spec into an OpenSpec change, `fleet-ningque` decides where the retry policy lives, `fleet-luban` writes the code, and `fleet-zhuomuniao` reviews the diff. Arm the loop and walk away:

```text
/pstack-loop Implement the retry client from the spec. Open a PR, do not merge. --max 20
```

The loop re-prompts the session on idle until the reply carries the completion phrase, and a real message from you stops it. Each recorded run keeps a ledger under `.fleet/runs/<run_id>/` (`run.yaml`, `plan.md`, `actions.jsonl`, `verdict.json`, `cost.json`), and `/fleet-ledger` reports which files are still missing. In the morning, `/fleet-report` tells you what needs a human, what was spent, and whether the PR backlog is over its cap.

### Fleet roles beside oh-my-openagent agents

One request, two kinds of workers. Ask "what would break if we rename `parseConfig`?" and Sisyphus can send `explore` to map call sites while `fleet-maotouying` audits the design and `fleet-zhuomuniao` checks repository conventions. The delegation table marks the two families as parallel-safe, so neither waits behind the other.

### Verification the author cannot fake

`fleet-luban` finishes a fix and says it works. Hand the claim to `fleet-panguan`. The judge bench refuses to score its own author (`JUDGE_IS_AUTHOR`), refuses a verdict with no artifact evidence (`EVIDENCE_EMPTY`), and fails closed when the judge is unavailable or returns something unreadable. Every verdict carries a receipt bound to the commit SHA and an input digest, so a PASS on an older commit reads as stale. Author and judge from the same model family are flagged `degraded_independence`. Read the result with `/fleet-ledger <run_id>`.

## Commands

Type a slash command in the opencode TUI. Playbooks are `/pstack-<slug>`, principle skills are `/principle-<name>`, and Fleet commands are `/fleet-<name>`.

| Command | What it does |
| --- | --- |
| `/poteto-mode <task>` | Turn on sticky pstack style for the session; ends with `/pstack-off` |
| `/setup-pstack` | Pick a model per pstack role and write `pstack-models.json` |
| `/pstack-doctor` | Report what the plugin registered and which upstream features are gaps |
| `/pstack-status` | Show sticky mode, loop state, and resolved model roles |
| `/pstack-loop <goal> [--max N] [--until "PHRASE"]` | Re-prompt on idle until the reply says the completion phrase (default 20 iterations) |
| `/pstack-loop-cancel` | Stop the armed loop |
| `/pstack-history`, `/pstack-decision-log`, `/pstack-worktree-audit` | Read the session transcript, append to a decision log, classify git worktrees |
| `/pstack-bug-fix`, `/pstack-feature`, `/pstack-shipping` | The everyday playbooks |
| `/pstack-autopilot-full`, `/pstack-investigation`, `/pstack-opening-a-pr` | Overnight, research, and PR playbooks |
| `/principle-prove-it-works`, `/principle-fix-root-causes`, ... | 24 principles you can name mid-task |
| `/fleet-status` | Print the role table, standing and judge counts, validation errors |
| `/fleet-budget` | Remaining budget, verification share, degraded agents |
| `/fleet-demand` | `writer_allowed`, backlog of `auto/*` PRs, stale PRs |
| `/fleet-ledger [run_id]` | List runs or inspect one run's goal, evidence, verdict, and cost |
| `/fleet-judge` | Run an independent judge verdict with author != judge, SHA binding, and a receipt |
| `/fleet-report` | Daily report: items for a human, spend, demand status |

The gap list for the Cursor-to-opencode port (what replaced the Cursor-only cleanup command, scheduled automations, cloud agents, and the rest) is in [`docs/harness/opencode.md`](./docs/harness/opencode.md).

## Optional operational dashboard (advanced)

The dashboard is a read-only HTML surface generated from a fleet ontology loaded into ontoloom and queried through OLDK. It is optional: the plugin's fleet functionality above does not depend on it.

- Run: `python3 fleet/ontology.py --all`. In this workspace the interpreter is `/Volumes/codebase/ontonexus/.venv/bin/python`; it needs `pyyaml`, `psycopg2`, and `ontoloom`, plus Postgres on `127.0.0.1:6436` (db `ontoloom`).
- The ontology explorer is `/ontology.html` (class graph + real instances); quick queries use `python3 fleet/ontology.py --find/--get/--links/--traverse`.
- The showcase deck is `/deck.html` (16 slides, FDE-deck style; ← → to navigate, O for overview, F for fullscreen). It includes the G1–G15 公众号 article index.
- Artifacts: `.fleet/ontology/dashboard.html`, `queries.json`, `counts.json`; the optimization report is `fleet/docs/ops/ontology-optimization-2026-12-19.md`.
- It is read-only: no writes to `.fleet/` or `fleet.yaml`, no server in the plugin core, no JavaScript in the page.
- If you only want the fleet, you do not need any of this. `npm run verify` (Node check + tests + smoke) does not touch the dashboard.

## Development

You need Node 20 or later.

```bash
npm install
npm run build          # regenerate skills/, agents/, docs/, commands/, manifest.json
npm run check          # parity, leftover Cursor constructs, frontmatter, determinism, counts
npm test               # unit tests on a fake host, no opencode needed
npm run test:fleet     # Fleet engine tests only
npm run smoke          # a real opencode server against src/plugin.js
npm run verify         # check + tests + both smoke runs
```

Three trees, three rules. `vendor/pstack/` is a verbatim upstream snapshot: never edit it. `adapters/` holds every adaptation. `skills/`, `agents/`, `docs/`, `automations/`, `commands/`, and `manifest.json` are build output: never edit them by hand. If a generated file is wrong, fix the rule or override and rebuild. See [`AGENTS.md`](./AGENTS.md) and [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## Architecture & Community

- [`fleet/docs/architecture.md`](./fleet/docs/architecture.md) — three-system fusion architecture deep-dive
- [`fleet/docs/software-factory.md`](./fleet/docs/software-factory.md) — the software-factory upgrade analysis: what upstream pstack contains, what we adopted, what we rejected
- [`fleet/docs/community-strategy.md`](./fleet/docs/community-strategy.md) — community influence strategy and 90-day execution plan

## Upstream & Provenance

This port pins pstack in [`UPSTREAM.json`](./UPSTREAM.json): upstream `cursor/plugins`, path `pstack`, commit `6806285baa693aa11896f68bdb1b9d12d54ff779` (2026-12-31), plugin version `0.15.51`. The pinned tree is byte-identical to the previous pin, so the vendor volume did not move; only provenance did. `scripts/vendor.mjs` re-pulls the pinned upstream, and `scripts/check.mjs` fails when generated output drifts from the build or an unadapted Cursor construct survives.

The Fleet layer is nq.fleet's own addition: `fleet.yaml` as the role registry, `registry.js` for loading and permission checks, `agents.js` for the persona prompt builder, `metadata.js` for the delegation table, `tools.js` for the ten governance tools, and `budget.js`, `ledger.js`, `judge.js`, `demand.js`, `report.js`, `queue.js` for the engine. The engine's semantics are ported from the ontonexus Python fleet modules.

## License

MIT. Copyright (c) 2026 Lauren Tan (pstack upstream). Fleet additions and opencode adaptations are MIT as well. See [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE).
