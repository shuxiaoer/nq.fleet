---
name: Feature request
about: Suggest a skill adaptation, a plugin hook, or a Fleet engine feature
title: "[Feature] "
labels: ["enhancement"]
assignees: []
---

<!-- To add or change a Fleet role, use the "Fleet role proposal" template instead; a role needs budget, permissions, and an owner, and it follows its own process. -->

## The problem

What are you trying to do, and what makes it hard or impossible today?

```text
A short example of the request you would type, or the command you would run.
```

## The change you would like to see

A clear description of the behavior you want.

## Which system does it belong to?

Delete the lines that do not apply.

- pstack port: a skill or playbook adaptation, an adapter rule, an override, or an overlay
- Plugin runtime: a command, an agent, a tool, or a hook in `src/`
- Fleet layer: a change to the registry rules, the budget, judge, demand, ledger, or report modules in `fleet/`
- Orchestration: how the delegation table is built or injected, or how Fleet roles work with oh-my-openagent
- Documentation

## Alternatives you have considered

A short description of any workaround or other design you tried or rejected.

## How would we know it works?

Describe a check that would pass after the change and fail before it: a test, a command and its expected output, or a scenario on the real surface. In this project a change is verified on the real artifact, not on a self-report.

## Anything else?

Links to the upstream pstack behavior, if the request concerns the port.
