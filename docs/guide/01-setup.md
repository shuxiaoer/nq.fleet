# Set up pstack

In this page you install the plugin, pick which models pstack uses, and run your first task. Setup is one line in `opencode.json` plus a short conversation.

## Install the plugin

pstack ships as an opencode plugin. Point opencode at the entry file. Add it to `opencode.json`, or to `~/.config/opencode/opencode.json` to enable it for every project. The path must be absolute:

```jsonc
{
  "plugin": ["file:///absolute/path/to/nq.fleet/src/plugin.js"]
}
```

Restart opencode. It loads the plugin and registers every pstack skill as a slash command, so `/poteto-mode`, `/how`, `/why`, `/arena`, and the rest are ready to type.

Once the package is on npm, `opencode plugin nq.fleet` does the same install in one command.

The [Claude Code adapter](../harness/claude-code.md) covers the Claude Code differences.

## Pick your models

Run:

```text
/setup-pstack
```

[`/setup-pstack`](../../skills/setup-pstack/SKILL.md) detects the models `opencode models` prints, asks for a budget, shows you each role (code delegates, judgment, the review panels), and asks what you want. Answer the questions. It writes `~/.config/opencode/pstack-models.json`, the file the plugin reads at startup to register one agent per mapped role.

With no file written, every role runs on the parent chat's model, which needs no setup at all. Give a role its own model and the plugin registers an agent for it at the next start. `large` keeps the strongest model you have for every role, `medium` moves routine roles down a tier, and `small` uses the cheapest model that still works, with the review panels keeping at least one strong seat. A panel list's length sets the fan-out, so three entries means three agents.

You only override what you care about. A role with no line in `pstack-models.json` runs on the parent chat's model. To send a role back to the parent, delete its line. A rerun of `/setup-pstack` keeps any role you mapped yourself, replaces the roles it recognizes, tells you which, and keeps your other choices. The plugin reads the file once per process, so restart opencode after a change.

You might be wondering what happens with Auto. Set a role to `inherit-parent` or `auto`, or leave it out, and the plugin registers no agent for it: spawn `poteto-agent` and it runs on the parent chat's model. Both values mean the same thing, and neither is a model slug. For a panel role the value is a list, and one agent runs per entry, so the list length sets the panel size. Setup also configures `swarm workers`, the default model for every `/swarm` worker unless a race names a model for each arm.

## Accept the verification offers, or don't

At the end of setup, `/setup-pstack` looks for a way to prove app behavior in your project, either a `verify-*` skill or an existing harness. If it finds neither, it offers once to generate one with [`/create-verification-skill`](../../skills/create-verification-skill/SKILL.md).

Say yes and it writes `.opencode/skills/verify-<app>/`, a project-local skill that teaches agents to drive your app the way a user does. It proves the skill works once before handing it over. Say no and setup moves on. You can run `/create-verification-skill` yourself any time. [Verify and ship](./06-verify-and-ship.md#create-a-project-verification-skill) covers it in depth.

If you're new to pstack, say yes. An agent that can check its own work keeps going until the check passes. An agent that can't hands every result back to you to check by hand. Of everything in this guide, the verification skill pays off the most.

Then setup offers once to generate a formal verification skill with [`/create-formal-verification-skill`](../../skills/create-formal-verification-skill/SKILL.md), unless the project already has one. Tests check the cases someone thought to write. A formal verification skill checks one key property of your code, such as "a job never runs twice at once", in every case within a stated scope. Say yes when your code has concurrency, retries, a state machine, or a parser, where a bug is costly and tests rarely reach the case that breaks. Otherwise say no, and run it later if that changes. [Verify and ship](./06-verify-and-ship.md#prove-a-property-with-a-formal-verification-skill) covers it.

After setup, restart opencode. The plugin reads the models file once per process.

## Keep the cost in check

pstack spends extra tokens on subagents and review panels. That's the price of the rigor. To spend fewer:

- Rerun `/setup-pstack` and pick a smaller budget or cheaper models. A strong model in the main chat with cheaper, faster models in the code roles is a good split.
- Set a role to `auto` or `inherit-parent` so it runs on the chat's own model.
- Shorten a panel list. Each entry runs one subagent.
- Save `/poteto-mode` for work that needs rigor. A small, obvious edit doesn't.

## Run your first task

Pick something real but small, and describe it the way you'd describe it to a colleague:

```text
/poteto-mode add a --json flag to this command. text output stays byte-identical. verify both.
```

Watch the todo list. Its first items are the matched playbook's steps copied in, the Feature playbook for this prompt.

From here you can type normal follow-ups. To keep `/poteto-mode` on for the whole session, type it once. It stays on until you type `/pstack-off`, and the plugin injects the skill on every turn. Plain `/poteto-mode` is the only way to start it.

Next: [Route work through `/poteto-mode`](./02-poteto-mode.md).
