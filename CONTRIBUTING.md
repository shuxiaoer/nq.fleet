# Contributing to nq.fleet

nq.fleet is three systems in one plugin: the pstack port (capabilities), the Fleet layer (governance), and the hooks that let the oh-my-openagent orchestrator dispatch Fleet roles. Contributions to any of the three are welcome. This document covers the four things a contributor needs: how to report problems, how to set up a build, how to propose a Fleet role, and what a pull request must look like.

[`AGENTS.md`](./AGENTS.md) is the short version of the repository rules. Read it before your first change.

## Ways to contribute

| You want to | Open | Template |
| --- | --- | --- |
| Report a command, agent, tool, or Fleet rule that behaves incorrectly | an issue | Bug report |
| Suggest a skill adaptation, a plugin hook, or a Fleet engine feature | an issue | Feature request |
| Add or change a Fleet role | an issue first, then a pull request | Fleet role proposal |
| Fix a typo or improve a document | a pull request | none needed |

A Fleet role is a governance decision, not only a code change. It gets a budget, an autonomy ceiling, and a human owner, so it starts with an issue and agreement before any code.

## Ground rules: the three trees

| Tree | Owned by | Rule |
| --- | --- | --- |
| `vendor/pstack/` | upstream, pinned in `UPSTREAM.json` | Never edit. `scripts/vendor.mjs` replaces it wholesale when the pin moves. |
| `adapters/` | this project | Every pstack adaptation lives here: `rules.mjs`, `overrides/`, `overlay/`, `harness/`, `frontmatter.mjs`. |
| `skills/`, `agents/`, `docs/`, `automations/`, `commands/`, `manifest.json` | the build | Never edit by hand. `npm run build` regenerates them from the two trees above. |

The Fleet layer (`fleet/`) and the plugin runtime (`src/`) are hand-written code and are edited directly.

If a generated file is wrong, fix the rule, the override, or the overlay, then rebuild. `npm run check` fails when generated output no longer matches the build, when an upstream item went missing, or when an unadapted Cursor construct survives.

## Development setup

You need Node 20 or later and npm. The unit tests run on a fake host, so opencode itself is needed only for the smoke runs.

```bash
git clone https://github.com/shuxiaoer/nq.fleet
cd nq.fleet
npm install
npm run verify
```

`npm run verify` runs the full gate: `check`, the unit tests, and both smoke runs. The pieces on their own:

| Command | What it does |
| --- | --- |
| `npm run build` | Regenerate `skills/`, `agents/`, `docs/`, `automations/`, `commands/`, and `manifest.json` |
| `npm run check` | Parity with upstream, leftover Cursor constructs, frontmatter, determinism, headline counts |
| `npm test` | Unit tests on a fake opencode host |
| `npm run test:fleet` | Fleet engine tests only (`test/fleet/`) |
| `npm run smoke` | A real opencode server loading `src/plugin.js` |
| `npm run smoke:pack` | `npm pack`, install the tarball, drive the packaged entry |
| `npm run inventory` | Regenerate `inventory/`, the deterministic list of the vendored pstack snapshot that the parity gate checks every port artifact against |

CI (`.github/workflows/ci.yml`) runs `check`, the unit tests, the vendored `watch-pr` tests with Bun, `npm pack --dry-run`, and a grep for unadapted Cursor constructs. CI needs Bun for that one step; locally it is optional unless you touch `skills/poteto-mode/scripts/`.

## Code style

Match what is already there.

- **Runtime.** ES modules (`"type": "module"`), Node built-ins, and one dependency (`zod`). No framework. `src/plugin.js` exports exactly one default function: the opencode loader treats every named export as a second plugin.
- **Fleet modules.** Keep them pure where you can (`fleet/demand.js` does no I/O). State lives on the filesystem under `.fleet/` with atomic writes through `fleet/journal.js`. Each module opens with a comment block that lists its responsibilities, and reason codes keep the names they have in the ontonexus Python fleet (`BUDGET_EXCEEDED`, `JUDGE_IS_AUTHOR`, `BACKLOG_GATE`), because both sides are held to the same semantics.
- **Hooks.** Plugin behavior goes in `src/index.js` as a named hook (`config`, `command.execute.before`, `experimental.chat.system.transform`, `tool.execute.before`, `event`). User-defined commands and agents always win over the plugin's.
- **Tests.** `node:test` with `node:assert`. Drive the real hook objects through a fake host, inject the clock when timing matters, and test values a machine consumes (parsed fields, reason codes, file contents), never prompt wording or prose. `test/manifest.test.mjs` pins the upstream counts (60 skills, 22 playbooks); `test/fleet/core.test.mjs` pins the Fleet role count (currently 10) and the fifth-standing-role rejection.
- **Do not weaken a test to pass a change.** If a test encodes old behavior, change the behavior and the test together and say so in the commit message.

## Proposing a Fleet role

The role registry is [`fleet/fleet.yaml`](./fleet/fleet.yaml). `fleet/registry.js` loads it and validates every role, so a proposal that misses a field fails loudly rather than silently. Open the issue with the **Fleet role proposal** template, then make the change once a maintainer agrees.

### Required fields

| Field | Rule | Validation error if missing or wrong |
| --- | --- | --- |
| `id` | Unique, lowercase, used in the agent name `fleet-<id>` | `ROLE_ID_MISSING`, `DUPLICATE_ROLE_ID` |
| `name` | The persona | none (but every current role has one) |
| `activation` | `standing`, `rotating`, `on-demand`, or `judge` | `INVALID_ACTIVATION` |
| `human_owner` | A named person accountable for the role. Required for every role. | `NO_HUMAN_OWNER` |
| `scorecard_dim` | The dimension the role is scored on. Required for `standing` and `rotating` roles. | `NO_SCORECARD_DIM` |
| `daily_budget_usd` | A number, zero or more, that fits the envelope below | `BUDGET_NEGATIVE`, `STANDING_BUDGET_EXCEEDED` |
| `permissions` | The role's own block. Only `can_open_pr` may be `true`. | `ROLE_CAN_MERGE`, `ROLE_CAN_PUBLISH`, `ROLE_CAN_WRITE_PROD`, `ROLE_CAN_EDIT_CONSTRAINT_PLANE` |
| `autonomy_max` | `L0`, `L1`, or `L2`. Never `L3`. A judge must be `L0`. | `INVALID_AUTONOMY`, `ROLE_L3_FORBIDDEN`, `JUDGE_NOT_L0` |
| `cadence` | At least one entry | `NO_CADENCE` |
| `model` | `provider/model` for the role's agent | none |

### Limits the registry enforces

- At most **4 standing roles** (`STANDING_LIMIT`).
- At least **1 judge** (`NO_JUDGE`). The judge does not count toward the standing limit and cannot open a PR (`JUDGE_CAN_OPEN_PR`).
- Standing roles' `daily_budget_usd` must sum to **$6.00 or less**; the whole fleet is capped at **$10.00** per day; at least **20%** of spend is reserved for verification.
- No role may merge, publish, write production data, or edit the constraint plane (`fleet/fleet.yaml`, `opencode.jsonc`, the judge prompt, the security harness).

### Files a new role touches

1. `fleet/fleet.yaml`: the role entry. This is the single source of truth.
2. `fleet/metadata.js`: add `FLEET_ROLE_METADATA["fleet-<id>"]` with `category`, `cost`, `keyTrigger`, `triggers`, `useWhen`, and `avoidWhen`. Without it the orchestrator cannot see the role.
3. `src/index.js`: add a one-line description to `roleDescs` inside `fleetBlock()`. That line is what the delegation table shows.
4. `fleet/agents.js` (optional): a `ROLE_SKILLS[<id>]` entry with the pstack skills the role should load first.
5. `test/fleet/core.test.mjs`: update the role count assertion together with the change.

Write triggers for semantic matching, not keywords. The orchestrator is a language model: it reads "small feature, quick delivery, end to end" and infers intent, so a list of related phrases works better than one exact string.

### A complete example

```yaml
  - id: luban
    name: 鲁班
    activation: rotating
    human_owner: "董事长"
    autonomy_max: L2
    daily_budget_usd: 1.0
    scorecard_dim: harness
    cadence: [C1, C2]
    model: "pangu/Pangu_505B_ultra"
    permissions:
      can_open_pr: true
      can_merge: false
      can_publish: false
      can_write_prod_data: false
      can_edit_constraint_plane: false
```

Check a proposal before you open the pull request:

```bash
node -e 'import("./fleet/registry.js").then((m) => console.log(m.validateFleet(m.loadFleet())))'
```

An empty list means the registry is valid.

## Commit messages

The history uses Conventional Commits: `type(scope): subject`, lower case, imperative, 72 characters or fewer for the subject.

| Type | Use for |
| --- | --- |
| `feat` | A new command, agent, tool, hook, or Fleet capability |
| `fix` | A correction to existing behavior |
| `docs` | README, guides, comments that stand as documentation |
| `test` | Test-only changes |
| `chore` | Dependencies, packaging, repository housekeeping |
| `ci` | Workflow files |

Scopes already in use: `plugin` (the opencode runtime), `port` (the pstack adaptation), `build` (build and check scripts), `vendor` (upstream snapshots). Use `fleet` for the Fleet layer.

```text
feat(plugin): opt-in nestedTasks for delegates that spawn delegates
fix(build): stop the vendored .gitignore from overwriting ours
fix(port): gate every upstream file and repair adapted prose
chore(vendor): snapshot pstack 0.15.51 at bcb1b6a
```

The body explains why the change is needed and names any test whose behavior changed with it.

## Pull requests

1. Fork the repository and branch from `main`.
2. Keep one pull request to one concern.
3. Before you open it, make sure:
   - `npm run verify` passes, or you say which part you could not run and why (the smoke runs need an opencode binary).
   - Behavior changes come with a test, or you explain why a test would be theatre here.
   - Nothing under `vendor/` or in the generated trees was edited by hand.
   - `manifest.json` was rebuilt if commands, skills, or playbooks changed.
4. Describe what changed, how you verified it on the real surface, and anything you decided not to do.

For security problems, do not open a public issue. Contact the maintainers privately first so a fix can ship before the details are published.

## Moving the upstream pin

Maintainers move the pstack pin; contributors do not need to. The procedure is in [`AGENTS.md`](./AGENTS.md): re-pull with `scripts/vendor.mjs`, run `npm run check`, and add rules or overrides for any new Cursor construct before committing. Never loosen the gate to pass a new upstream file.

## License

By contributing, you agree that your contributions will be licensed under the MIT License, the same as the project.
