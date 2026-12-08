---
name: Fleet role proposal
about: Propose a new Fleet role or a change to an existing one's budget, permissions, or autonomy
title: "[Fleet role] "
labels: ["enhancement"]
assignees: []
---

<!-- A Fleet role is a governance decision: it gets a budget, an autonomy ceiling, and a human owner. Please open this issue and wait for agreement from a maintainer before opening a pull request. -->

## The role in one line

- **id** (unique, lowercase; the agent will be `fleet-<id>`):
- **name** (the persona; Chinese and an English gloss are both welcome):
- **specialty**:

## Governance fields

These are required by `fleet/registry.js`. A proposal that leaves any of them out cannot be merged.

- **activation**: `standing`, `rotating`, `on-demand`, or `judge`
- **human_owner** (a named person accountable for what this role produces):
- **scorecard_dim** (required for `standing` and `rotating` roles; the dimension the role is scored on):
- **daily_budget_usd** (zero or more):
- **permissions** (which of the following may be `true`? Only `can_open_pr` can be):
  - `can_open_pr`: true / false
  - `can_merge`: false
  - `can_publish`: false
  - `can_write_prod_data`: false
  - `can_edit_constraint_plane`: false
- **autonomy_max**: `L0` (observe), `L1` (recommend), or `L2` (act with approval). `L3` is never granted. A judge must be `L0`.
- **cadence**:
- **model** (`provider/model`):

## Dispatch metadata

The orchestrator reads these to decide when to send work to the role. Write them for meaning, not for exact keyword matches.

- **category** (for example `advisor`, `quick`, `writing`, `visual-engineering`):
- **cost**: `CHEAP` or `EXPENSIVE`
- **triggers**: pairs of domain and phrases, one per line (`domain: phrases`)
- **useWhen**:
- **avoidWhen**:

## Why a new role?

What can the existing ten roles not do? Name any whose `useWhen` overlaps with this one and explain how a request would tell them apart.

## Does it fit the envelope?

The registry enforces these limits. Check what applies:

- [ ] If `standing`, there are fewer than 4 standing roles today, or this proposal retires one
- [ ] If `standing`, the standing roles' `daily_budget_usd` still sum to $6.00 or less after the change
- [ ] The fleet total stays at or under $10.00 per day
- [ ] The role does not merge, publish, write production data, or edit the constraint plane

## The registry entry

A draft in the same shape as `fleet/fleet.yaml`:

```yaml
  - id: 
    name: 
    activation: 
    human_owner: ""
    autonomy_max: 
    daily_budget_usd: 
    scorecard_dim: 
    cadence: []
    model: ""
    permissions:
      can_open_pr: true
      can_merge: false
      can_publish: false
      can_write_prod_data: false
      can_edit_constraint_plane: false
```

## Additional context

Links, notes, or a sample task this role would handle well.
