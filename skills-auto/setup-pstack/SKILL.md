---
name: setup-pstack
description: "Configure which opencode model pstack uses per role. Detects your available models and writes ~/.config/opencode/pstack-models.json, which the plugin turns into one subagent per role. Use for /setup-pstack, \"configure pstack models\", or changing pstack's model choices."
license: MIT
---

# Setup pstack

Write `~/.config/opencode/pstack-models.json`, the file the plugin reads at startup
to register one subagent per pstack role.

opencode's `task` tool takes no per-call model, so a role is a registered agent,
not a parameter. Each role you give a model gets an agent: `poteto-agent` (code),
`pstack-agent-bug-fix`, `pstack-agent-perf-issue`, `pstack-agent-hillclimb`, `pstack-agent-judgment`,
`pstack-agent-swarm-worker`, `pstack-agent-arena-<n>`, `pstack-agent-judge[-<n>]`, and
`pstack-agent-interrogate-<n>`.

## Steps

### 1. Detect available models

Run `opencode models`. Each line is a `provider/model` id. That list is the only
dependable source. If the command fails, ask the user to paste the ids they can
use. Never write an id you have not seen.

There is no reasoning-effort parameter here. Use `inherit-parent` or `auto` as a
value when a role should run on whatever model the parent chat uses; the plugin
then registers no agent for that role, and playbooks spawn `poteto-agent`, which
inherits.

### 2. Load current state

Read `~/.config/opencode/pstack-models.json` if it exists:

```json
{
  "budget": "large",
  "roles": {
    "feature, refactoring": "provider/model",
    "arena runners": ["provider/model-a", "provider/model-b"],
    "swarm workers": "provider/model"
  }
}
```

Treat its `budget` and role values as the current choices. Drop a role that is not
in the list below; it was retired.

### 3. Ask for a budget

Ask with the `question` tool, not free text. Offer these three labels, naming the
current budget when the file has one. With no file, say that `large` matches the
defaults.

- `large — strongest model per role`
- `medium — balanced`
- `small — cheapest that still works`

opencode exposes no effort ladder, so the budget is advice for step 4: `large`
keeps the strongest model the user has for every role, `medium` moves routine
roles down one tier, and `small` uses the cheapest usable model everywhere except
the panels, which keep at least one strong seat. Say this plainly instead of
inventing effort tokens.

### 4. Map roles to models, then confirm

Show every role, its current model, and the budget. The default when nothing is
configured is `inherit-parent` for every role, which needs no model choice at all.
Ask which roles should get their own agent, offering the detected models plus
`inherit-parent` and `auto`.

Roles:

- `feature, refactoring` — code writing (default agent `poteto-agent`)
- `bug-fix`
- `perf-issue`
- `hillclimb`
- `judgment and prose`
- `swarm workers` — every verifier and worker
- `arena runners` — a list; one agent per entry sets the fan-out
- `arena cross-judge pool` — a list, ordered by preference; the first entry whose
  provider differs from the parent's judges
- `interrogate reviewers` — a list; one adversary per entry

A list's length is a real decision: three entries means three agents. Keep panel
lists to two or three. `inherit-parent` and `auto` never judge, so do not put
them in the judge pool.

### 5. Validate

Every model id must appear in the `opencode models` output. Reject one that does
not and ask again. `inherit-parent` and `auto` always pass.

### 6. Write the file

Write `~/.config/opencode/pstack-models.json`, replacing the whole file so
re-runs are idempotent. Keep only roles that have a value; omit the rest so they
inherit:

```json
{
  "budget": "large",
  "roles": {
    "feature, refactoring": "<provider/model>",
    "swarm workers": "<provider/model>",
    "arena runners": ["<provider/model-a>", "<provider/model-b>"],
    "arena cross-judge pool": ["<provider/model-c>"],
    "interrogate reviewers": ["<provider/model-a>", "<provider/model-b>"]
  }
}
```

### 7. Confirm and restart

Tell the user the file was written and that opencode must be restarted: the plugin
registers the agents once, at startup. After the restart, `/pstack-doctor` (or the
`pstack_doctor` tool) lists the agents that exist, and `/pstack-models` shows the
table in effect.

### 8. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*`
skill, or an existing harness). If not, offer once: "want a project-local
verification skill, so agents can drive the app the way a user does and prove
changes work? I can generate one with /create-verification-skill." On yes, invoke
`/create-verification-skill`. On no, move on without pushing.

### 9. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill. If not, offer
once: "want a formal verification skill, so agents can prove a key property of
your code holds in every case in scope, not only the cases tests reach? I can
generate one with /create-formal-verification-skill." On yes, invoke
`/create-formal-verification-skill`. On no, move on without pushing.
