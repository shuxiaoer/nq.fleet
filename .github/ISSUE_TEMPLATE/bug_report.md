---
name: Bug report
about: Report a command, agent, tool, or Fleet rule that behaves incorrectly
title: "[Bug] "
labels: ["bug"]
assignees: []
---

<!-- Thank you for taking the time to file this. Fill in what you can; delete what does not apply. -->

## What happened?

A clear description of the problem.

## What did you expect to happen?

## Steps to reproduce

1.
2.
3.

```text
Paste the exact command or message you typed, including the slash command if you used one.
```

## Which part of the plugin is involved?

Delete the lines that do not apply.

- A skill or playbook command, for example `/pstack-bug-fix` or `/principle-prove-it-works`
- A plugin command: `/pstack-doctor`, `/pstack-status`, `/pstack-loop`, `/pstack-off`, or another `/pstack-*` command
- A pstack agent: `poteto-agent`, `comment-sicko`, or a `pstack-agent-*` role agent
- A Fleet role agent: `fleet-*`
- A Fleet command: `/fleet-status`, `/fleet-budget`, `/fleet-ledger`, `/fleet-demand`, `/fleet-judge`, `/fleet-report`
- A tool: `pstack_*` or `fleet_*`
- A plugin hook or the plugin loading itself

## Environment

- nq.fleet version (from `package.json` or the installed package):
- opencode version (`opencode --version`):
- Node version (`node --version`):
- Operating system:
- Is oh-my-openagent installed alongside nq.fleet? yes / no

## Diagnostic output

Paste the output of `/pstack-doctor`. If a Fleet role or command is involved, also paste the output of `/fleet-status`.

```text

```

## Relevant logs

Paste any error output. Remove API keys, tokens, and private paths before posting.

```text

```

## Anything else?

Model names from `pstack-models.json` can help. Share the role-to-model mapping only; never share the file's secrets.
