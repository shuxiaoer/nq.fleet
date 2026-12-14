# pstack in opencode

pstack ships here as an opencode plugin. The skills keep pstack's wording, which
came from Cursor. Read this file once per session, then map each Cursor name with
the tables below. `<pstack>` means the folder that holds `skills/` and `docs/`;
the plugin puts its absolute path in every command it registers. If a Cursor
field has no row, drop it.

## Install and surface

```jsonc
// opencode.json (or ~/.config/opencode/opencode.json)
{
  "plugin": ["file:///absolute/path/to/nq.fleet/src/plugin.js"]
}
```

Once the package is on npm, `opencode plugin nq.fleet` does the same install in one command.

The plugin registers, with no other setup:

- one slash command per skill (`/poteto-mode`, `/how`, `/why`, `/arena`, ...) and
  one per playbook (`/pstack-bug-fix`, `/pstack-shipping`, ...). Each command
  attaches the skill file itself, so invoking it loads the full text;
- `poteto-agent` and `comment-sicko` subagents;
- the `setup-pstack` skill (the only model-invocable skill, matching upstream's
  `disable-model-invocation` gate);
- tools: `pstack_history`, `pstack_models`, `pstack_doctor`,
  `pstack_decision_log`, `pstack_worktree_audit`;
- sticky poteto mode and a bounded loop (`/pstack-loop`, `/pstack-loop-cancel`,
  `/pstack-off`).

opencode disables the `task` tool on subagents by default, so a delegate cannot
spawn a delegate. Set the plugin option `nestedTasks: true` when a playbook needs
nested workers; the plugin then enables `task` on every pstack agent. Leave it off
otherwise. `stickyInjection: "brief"` trims the per-turn sticky block.

`opencode run "/skill"` sends plain text, not a command. Use the TUI or the
HTTP API (`POST /session/{id}/command`) to invoke commands. Subagents can read
the same skill file by absolute path, which is what the playbooks tell them to
do.

## Tools

| Cursor | opencode |
| --- | --- |
| `Task` | `task`. It takes `subagent_type`, `prompt`, `task_id`, and no model. |
| `AskQuestion` | `question` |
| Open a todolist, or copy steps into the todolist tool | `todowrite`, and `todoread` if the session offers it. Otherwise keep the list in the reply and update it at each phase. |
| Run another pstack skill (`/name` or "the **name** skill") | `Read` `<pstack>/skills/<name>/SKILL.md` and follow it. In the chat, the user types `/name`; the command attaches the same file. |
| `Grep`, `Glob` | `grep`, `glob` |
| `readonly: true` (agent mode) | `subagent_type: "explore"`. It is read-only and may not see MCP tools, so put "do not edit files" in the brief and check `git status` afterward. |
| `environment: "cloud"` | Give the worker its own `git worktree` and name the base ref. There is no cloud machine. |
| `environment: "local"` | Omit. |
| `cloud_base_branch: <b>` | Tell the worker to check out `<b>` first. |
| `run_in_background: true` | Omit. Spawn independent tasks in one message; opencode runs them concurrently and returns each result. |
| `resume` | Pass the prior `task_id`. |
| `file_attachments` | List the paths in the brief. |

## Subagent fields

| Cursor | opencode |
| --- | --- |
| `subagent_type: generalPurpose` | `subagent_type: "general"` |
| `poteto-agent`, `comment-sicko` | Same names. The plugin registers both as subagents. |
| The `model:` line in `poteto-agent`'s file | Cursor-only. The plugin sets each pstack agent's model from `pstack-models.json`; see Models. |
| `is_background: true` | Omit. |

## Models

opencode's `task` tool has no per-call model, so pstack's per-role model mapping
becomes one agent per role. `/setup-pstack` writes
`~/.config/opencode/pstack-models.json`; the plugin reads it at startup and
registers:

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

Each agent shares the `poteto-agent` prompt. A role with no model, or the value
`inherit-parent` / `auto`, gets no agent of its own: spawn `poteto-agent` and it
runs on the parent's model. A panel role's list length sets how many agents
exist, so a three-entry list gives three runners.

`inherit-parent` and `auto` mean the parent chat model. Opus, Fable, Gemini, and
`xhigh` are Cursor slugs and have no meaning here; `/setup-pstack` writes
opencode `provider/model` ids only, and validates each against `opencode models`.

## setup-pstack

`/setup-pstack` detects the models `opencode models` prints, asks for a budget
(`large` = xhigh-equivalent, `medium`, `small`), maps each role to a real model,
and writes `~/.config/opencode/pstack-models.json`. The file holds
`{"budget": "...", "roles": {"<role>": "<provider/model>"}}`; panel roles hold an
array. Delete a role's line to fall back to the parent model. Re-run
`/setup-pstack` after changing providers. The plugin reads the file once per
process, so restart opencode after a change.

## Paths

| Cursor | opencode |
| --- | --- |
| `.cursor/skills/`, `~/.cursor/skills/` | `.opencode/skills/`, `~/.config/opencode/skills/` |
| `.cursor/plugins/`, `.cursor-plugin/plugin.json` | the `nq.fleet` npm package; `package.json` |
| `.cursor/rules/pstack-models.mdc` | `~/.config/opencode/pstack-models.json` (written by `/setup-pstack`) |
| `.cursor/rules/*.mdc`, always-applied rules | `AGENTS.md`, or `instructions` in `opencode.json`. opencode never reads `.mdc`. |
| `.cursor/projects/<slug>/agent-transcripts/` | The `pstack_history` tool. It reads this session through the opencode client; never glob another workspace's storage. |
| `.cursor/worktrees/<repo>/<name>` | `worktrees/<name>` or any path you choose. |
| `.cursor/settings.json` | `opencode.json` |
| `.cursor/automations/benny/` | `automations/benny/` in this package, plus the cron recipe below. |
| `https://github.com/cursor/plugins/blob/main/pstack/<path>` | `<pstack>/<path>`. Read the local copy; give the user the URL only when they need a link. |

## Cursor-only features

opencode has no Cursor Automations, Bugbot, Cursor cloud agents, custom modes, or
built-in `/loop`. When a step needs one, put one line in your reply,
`Skipped in opencode: <step>. <reason>.`, then go on. Do not stop, ask, or retry.
When a later step needs what the skipped step made, leave a placeholder and name
it in the line.

| Cursor | opencode |
| --- | --- |
| Custom modes (option+enter keeps a skill on) | `/poteto-mode` sets sticky mode for the session until `/pstack-off`. The plugin injects the skill each turn. |
| `/loop` | `/pstack-loop <prompt>` re-prompts on `session.idle` up to `--max` iterations (default 20) until the reply contains `<promise>COMPLETE</promise>`, or `/pstack-loop-cancel`. |
| `/deslop` and the `deslop` skill | Not shipped by pstack; `cursor-team-kit` has no opencode port. Do the same work with `/unslop` for prose and `/no-comments` for comments, and say once that `/deslop` was skipped. |
| `control-ui`, `control-cli` | Use the project's verification skill (`verify-*`) or its own driver (Playwright MCP, a CLI, a test harness). Name the one you used. |
| Bugbot | Ordinary review threads on the forge. Triage them with the forge command the step gives, and skip a step that starts, waits for, or configures Bugbot when the PR has no such check or comment. |
| Cursor Automations | `automations/benny/` ships the prompts and skills. Run them from cron, e.g. `opencode run --agent build "$(cat automations/benny/templates/triage-automation-prompt.md)"`, or by hand. `update_state` routine calls and `api2.cursor.sh` webhooks have no equivalent; a Slack bridge is on you. |
| Cursor Projects (coordinator + cloud workers) | Run the coordinator in one session and have it spawn subagents that create their own worktrees. The work stops when the session stops. |
| Cursor's built-in `create-skill` | `Read` `<pstack>/skills/poteto-mode/playbooks/authoring-a-skill.md` and follow it. |
| The `origin` forge CLI | Use it when `origin pr` resolves the repo, otherwise `gh`. Unchanged from upstream. |

## Verification and gaps

`/pstack-doctor` (or the `pstack_doctor` tool) prints what the plugin registered,
the resolved sticky and loop state, the models file in effect, and the gap list
above. Use it before reporting that a pstack feature is missing: if the doctor
lists the skill, the file is present and only the invocation path differs.
