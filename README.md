# nq.fleet

pstack is Lauren Tan's engineering rigor stack for agents, ported here as an opencode plugin. It turns disciplined habits into 60 skills, 22 playbooks, and a bounded overnight loop: give the agent a goal and a way to check it, and the agent picks the playbook, verifies on the real artifact, and shows the evidence. This is an independent open-source port, MIT licensed, not affiliated with Cursor.

On top of pstack, **nq.fleet adds an AI Fleet governance layer**: 10 alien roles with personas (CTO/寕缺, 鲁班/工程, 猫头鹰/洞察, 判官/裁决...), L0-L3 autonomy levels, budget ceilings, and a delegation table that Sisyphus (oh-my-openagent) reads to dispatch the right Fleet role for each task.

## What it registers

Loading the plugin gives you, with no other setup:

- **60 skills**, each also a slash command (`/poteto-mode`, `/how`, `/why`, `/interrogate`, ...). 24 of them are the principle skills (`/principle-*`) used to steer mid-task by name.
- **22 playbooks** under `/pstack-<slug>` (`/pstack-bug-fix`, `/pstack-shipping`, `/pstack-autopilot-full`, ...).
- **91 commands** in total: the 60 skills, the 22 playbooks, and 9 plugin commands.
- **2 base subagents**: `poteto-agent` for code work and `comment-sicko` for comment review. One additional agent is registered per configured model role.
- **10 Fleet subagents**: `fleet-ningque` (CTO), `fleet-luban` (engineering), `fleet-maotouying` (insight), `fleet-panguan` (judge), and more — each with a persona, permission boundary, and role-specific skill guidance.
- **5 tools**: `pstack_history`, `pstack_models`, `pstack_doctor`, `pstack_decision_log`, `pstack_worktree_audit`.
- **5 Fleet governance tools**: `fleet_registry`, `fleet_ledger`, `fleet_budget`, `fleet_demand`, `fleet_report`.
- **Sticky poteto mode** and a **bounded loop** (`/pstack-loop`, `/pstack-loop-cancel`, `/pstack-off`).

The 9 plugin commands are `/pstack-off`, `/pstack-status`, `/pstack-doctor`, `/pstack-models`, `/pstack-loop`, `/pstack-loop-cancel`, `/pstack-history`, `/pstack-decision-log`, and `/pstack-worktree-audit`.

## Install

Add the plugin to `opencode.json` (project) or `~/.config/opencode/opencode.json` (global):

```jsonc
{
  "plugin": ["nq.fleet"]
}
```

Restart opencode. The plugin loads at startup and registers every command, agent, and tool listed above. If you prefer the CLI, `opencode plugin nq.fleet` installs the same package.

Optional plugin options, when the plain name is not enough:

```jsonc
{
  "plugin": [
    ["nq.fleet", { "nestedTasks": true, "stickyInjection": "brief" }]
  ]
}
```

- `nestedTasks` (default `false`): allow a pstack delegate to spawn another delegate. opencode disables the `task` tool on subagents by default; turn this on only if a playbook you use needs workers that spawn workers.
- `stickyInjection` (default `"full"`): inject the whole poteto-mode skill every turn, or `"brief"` for the non-negotiables summary. Full matches Cursor's custom-mode behaviour at about 2.7k tokens per turn.

One invocation note: `opencode run "/skill"` sends plain text, not a command, so the skill does not load that way. Invoke commands from the TUI, or call the HTTP API (`POST /session/{id}/command`) from your own tooling.

## First run

1. Run `/setup-pstack` once. It lists the models `opencode models` prints, asks for a budget, and writes `~/.config/opencode/pstack-models.json`.
2. Run `/poteto-mode <task>` with a goal and a finish condition. Sticky mode turns on and the skill keeps the playbook in context.
3. Run `/pstack-doctor` to confirm what the plugin loaded, which sticky and loop state is active, and which model roles resolved.

## Model roles

opencode's `task` tool has no per-call model, so pstack's per-role mapping becomes one agent per role. `/setup-pstack` writes `pstack-models.json`; the plugin reads it at startup and registers agents from it.

| pstack role | agent to spawn |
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

A role with no model, or with the value `inherit-parent` or `auto`, gets no dedicated agent. Spawn `poteto-agent` and it runs on the parent chat's model. A panel role's list length sets the fan-out, so a three-entry list gives three runners. Delete a role's line to fall back to the parent model, and re-run `/setup-pstack` after changing providers.

## Sticky mode and the loop

`/poteto-mode` stays on for the session until you type `/pstack-off`. The plugin injects the skill each turn, so you don't re-invoke it.

The loop is explicit and bounded: `/pstack-loop <goal> [--max N] [--until "PHRASE"]`. It re-prompts the session on `session.idle`, up to `--max` iterations (default 20), and stops when the assistant reply contains the completion phrase. The phrase defaults to `<promise>COMPLETE</promise>`; `--until` replaces it. A real user message stops the loop and hands control back to you. `/pstack-loop-cancel` stops it too. A plateau is not a stop, but the predicate never relaxes to declare victory.

## Commands index

Every command, what it attaches, and whether it is a skill, playbook, or plugin command is listed in [`commands/README.md`](./commands/README.md).

## Harness mapping

The Cursor to opencode mapping, tool vocabulary, path changes, and the full gap list are in [`docs/harness/opencode.md`](./docs/harness/opencode.md). The gaps, one line each:

- `/deslop`: ships in `cursor-team-kit`, which has no opencode port; use `/unslop` and `/no-comments`.
- The team kit's browser and CLI control helpers: ship in a separate kit with no opencode port; use the project's `verify-*` skill or its own driver.
- Scheduled automation runs: no built-in scheduler; `automations/benny/` ships prompts to run from cron or by hand.
- Bug bot review comments: no dedicated integration; triage ordinary forge threads with `gh` or `origin`.
- Cloud agents and hosted projects: no cloud machine; give each worker its own `git worktree`.
- Cursor's mode feature: replaced by sticky `/poteto-mode`, which stays on until `/pstack-off`.
- The harness's built-in loop command: replaced by `/pstack-loop`, a bounded re-prompt on `session.idle`.
- `create-skill`: replaced by the **authoring-a-skill** playbook at `skills/poteto-mode/playbooks/authoring-a-skill.md`.

## Upstream and provenance

This port pins pstack in [`UPSTREAM.json`](./UPSTREAM.json): upstream `cursor/plugins`, path `pstack`, commit `bcb1b6a7e2ff21ce0adcc5810bf5fbfb5879805a`, plugin version `0.15.51`. `vendor/pstack` is a verbatim snapshot and is never edited. All adaptation lives in `adapters/` and the build.

`scripts/vendor.mjs` re-pulls the pinned upstream. `scripts/build.mjs` regenerates `skills/`, `agents/`, `docs/`, `automations/`, `commands/`, and `manifest.json` from vendor plus adapters, deterministically. `scripts/check.mjs` gates parity, leftover Cursor constructs, frontmatter, determinism, and the headline counts.

## Development

```bash
node scripts/build.mjs        # regenerate the tree
node scripts/check.mjs        # run the parity, construct, and determinism gates
node --test test/*.test.mjs   # run the test suite
npm pack --dry-run            # inspect the package contents
```

Do not edit generated files by hand. Change `vendor/pstack` inputs or `adapters/overrides`, then rebuild.

## License

MIT. Copyright (c) 2026 Lauren Tan (pstack upstream). Fleet additions and opencode adaptations are MIT as well. See [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE).

## Fleet module

The Fleet governance layer lives in [`fleet/`](./fleet/) and includes:

- `fleet.yaml` — 10 role registry (persona, permissions, budget, model binding)
- `registry.js` — role loading + permission validation
- `agents.js` — Fleet role agent prompt builder (persona + worker rules + skill guidance + collaboration guide)
- `metadata.js` — role metadata for Sisyphus delegation table
- `tools.js` — governance tools (registry, ledger, budget, demand, report)
- `ledger.js`, `budget.js`, `demand.js`, `report.js`, `optimize.js` — Fleet governance engine
- `scope.js`, `receipt.js`, `journal.js`, `paths.js` — Fleet infrastructure

Fleet roles are registered as opencode agents via the plugin's `config` hook, and a Fleet delegation table is injected into Sisyphus's system prompt via `experimental.chat.system.transform`, so the orchestrator can dispatch Fleet roles by semantic intent matching.
