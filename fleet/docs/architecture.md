# nq.fleet Architecture

> How three systems fuse into one AI Fleet governance plugin.

## 1. Overview

nq.fleet is an opencode plugin. Its entry file `src/plugin.js` exports one default
function, which calls `createPlugin()` in `src/index.js` to wire together three
systems that were built separately. pstack, vendored verbatim under
`vendor/pstack/`, is the capability layer: 60 skills (24 of them `principle-*`
skills), 22 playbooks, and the worker rules that say how work should be done. The
Fleet layer, in `fleet/`, is the governance layer: ten roles with personas,
autonomy ceilings, permissions, and daily budgets, which decide who may do the
work and within what limits. Sisyphus, the orchestrator from oh-my-openagent, is
the framework layer: it reads a delegation table and routes each part of a request
to the agent whose domain matches. The split matters because each layer owns one
concern and none of them knows about the others. pstack has no concept of roles,
Fleet has no orchestrator, and Sisyphus ships with no knowledge of Fleet roles.
Three opencode hooks in `src/index.js` are the only glue.

## 2. The Three Layers

### 2.1 Framework Layer: oh-my-openagent

nq.fleet does not bundle oh-my-openagent. opencode loads it as the npm package
`oh-my-openagent@latest` (v5.1.83 at the time of writing), named in
`~/.config/opencode/opencode.jsonc`. Its code is one bundle, `dist/index.js`,
under `~/.cache/opencode/packages/oh-my-openagent@latest/`. Line numbers change
with each release, so the functions below are cited by name only.

- **Sisyphus builds its prompt at registration.** `createSisyphusAgent()` calls
  `buildDefaultSisyphusPrompt()`, which assembles the prompt from section
  builders such as `buildOracleSection()` and `buildDelegationTable()`.
  `reconcileSisyphusRuntimePrompt()` rebuilds it only when the model running the
  session differs from the configured one.
- **The task tool dispatches by agent name or by category.** `createDelegateTask()`
  implements `task`. Its schema, `delegateTaskArgsSchema`, takes `prompt`,
  `description`, `subagent_type`, `category`, `load_skills`, `run_in_background`,
  `task_id`, and `command`, and no `model`. `resolveSubagentAgentMatch()` looks
  `subagent_type` up in the live agent list from `client.app.agents()`. An unknown
  name returns `Unknown agent: "<name>". Available agents: ...`.
- **Built-in agents.** `agentSources` lists `sisyphus`, `hephaestus`, `oracle`,
  `librarian`, `explore`, `multimodal-looker`, `metis`, `momus`, `atlas`, and
  `sisyphus-junior`. `explore` greps the codebase, `librarian` retrieves external
  documentation, `oracle` advises on hard decisions, `metis` analyzes a request
  before planning, and `momus` reviews work plans.
- **Category system.** `BUILTIN_CATEGORIES` joins `GOOGLE_CATEGORIES`
  (`visual-engineering`, `artistry`), `OPENAI_CATEGORIES` (`ultrabrain`,
  `deep-low`, `deep-high`, `quick`, `unspecified-low`, `unspecified-high`), and
  `KIMI_CATEGORIES` (`writing`). Each category carries a `config` with a `model`
  and a `variant`, so `category` picks a model tier without naming an agent.
  `advisor` is not a category, only a label in agent metadata.
- **Key constraint.** Sisyphus's own delegation table lists only agents with an
  entry in `agentMetadata`, a hardcoded object with seven keys: `oracle`,
  `librarian`, `explore`, `multimodal-looker`, `metis`, `momus`, and `atlas`.
  `collectPendingBuiltinAgents()` adds an agent to `availableAgents` only if
  `agentMetadata[agentName]` exists, and nothing in the bundle adds to that
  object. An agent registered by another plugin is callable through `task` but
  never appears in Sisyphus's table.

### 2.2 Governance Layer: nq.fleet Fleet

`fleet/fleet.yaml` is the single source of truth for the roles, and each one is
registered as the agent `fleet-<id>`. `loadFleet()` in `fleet/registry.js` parses
the file with a built-in YAML reader, `parseYaml()`, and returns a `Fleet` object
that holds the budget block and one `Role` per entry. `FLEET_ROLE_METADATA` in
`fleet/metadata.js` is the delegation metadata (category, cost, triggers, and
usage hints) that section 3.2 renders into the system prompt.

| Role id | Activation | Autonomy max | $/day | Model | Scorecard dim |
|---|---|---|---|---|---|
| xiaomantou | standing | L1 | 0.80 | pangu/deepseek-v4.1-flash | loop |
| ningque | standing | L2 | 2.50 | pangu/Pangu_505B_ultra | tdd |
| tingtingyuli | on-demand | L1 | 0.80 | pangu/Pangu_505B_ultra | multi_party |
| zhuomuniao | standing | L2 | 1.50 | pangu/Pangu_505B_ultra | repo_mgmt |
| luban | standing | L2 | 1.00 | pangu/deepseek-v4-pro | harness |
| moke | rotating | L1 | 0.80 | pangu/glm-5.4 | sdd |
| huashi | on-demand | L2 | 0.80 | pangu/deepseek-v4-pro | react |
| suanpan | on-demand | L1 | 0.80 | pangu/deepseek-v4-pro | none |
| maotouying | on-demand | L0 | 0.30 | pangu/glm-5.4 | loop |
| panguan | judge | L0 | 0.80 | pangu/glm-5.4 | none |

**Role structure.** `parseRole()` copies these fields onto a `Role`: `id`,
`name`, `activation` (`standing`, `rotating`, `on-demand`, or `judge`),
`human_owner`, `autonomy_max` (`L0` to `L2`), `daily_budget_usd`, `scorecard_dim`,
`cadence`, `model`, `playbook`, and five `permissions` flags, of which only
`can_open_pr` may be true.

**Permission system.** `fleet/scope.js` ranks the levels with `AUTONOMY_RANK`
(`L0: 0` through `L3: 3`): Observe, Recommend, Act-with-approval, and
Act-autonomous. Two functions enforce them:

- `validateFleet(fleet)` checks the registry and returns error codes such as
  `ROLE_L3_FORBIDDEN`, `ROLE_CAN_MERGE`, `NO_HUMAN_OWNER`, `STANDING_LIMIT` (more
  than four standing roles), `NO_JUDGE`, and `STANDING_BUDGET_EXCEEDED`.
- `checkPermission(fleet, roleId, requestedAutonomy, targetPath, action)` is a
  pure decision function that returns `{ allowed, reasonCode, requiresHuman }`.
  It refuses L3, any level above the role's ceiling (`AUTONOMY_EXCEEDED`), and
  `merge`, `publish`, and `write_prod_data` whatever the role asks for.

Nine actions are human-only and return `HUMAN_ONLY` with `requiresHuman: true`:
`merge_main`, `publish_external`, `deploy_prod`, `delete_data`, `migrate_data`,
`rotate_secret`, `raise_budget`, `edit_guardlist`, and `release`. The constraint
plane, the files no role may edit, is `CONSTRAINT_PLANE_PATHS`: `opencode.jsonc`,
`src/agents/harness/security/`, `fleet/judge-prompt.md`, and `fleet/fleet.yaml`,
so the registry that defines the permissions is itself protected.

**Budget engine.** `BudgetLedger` in `fleet/budget.js` keeps one JSON file per day
under `.fleet/budget/`, guarded by `withDayLock()`, an advisory lock file with a
stale-lock sweep. `BudgetLedger.fromFleet()` builds the ledger from `fleet.yaml`:

- `budget.fleet_daily_usd` (10.0) is the envelope for the whole fleet, and
  `budget.standing_daily_usd` (6.0) caps the standing roles' budgets in sum.
- `budget.verification_share_min` (0.20) is the share of spend that should go to
  verification. `record(agent, usd, { verification: true })` tags that spend so
  `verificationShare()` can measure it.
- `daily_budget_usd` on each role is that agent's cap, or `DEFAULT_AGENT_DAILY_USD`
  (2.0) when the role has none.

`preflight(agent, estimatedUsd)` is the pre-call check. It returns `ALLOWED` when
the estimate fits under the fleet envelope and the agent cap, `BUDGET_EXCEEDED`
when it does not, `DEGRADED_H3` after `FAILURES_THRESHOLD` (3) consecutive
failures, and `INVALID_ESTIMATE` for a negative or non-finite estimate.

**Judge engine.** `judge()` in `fleet/judge.js` is a gate sequence that fails
closed: every refusal writes a receipt for a `FAIL` verdict. The engine comes
from `createEngine()`, a `DeterministicEngine` by default.

```
judge(req)
  |-- authorId === judgeId ------------------> FAIL  JUDGE_IS_AUTHOR
  |-- no evidence entry with a hash --------> FAIL  EVIDENCE_EMPTY
  |-- engine throws -------------------------> FAIL  JUDGE_UNAVAILABLE
  |-- engine verdict not PASS or FAIL ------> FAIL  JUDGE_INVALID_OUTPUT
  |-- same author and judge model family ----> degraded_independence
  `-- otherwise: emitReceipt() -> receipt bound to commit SHA + input digest
```

`emitReceipt()` hashes a canonical JSON of the diff, the sorted evidence hashes,
and the acceptance criteria into `input_digest`, and stores `commit_sha` in the
receipt metadata. `ReceiptLedger` in `fleet/receipt.js` chains receipts through
`prev_hash`, so `verify()` and `chain_valid()` can check the record offline.
`isStale(receipt, currentSha)` reports a receipt bound to a different commit, and
`judgeSwarm()` passes only if every engine lane passes and none is degraded.

**Design boundary: Fleet never calls a model itself.** `LLMEngine` in
`fleet/engine.js` is a fail-closed stub (`LLM_UNAVAILABLE`), not a missing
feature. Fleet's value proposition is a deterministic, portable, zero-network
runtime that runs offline in CI and ships without secrets or external
dependencies; wiring an LLM into the judge engine would break all three. Real
LLM judging is delegated to the opencode plugin layer's `task` tool, which
dispatches an independent judge role (`fleet-panguan`, author != judge) with a
different model family — a stronger independence guarantee than an in-process
engine lane. The `DeterministicEngine` is the shipped default; it evaluates
acceptance criteria against evidence by keyword, so its receipts are only as
strong as the criteria fed to it (short, keyword-style criteria plus matching
evidence). Do not "fix" the stub by adding a model call — that is the boundary,
not a gap.

### 2.3 Capability Layer: pstack

pstack is pinned in `UPSTREAM.json` (upstream `cursor/plugins`, plugin version
0.15.51) and stored verbatim in `vendor/pstack/`. `scripts/build.mjs` generates
`skills/`, `agents/`, `commands/`, `manifest.json`, and the other output trees
from that snapshot plus the adaptation rules in `adapters/`.

- **60 skills, 22 playbooks, 24 principles.** The 22 playbooks are the files in
  `skills/poteto-mode/playbooks/` (`bug-fix`, `feature`, `shipping`,
  `investigation`, `autopilot-full`, and others). The 24 principles are
  `principle-*` skills among the 60, such as `principle-prove-it-works`.
- **poteto-agent and model-role agents.** `agents/poteto-agent.md` is the pstack
  delegate for code work. `/setup-pstack` writes `pstack-models.json`, and
  `roleAgents()` in `src/models.js` turns each configured role into one agent,
  such as `pstack-agent-bug-fix`, `pstack-agent-judgment`, or
  `pstack-agent-arena-1`.
- **worker.md rules.** `skills/poteto-mode/worker.md` holds the rules every pstack
  worker follows: the first line of a kickoff is
  `Read <path>/worker.md before anything else.`, PRs open ready for review, and
  the PR body has fixed `##` headings.
- **Skill loading.** The `config` hook adds `skills-auto/` (it holds
  `setup-pstack`) to `cfg.skills.paths` and registers every entry of
  `manifest.commands` in `cfg.command`. `commandTemplate()` in `src/commands.js`
  makes each template an `@path` mention of the skill file plus `$ARGUMENTS`.

## 3. Fusion Mechanism

Three hooks run at three different times.

```
plugin load     config hook
                  -> skills path, 97 commands, pstack agents, 10 fleet agents, 15 tools
every turn      experimental.chat.system.transform
                  -> push fleetBlock() (always), then stickyBlock() (sticky mode only)
each task call  tool.execute.before
                  -> pstack agent prompts get the worker rule; fleet-* prompts get the role prompt injected
```

### 3.1 Config Hook: Agent Registration

`createPlugin()` builds two sets of agents. `buildAgents()` in `src/agents.js`
returns the pstack agents: `poteto-agent`, `comment-sicko`, and one per model
role. `buildFleetAgents()` in `fleet/agents.js` returns one agent per Fleet role.
The `config` hook copies both into `cfg.agent` and skips any name already there,
so a user's own agent is never overwritten. The two families differ only in
their prompts: a pstack agent gets the `poteto-agent` prompt plus a one-line role
note, and a Fleet agent gets a persona prompt built from `fleet.yaml`.

`buildFleetAgents()` calls `loadFleet()` and builds `agents["fleet-" + role.id]`
with a `description`, `mode: "subagent"`, the role's `model` from `fleet.yaml`,
and a `prompt` from `buildFleetRolePrompt()`. A judge role also gets
`permission: { edit: "deny" }`. With no `pstack-models.json`, the hook registers
12 agents: `poteto-agent`, `comment-sicko`, and the ten Fleet roles.

### 3.2 System Transform: Delegation Table Injection

`experimental.chat.system.transform` runs on every turn, before the model sees
the system prompt.

```js
"experimental.chat.system.transform": async (hookInput, output) => {
  const sessionID = hookInput.sessionID;
  output.system.push(fleetBlock());
  if (!sessionID || !store.sticky(sessionID)) return;
  output.system.push(stickyBlock(root, manifest, stickyInjection));
},
```

`fleetBlock()` takes no arguments. It walks `FLEET_ROLE_METADATA` and writes one
row per role: the agent name, a one-line specialty from the `roleDescs` object
defined inside the function, and the role's triggers rendered as
`domain: phrases`. The closing lines tell the model that Fleet roles and the
oh-my-openagent built-ins (`oracle`, `librarian`, `explore`, `metis`, `momus`) can
be dispatched in parallel, and that a Fleet role is dispatched with
`task(subagent_type="fleet-<roleId>", ...)`.

The injection is unconditional. The `fleetBlock()` push comes before the sticky
check, so a session that never ran `/poteto-mode` still gets the table, and a
sticky session gets both blocks. The test `sticky poteto mode injects the skill
until /pstack-off` in `test/plugin.test.mjs` pins both cases.

oh-my-openagent registers the same hook through `createSystemTransformHandler()`.
The two do not interfere: that handler replaces the baked Sisyphus prompt inside
the system entry that holds it (`reconcileSisyphusRuntimePrompt()`) or pushes an
ultrawork message, while the nq.fleet hook only pushes its own entry.

### 3.3 Tool Execute Before: Worker Rule Injection

`tool.execute.before` runs before every tool call. The handler in `src/index.js`
returns at once unless the tool is `task`, then checks `args.subagent_type`
against `potetoAgentNames`, a set built from `poteto-agent`, every pstack agent
name that starts with `pstack-`, and every Fleet agent name that starts with
`fleet-`.

For a name in that set it changes the prompt in two places. It prepends
`Read <package root>/skills/poteto-mode/worker.md before anything else.` unless
the prompt already starts with that line, and it appends
`Read <package root>/skills/poteto-mode/SKILL.md in full before doing any work.`
unless the skill path is already present. A pstack delegate gets one more edit:
the handler appends the decision-rights block built from `PSTACK_DELEGATE_ROLE`,
unless the prompt already contains its heading (section 6).

Fleet roles are in the set as well. The hook injects the role's full prompt into
the task prompt (oh-my-openagent's `session.create` omits `agent`, so the
registered role prompt would otherwise never reach the spawned subagent), and it
prepends the worker-rule line and appends the skill path. The Fleet role prompt
already carries a decision-rights block of its own, from
`buildDecisionRightsSection()`, so the hook does not append the pstack delegate
block. Fleet roles get the worker rules a second way: `buildFleetRolePrompt()`
calls `readWorkerBody()`, which reads `worker.md`, strips its frontmatter, and
pastes the body into the agent prompt under `## pstack worker rules`. A Fleet
role cannot skip the rules, but an edit to `worker.md` reaches Fleet roles only
after opencode reloads the plugin, while pstack agents read the file on every run.

### 3.4 Semantic Intent Matching

Routing is not a keyword match, and nq.fleet has no code on that path.
`fleetBlock()` produces text, and Sisyphus, which is an LLM, reads it. The
Sisyphus prompt names this skill among its core competencies: `Parsing implicit
requirements from explicit requests`. Two properties of the table make the match
wider than a lookup would be:

- **Trigger coverage.** Each role has one to four trigger domains, and each
  domain lists several phrases written as descriptions of a situation. The
  architecture-optimization domain of `fleet-ningque` covers coupling, layering,
  boundary drawing, and how to split a module, so a request that never says
  "architecture" can still land there.
- **Overlapping domains.** A request to review code matches both
  `fleet-zhuomuniao` (repository governance) and `fleet-maotouying` (engineering
  insight). The orchestrator picks one or dispatches both. nq.fleet does not
  resolve the overlap in code.

The table is written in Chinese, the language of the trigger phrases in
`fleet/metadata.js`, so matching a request in another language relies on the
model reading across languages. Sisyphus's own table follows the same design:
`buildDelegationTable()` renders one row per trigger. Parallel dispatch is also
the orchestrator's call: `fleetBlock()` says Fleet roles and the oh-my-openagent
built-ins can run side by side, and the model decides per request.

## 4. Role Collaboration Model

`COLLAB_GUIDE` in `fleet/agents.js` is appended to every Fleet role prompt and
names these handoffs:

- Insight to engineering: findings from `fleet-maotouying` go to `fleet-luban`.
- Architecture to engineering: decisions from `fleet-ningque` go to `fleet-luban`.
- Any role to judge: findings from `fleet-maotouying`, or the output of any
  role, can go to `fleet-panguan`.

The handoffs run through the parent session. `buildFleetAgents()` sets no `tools`
or `permission.task` on a Fleet agent, and `createPlugin()` passes the
`nestedTasks` option to `buildAgents()` only. The comment in `src/agents.js`
explains why that matters: opencode disables `task` for subagents by default, and
oh-my-openagent's `buildSyncPromptTools()` sets `task: false` on the subagents it
spawns. A Fleet role therefore returns its result to the orchestrator, which
dispatches the next role. The same parent can run Fleet roles and oh-my-openagent
built-ins side by side, for example `explore` to map call sites while
`fleet-maotouying` audits a design.

## 5. Design Decisions and Trade-offs

**Fleet roles are registered as opencode agents, not only described as metadata.**
`task` resolves `subagent_type` against the agents registered with opencode, so
metadata alone leaves a role visible but not callable. Registration also binds
the role's `model` and its permission (`edit: deny` for a judge) to the agent
definition. opencode fixes a subagent's model at registration and `task` takes no
`model` argument, so registration is the only place the per-role models in
`fleet.yaml` can take effect. The cost is ten more agents in every session and
prompts that are built once, when the plugin loads.

**The delegation table is injected on every turn.** Routing has to work in a plain
session, and sticky poteto mode is an opt-in feature a user may never turn on. If
the table arrived only in sticky mode, Fleet roles would be invisible until then.
The cost is small and fixed: 28 lines of system prompt per turn in this checkout.

**Fleet is kept out of `vendor/`.** `scripts/vendor.mjs` replaces `vendor/pstack/`
wholesale when the upstream pin moves, and `AGENTS.md` marks it "never edit", so
code placed there would be lost on the next refresh. `fleet/` is a sibling
directory with its own path helpers (`fleetRoot()` and `defaultFleetYaml()` in
`fleet/paths.js`), so a refresh cannot touch Fleet and Fleet cannot alter pstack.

**`pstack-agent-*` agents exist because `task` has no per-call model.** A caller
cannot pass a model with a dispatch. pstack maps roles to models in
`pstack-models.json`, so `buildAgents()` turns each mapped role into one agent
that carries that model. A role set to `inherit-parent` or `auto` gets no agent.
Fleet roles take the same route through the `model` field in `fleet.yaml`.

**The judge is L0 and read-only.** A judge that could edit the work could repair
what it is judging and then pass it, which would erase the line between author and
judge that the receipts depend on. `validateFleet()` returns `JUDGE_NOT_L0` and
`JUDGE_CAN_OPEN_PR` for a judge that breaks the rule, and `buildFleetAgents()`
registers judge agents with `permission: { edit: "deny" }`, which opencode
  enforces at the tool layer. The judge only reports findings with a `fix` hint.

**Delivery work lives in the CLI, not in `fleet/`.** merge-watch has to run when
no opencode session is open, and it has to reach `gh` and a chat webhook. Neither
fits the plugin: `createPlugin()` runs when opencode loads the plugin, its hooks
fire on session events, and the governance layer is built to run offline without
secrets (the judge boundary in section 2.2). The sweep, its ledger, and the push
therefore live in `tools/nq.fleetcli/merge_watch.py`, beside the routing table
that already knows each repository's path and remote. `fleet/report.js` keeps the
daily report and asks the CLI for the two sections that need repository facts,
through `auto-backlog --json` and `merge-status --json` (section 8). The cost is a
port. The logic was rewritten from JavaScript to Python, so the demand gate now
exists twice: `evaluate()` in `fleet/demand.js` and `_evaluate_demand()` in
`nq.fleetcli.py`, each with its own copy of the limits 2, 10, and 72.

## 6. Extension Points

**Add a Fleet role.** Four places are involved.

1. Add an entry to `fleet/fleet.yaml`. `validateFleet()` rejects a duplicate
   `id`, an unknown `activation`, a missing `human_owner`, an `autonomy_max`
   above L2, a standing or rotating role with no `scorecard_dim`, an empty
   `cadence`, any permission flag other than `can_open_pr` set to true, more than
   four standing roles, standing budgets above `standing_daily_usd`, and a
   registry with no judge.
2. Add a key named `fleet-<id>` with a `triggers` list to `FLEET_ROLE_METADATA`
   in `fleet/metadata.js`. Without it the agent is callable but never appears in
   the delegation table.
3. Add a one-line specialty to `roleDescs` inside `fleetBlock()` in
   `src/index.js`. A role missing there gets an empty description in its row.
4. Optional: add a `ROLE_SKILLS[<id>]` entry in `fleet/agents.js` to recommend
   pstack skills to the role.

Restart opencode afterwards, because agents and prompts are built inside
`createPlugin()`. `fleet/fleet.yaml` is part of the constraint plane, so a new
role is a decision for a human, not for a role. The same governance fields are
listed in `.github/ISSUE_TEMPLATE/fleet_role_proposal.md` for proposing a role.

**Add a Fleet governance tool.** Add an entry to the object returned by
`createFleetTools()` in `fleet/tools.js`: a `description`, an `args` map, and an
`async execute(args)` that returns a string. `createPlugin()` merges the object
into `allTools`. To give it a slash command, add a template to `EXTRAS` in
`src/extras.js` and a line to `manifest.commands` in `scripts/build.mjs`, then
run `node scripts/build.mjs`.

**Add a native factory skill.** Add `fleet/skills/<name>/SKILL.md` with
`name` and `description`; `buildFleetSkillsCommands()` registers it as a command
through the config hook. Native skills sit outside the deterministic build, so
they never change the manifest counts. Keep the collision set in
`test/fleet-skills.test.mjs` updated with the new name. If the skill produces a
verification artifact, have it write through
`node fleet/longtaskctl.mjs evidence --run <id> --name <file> --file <path>` so
the judge can bind the artifact into a receipt. The current factory set is
`/judge-rubric`, `/verification-boundary`, `/property-test`, and
`/browser-evidence`; the analysis behind them is in
[`software-factory.md`](./software-factory.md).

**Extend the delegation table.** Add `{ domain, trigger }` pairs to a role's
`triggers` array in `fleet/metadata.js`. Each pair becomes one `domain: phrases`
clause on that role's row. Only `triggers` is rendered, so showing `category`,
`cost`, `keyTrigger`, `useWhen`, or `avoidWhen` means changing the `map` inside
`fleetBlock()`.

**Customize role prompts.** `ROLE_SKILLS` in `fleet/agents.js` maps a role id to
`{ primary: [skills], context: "why" }`. `COLLAB_GUIDE` holds the handoff rules,
`buildFleetPersonaSection()` decides which `fleet.yaml` fields the prompt prints,
and `buildFleetRolePrompt()` holds the common skill list, the closing
constraints, and the call to `readWorkerBody()` for the worker rules.

**Change what a role may decide.** `buildDecisionRightsSection(role)` in
`fleet/agents.js` renders the decision-rights block of a prompt, the one headed
`## 决策权（Decision Rights）`: the autonomy ceiling with its name from
`AUTONOMY_NAMES`, the five permission flags, what the role may decide on its
own, and what it must escalate to a human. Both lists are derived from
`fleet.yaml` and never written per role. The may-decide list starts with reading
and auditing, adds proposing a change at L1, adds opening a PR when
`can_open_pr` is true, and adds carrying a task end to end inside the boundary
at L2. The escalate list holds one entry for each of `merge`, `publish`,
`write_prod_data`, and `edit_constraint_plane` whose permission flag is false,
followed by the `HUMAN_ONLY_ACTIONS` from `fleet/registry.js`, one per line.

`buildFleetRolePrompt()` places the block after the persona section of every
Fleet role, so a change to `autonomy_max` or `permissions` in `fleet.yaml`
reaches the prompt with no code edit, once opencode reloads the plugin. A pstack
delegate has no `fleet.yaml` entry. It gets the block from
`PSTACK_DELEGATE_ROLE`, a fixed role at L1 that may open a PR, which the
`tool.execute.before` handler appends to its task prompt unless the heading is
already there. Changing what a pstack delegate may decide therefore means
editing `PSTACK_DELEGATE_ROLE`, and the labels for the human-only actions are in
`HUMAN_ONLY_LABELS`. The tests are the decision-rights cases in
`test/plugin.test.mjs`.

**Add a wave.** A wave groups queue task ids into one stage. Waves are stored
as a `waves:` list in `.fleet/queue/waves.yaml` under the project directory, and
each entry has an `id`, a `title`, `tasks`, `depends_on` (ids of other waves),
and `deps` (npm module names). `addWave()` in `fleet/waves.js` appends the
entry with `atomic_write()` and refuses an empty or duplicate `id`. It does not
validate `depends_on`: an id that names no wave, or a cycle of waves, is
accepted, and only `waveReady()` and `detectCycle()` report them later. The
tools pass the path of the waves file explicitly. Called with no path,
`loadWaves()` and `addWave()` fall back to `fleet/queue/waves.yaml` inside the
package, the same default `queue.js` uses for the overnight queue, and that file
does not exist in this checkout.

No wave has a status of its own. `waveState(wave, tasks)` derives it from the
queue: `done` when every task in the wave is `done`, `running` when any is
`running` or `in_progress`, and `todo` otherwise. A wave with no tasks counts
as `done` and blocks nothing. `waveReady(wave, waves, tasks)` is the gate and
returns `{ ready, reason }`: a wave is ready only when every wave in
`depends_on` exists and is `done`. `checkWaveGates()` returns one
`{ id, state, ready, reason }` row per wave, `nextReadyWave()` returns the first
`todo` wave that is ready, and `detectCycle()` returns `{ cycle, path }` from a
depth-first walk. The gate is a report. Nothing in the plugin holds a task
back; the continuation prompt asks the model to call `fleet_waves` first. The
tests are in `test/waves.test.mjs`.

**Pre-check a wave's module dependencies.** Put the npm modules a wave needs in
its `deps` field, then call `precheckWave(wave, { resolver, runner, cwd })` in
`fleet/deps.js`. It runs three steps: `probeDeps()` resolves each name and
returns `{ ok, missing, present }`, `installDeps()` installs the missing names
and returns `{ ok, installed, failed }`, and the probe runs again. The result is
`{ ok, missing, installed, reason }`. A wave with no `deps` passes without a
probe. A failed install gives `ok: false` with the reason `install failed: ...`,
and names the second probe still cannot resolve give the reason
`still missing after install: ...`. The function writes nothing to the queue or
the waves file. The `ok: false` result is the block, and the caller acts on it.

`resolver` and `runner` are injection points for tests. Without them the
defaults run for real: a `require.resolve()` probe anchored at `cwd`, and
`npm install --no-audit --no-fund <names>` with a 120 second timeout. Nothing
installs at import time. An install happens only when a caller invokes
`installDeps()` or `precheckWave()`, and through `fleet_precheck` that caller is
the model. The tests are in `test/deps.test.mjs`.

**Recover a stalled queue task.** A task left `running` by a run that died is
settled by `recoverQueue(queuePath, { root, exists, runner })` in
`fleet/recover.js`. For each `running` task it calls `recoverTask()`, which
checks the disk and returns one of three decisions. A task is marked `done`
only when both checks pass:

- `done`: every path in the task's `paths` exists and acceptance passes.
  `recoverQueue()` then calls `setStatus()` in `fleet/queue.js`.
- `rerun`: a deliverable is missing. The task goes back to `todo`.
- `wait`: the deliverable exists but acceptance is not confirmed. The status is
  left for the next cycle or for a human.

The default acceptance check only asks that each deliverable is present and not
empty: a file with a size above zero, or a directory with at least one entry.
It runs no tests. A stricter check goes in through the `runner` option, which
returns a list of `{ ok }` results, and `exists` replaces the file probe. A task
with no `paths` stays `wait` under the default runner, because an empty result
list does not pass. `setStatus()` accepts `todo`, `running`, `done`, and
`failed`; `updateTask()` patches any other field.

`createPlugin()` calls `recoverQueue()` in the `event` hook on each
`session.idle`, on `.fleet/queue/overnight-queue.yaml` under the project
directory and with the default probes. An error is caught there, and the next
idle retries. The tests are in `test/recover.test.mjs`.

**Checkpoint and resume a run.** `writeCheckpoint()` in `fleet/ledger.js` takes
`{ wave, status, artifacts }` and writes `checkpoint.json` into the run
directory through `atomic_write()`, then appends one `checkpoint` action to
`actions.jsonl`. `wave` and `status` are required, and `artifacts` defaults to
an empty list. `loadCheckpoint(runDir)` reads the file back and returns `null`
when it is absent or unparsable.

`resumeRun(runDir)` decides where a run continues after a power cut. It reads
the checkpoint and the checkboxes that `writePlan()` wrote to `plan.md`, and
returns `next`, a 1-based plan-step index or `null` when every step is done:

- With no checkpoint, `next` is the first unchecked step.
- When the checkpoint status is `done`, `complete`, `completed`, `pass`,
  `passed`, `ok`, or `success`, letter case ignored, the wave counts as
  finished and `next` is the first unchecked step after it.
- With any other status the wave is retried, and `next` is the first unchecked
  step from that wave on.

A numeric `wave` is a 1-based step index. For a string, `wave` must equal the
step text as it stands after the checkbox in `plan.md`, which includes the step
id when the plan has one (`s2 Wire the tools`, not `Wire the tools`). Waves that
match no step have no index, and the search for `next` starts at step 1.
`checkpoint.json` is not one of the `REQUIRED_FILES`, so `checkComplete()`
ignores it and a run without a checkpoint can still be complete. The tests are
in `test/checkpoint.test.mjs`.

**Change the loop heartbeat.** The heartbeat keeps an armed loop ticking when
the session never emits `session.idle`, which is what happens when a turn ends
in a stop. `createLoop()` in `src/loop.js` takes three options for it:
`heartbeatMs` (default `60_000`, overridden by the `PSTACK_LOOP_HEARTBEAT_MS`
environment variable) and the `setIntervalFn` and `clearIntervalFn` functions,
which a test can replace to fire the timer by hand.

`startHeartbeat({ directory })` opens one timer for the plugin. Each fire calls
the same `tick()` for every armed session, so the iteration cap, the cooldown,
the in-flight guard, a busy session, and the completion phrase all still apply.
A failed tick is caught and tried again on the next fire, and the timer stops
itself once no loops remain armed. `stopHeartbeat()` clears the timer and is
safe to call again. Three calls in `src/index.js` control it: the
`command.execute.before` handler starts it for `/pstack-loop` and stops it for
`/pstack-loop-cancel` when no loops remain, and `createPlugin()` starts it when
loops are armed in the persisted state at plugin load, so a plugin restart does
not silence a loop.

The continuation prompt from `continuation()` tells the model to check the wave
gates with `fleet_waves` before the next wave and to checkpoint with
`fleet_checkpoint` at each wave end. Tests for the heartbeat are in
`test/loop.test.mjs` and `test/plugin.test.mjs`.

**Call the overnight-run engine from a tool.** Four of the ten Fleet tools are
the model-facing surface of the entries above. They are tools only: none has a
template in `EXTRAS` or an entry in `manifest.commands`, so the command count
stays at 97. Every path in the table is under the project directory that
`createPlugin()` passes to `createFleetTools()` as `directory`.

| Tool | Arguments | Engine call | File it reads or writes |
|---|---|---|---|
| `fleet_queue` | `action` (`list`, the default, or `set_status`), `task_id`, `status` | `summaryRows()`, `setStatus()` in `fleet/queue.js` | `.fleet/queue/overnight-queue.yaml` |
| `fleet_waves` | none | `checkWaveGates()`, `nextReadyWave()`, `detectCycle()` in `fleet/waves.js` | `.fleet/queue/waves.yaml` and the queue file |
| `fleet_precheck` | `wave_id` | `precheckWave()` in `fleet/deps.js` | `.fleet/queue/waves.yaml`, then `npm install` in the project directory |
| `fleet_checkpoint` | `action` (`write`, `read`, or `resume`), `run_id`, `wave`, `status`, `artifacts` | `writeCheckpoint()`, `loadCheckpoint()`, `resumeRun()` in `fleet/ledger.js` | `checkpoint.json` and `actions.jsonl` in `.fleet/runs/<run_id>/` |

Each argument is declared as `{ type, describe }`, with `optional: true` where
it may be omitted. `createFleetTools()` takes a second option, `deps`, shaped as
`{ resolver, runner }`, and `fleet_precheck` passes it to `precheckWave()`. The
plugin passes none, so through the tool the real probe and the real npm install
run. For a write, `artifacts` holds one path per line. The tests are in
`test/fleet-tools.test.mjs`.

## 7. Known Limitations

- Sisyphus's own delegation table does not include Fleet roles.
  `buildDelegationTable()` renders it from `availableAgents`, which
  `collectPendingBuiltinAgents()` fills only from the hardcoded `agentMetadata`
  object. Fleet roles reach Sisyphus only through the injected
  `<fleet-delegation-table>` block.
- The Fleet delegation table is separate from the oh-my-openagent table. They
  share the trigger shape but are built in different places and never merged.
  The `category` and `cost` values in `FLEET_ROLE_METADATA` are not read by
  oh-my-openagent: `category: "quick"` passed to `task` selects an
  oh-my-openagent category, never a Fleet role.
- The CI workflow needs the `workflow` scope. A token without it cannot push files
  under `.github/workflows/`, so the workflow ships as `ci-workflow.yml.example`
  at the repository root, to be moved into place by hand.
- Fleet roles depend on the `task` tool. It comes from opencode, or from
  oh-my-openagent's `createDelegateTask()` when that plugin is loaded. If `task`
  is unavailable, the agents exist but nothing can dispatch them.
- The budget and permission engines have no runtime caller in this checkout.
  Nothing in `src/` calls `preflight()`, `record()`, or `checkPermission()`, and
  `fleet_budget` only reads a snapshot. Those gates are library functions with
  tests in `test/fleet/`. At run time opencode enforces the judge's `edit: deny`;
  the other boundaries reach a role as prompt text.
- Section ④ of the daily report cannot tell an empty merge queue from a failed
  lookup. When the CLI cannot run, `collectMergeNeeded()` returns
  `{ prs: [], ok: false }` and the section renders "None — nothing awaits your
  merge". Only section ③ shows the failure, as `UNKNOWN (cli unavailable)`.
- A `gh` outage reads as an empty queue. `collect_merge_needed()` returns
  `ok: True` even when every `gh` call fails. `merge-status` then prints "no open
  PRs awaiting merge (or gh unavailable)", a sweep answers `all clear`, and the
  sweep drops every tracked PR from the ledger. `plan_merge_push()` takes a
  `trustworthy` flag that skips the pruning, and no caller passes `False`.
- Nothing schedules the delivery daemon. `merge-watch --loop` is one process that
  runs a sweep and then sleeps 900 seconds, and nothing restarts it when it exits.
  `scripts/fleet_sentinel.mjs` is the entry a scheduler can trigger instead, but
  the repository ships no launchd job or installer for it.
- The merge-watch tests cover the CLI, not a second implementation.
  `test/fleetcli.test.mjs` holds the cases for `merge-status`, `auto-backlog`,
  `merge-watch --dry-run`, and `plan_merge_push()`. The JavaScript suites
  `test/merge-watch.test.mjs` and `test/prExplain.test.mjs` were removed with
  `fleet/mergeWatch.js` and `fleet/prExplain.js`.
- `fleet_demand` is not on the seam. The tool in `fleet/tools.js` still runs
  `gh pr list` itself and passes the result to `evaluate()` in `fleet/demand.js`.
  Only `report.js` reads the demand gate through `auto-backlog --json`.

## 8. Fleet vs CLI: the boundary

nq.fleet ships as two runtimes that share a repository and nothing else. Fleet, in
`fleet/`, is the governance layer. It decides who may do what and within what
limits, and it runs inside the opencode plugin as Node modules. The CLI, in
`tools/nq.fleetcli/`, is the repository mechanics and delivery layer. It decides in
which repository a command runs, guards that command, and watches the merge queue,
and it runs as a Python process started from a terminal or by a scheduler. Fleet is
the brain. The CLI is the hands.

| | Fleet (`fleet/`) | CLI (`tools/nq.fleetcli/`) |
|---|---|---|
| Answers | Who may do what, within what limits | In which repository a command runs, and which PRs wait for a merge |
| Runtime | Node modules loaded by the opencode plugin | One Python process, `nq.fleetcli.py` |
| Alive while | opencode has the plugin loaded | A command runs. `merge-watch --loop` keeps one process alive. |
| Reads and writes | Files under `.fleet/`, `fleet.yaml`, receipts | `workspace.yaml`, `git` and `gh` in each repository, the Feishu webhook |
| Merge authority | None. `merge_main` is `HUMAN_ONLY` for every role. | None. merge-watch reports. No CLI command merges. |

### 8.1 What moved

Two modules left `fleet/` for the CLI. Each was rewritten from JavaScript to
Python:

- **The merge-watch sweep** is `tools/nq.fleetcli/merge_watch.py`. It holds
  `collect_merge_needed()`, the open-PR scan that used to be
  `collectMergeNeeded()` in `fleet/report.js`, and `run_merge_watch()`, the sweep
  that used to be `runMergeWatch()` in `fleet/mergeWatch.js`.
- **PR explanation** is `tools/nq.fleetcli/pr_explain.py`. It holds the one-line
  summary, the change diagram, the merge suggestion, and the Feishu card and
  GitHub comment builders that used to be in `fleet/prExplain.js`.

Everything else in `fleet/` stays where it was. Section 8.4 lists every module.

### 8.2 The seam: `report.js` asks the CLI

`fleet/report.js` stays in Fleet because the daily report is governance output.
Section ① reads the verdicts under `.fleet/runs/` and section ② reads the budget
ledger. Two sections need facts about repositories: the demand side (③) and the
merge queue (④). `report.js` no longer runs `gh` for them. It runs two CLI
commands and reads their JSON:

| Report section | Command | Fields `report.js` reads |
|---|---|---|
| ③ Demand side | `nq.fleetcli auto-backlog --json` | `ok`, `writer_allowed`, `reason_code`, `backlog`, `stale` |
| ④ Merge queue | `nq.fleetcli merge-status --json` | `ok`, `prs[]` with `number`, `title`, `branch`, `repo`, `url`, `mergeable`, `priority`, `age_hours` |

`cliJson(args)` runs a command with `NF_QUIET=1` and a 30 second timeout. It tries
`nq.fleetcli` on `PATH`, then `nf`, then
`python3 <package root>/tools/nq.fleetcli/nq.fleetcli.py`. The third path keeps
the seam working on an npm install with an older CLI on `PATH`: `tools/` is in the
package, so the in-package copy answers subcommands an installed copy does not
know. When all three fail, `cliJson()` returns `null`.
`collectDemand()` then returns `status: "UNKNOWN"` with the reason
`cli unavailable`, and `collectMergeNeeded()` returns `{ prs: [], ok: false }`.

The dependency runs one way. Fleet starts the CLI and parses its output. The CLI
imports nothing from `fleet/`.

### 8.3 The delivery daemon

```sh
nq.fleetcli merge-watch --once    # one sweep, then exit
nq.fleetcli merge-watch --loop    # a sweep, then a 15 minute sleep, repeated
```

| Option | Effect |
|---|---|
| `--dry-run` | Build the card and advance the ledger. Send nothing. |
| `--ack-path PATH` | The ledger file. The default is `MERGE_ACK_PATH`, else `~/.ontonexus-auto/merge-ack.json`. |
| `--json` | Print the sweep result as JSON: `status`, `detail`, `outstanding`, `pushed`, `push_ok`. |

The sweep covers every repository in `workspace.yaml`. When `NF_ROOTS` is set, it
covers the comma-separated paths in that variable instead. One call of
`run_merge_watch()` has four steps:

1. **Collect.** `collect_merge_needed()` runs
   `gh pr list --state open --limit 100` in each repository. It skips drafts and
   `dependabot/*` branches. GitHub reports each PR as `CONFLICTING`, priority
   `BLOCKED`, or `MERGEABLE`, priority `READY`. A PR reported `UNKNOWN` is asked
   again up to 3 times, 2 seconds apart. It then falls back to the last known
   value stored in the ledger. A PR that is still unknown is left out of this
   sweep. The result lists `BLOCKED` first, then the oldest PRs first.
2. **Plan.** `plan_merge_push()` picks the PRs to push. A new PR is pushed at
   once. A PR that turns from `READY` to `BLOCKED` is pushed at once, whatever the
   backoff. Any other PR is pushed again every 15 minutes while it is under an
   hour old, and then once an hour.
3. **Push.** `build_merge_card()` in `pr_explain.py` builds one Feishu interactive
   card. The card shows at most 6 PRs, then a `+N 篇` line. Each entry has a
   one-line summary (the PR title and the first sentence of its `## Why`
   section), the first 4 changed files, a merge suggestion derived from the commit
   list, and a link. The card needs `FEISHU_WEBHOOK_URL`. `FEISHU_AT_OPEN_ID`,
   `FEISHU_AT_NAME`, and `FEISHU_AT_ALL` add mentions.
4. **Ledger.** The ledger holds one entry per `<repo>#<number>`: `first_seen`,
   `last_notified`, `reminded`, `priority`, `last_mergeable`, and `repo`. A PR
   that merged or closed is dropped on the next sweep. When the push fails,
   `last_notified` stays where it was, so the next sweep retries at once.

`scripts/fleet_sentinel.mjs` is a scheduled entry for the same work. It runs
`auto-backlog --json` and `merge-watch --once --json` through the CLI, writes
`sentinel.json` and `sentinel.heartbeat` under `~/.ontonexus-auto/`, and exits
with status 1 when a check reports `ALERT` or `UNKNOWN`. Its header says that a
scheduler such as launchd starts it every 15 minutes.

### 8.4 Module ownership

| Module | What it holds | Owner |
|---|---|---|
| `fleet/fleet.yaml` | The role registry: ten roles, budgets, permissions. Part of the constraint plane. | Fleet |
| `fleet/registry.js` | `loadFleet()`, `validateFleet()`, `checkPermission()`, `HUMAN_ONLY_ACTIONS`, `isConstraintPlane()` | Fleet |
| `fleet/metadata.js` | `FLEET_ROLE_METADATA`, the triggers that section 3.2 renders | Fleet |
| `fleet/scope.js` | `AUTONOMY_RANK` and `AUTONOMY_NAMES` | Fleet |
| `fleet/agents.js` | `buildFleetAgents()`, `buildFleetRolePrompt()`, `buildDecisionRightsSection()`, `ROLE_SKILLS`, `COLLAB_GUIDE` | Fleet |
| `fleet/budget.js` | `BudgetLedger`: the daily ledger under `.fleet/budget/`, `preflight()`, `record()` | Fleet |
| `fleet/judge.js` | `JudgeRequest`, `judge()`, `judgeSwarm()`, `isStale()` | Fleet |
| `fleet/engine.js` | `DeterministicEngine`, the `LLMEngine` stub, `createEngine()` | Fleet |
| `fleet/receipt.js` | `ReceiptLedger`, `verify()`, `chain_valid()` | Fleet |
| `fleet/ledger.js` | The run ledger: `newRun()`, `writePlan()`, `recordEvidence()`, `writeVerdict()`, `writeCheckpoint()`, `resumeRun()` | Fleet |
| `fleet/queue.js` | The overnight queue: `loadQueue()`, `addTask()`, `setStatus()`, `summaryRows()`, `parseYaml()` | Fleet |
| `fleet/waves.js` | Wave gates: `addWave()`, `waveReady()`, `checkWaveGates()`, `nextReadyWave()`, `detectCycle()` | Fleet |
| `fleet/deps.js` | `probeDeps()`, `installDeps()`, `precheckWave()` | Fleet |
| `fleet/recover.js` | `recoverTask()`, `recoverQueue()` | Fleet |
| `fleet/demand.js` | `evaluate()`, the demand-side gate, and `triageActions()` | Fleet |
| `fleet/optimize.js` | `loadAxes()`, `planSeeds()`, `coverage()`, `seed()` | Fleet |
| `fleet/sessions.js` | `SessionRegistry`, the file-claim registry under `.fleet/sessions/` | Fleet |
| `fleet/report.js` | `buildReport()`, `renderMarkdown()`, `writeReport()`, `collectHitl()`, `collectSpend()`. `collectDemand()` and `collectMergeNeeded()` call the CLI. | Fleet, calls the CLI |
| `fleet/tools.js` | `createFleetTools()`, the ten `fleet_*` tools | Fleet |
| `fleet/journal.js` | `atomic_write()`, `append_jsonl()`, `read_jsonl()` | Fleet |
| `fleet/paths.js` | `fleetRoot()`, `fleetDataDir()`, `defaultFleetYaml()` | Fleet |
| `fleet/ste100.js` | The STE100 readability score: `score()`, `ruleCoverage()`, `sentenceStats()` | Fleet |
| `fleet/diagram.js` | `pickDiagramType()`, `validateMermaid()` | Fleet |
| `fleet/skills/` | Six skills: `ambition`, `diagram`, `explainer-video`, `html-explain`, `search-optimize`, `ste100`. The `config` hook adds the directory to the skill paths. | Fleet |
| merge-watch | The merge-queue sweep: `collect_merge_needed()`, `plan_merge_push()`, `run_merge_watch()` | CLI: `tools/nq.fleetcli/merge_watch.py`. Was `fleet/mergeWatch.js`. |
| PR explanation | `explain_pr()`, `merge_advice()`, `build_merge_card()`, `build_pr_comment()` | CLI: `tools/nq.fleetcli/pr_explain.py`. Was `fleet/prExplain.js`. |
