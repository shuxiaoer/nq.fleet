---
name: ambition
description: "Apply the ambition framework (Altitude/Depth/Range) on top of pstack methodology. Use when starting any non-trivial task to check if you are solving the right problem, using the right method, and needing the right team."
license: MIT
---

# Ambition Framework

Source: Felix Rieseberg (Anthropic engineering lead, Claude Code desktop lead),
"How to be more ambitious: A tutorial for humans with models".

The framework answers three questions. Check them in order: Altitude → Depth → Range.
If the goal is wrong, the method and team do not matter.

## Prerequisite

The model needs a computer that can install software and access all kinds of relevant
data (via MCP connectors or other means). Without this, all three types fail:
no software install means no expert tools; no data access means inferring from
second-hand summaries.

In Fleet: confirm MCP tools and data sources are available before applying ambition.
If they are missing, fix that first.

---

## Altitude (高度) — 目标之上的目标

**Question: Is the goal itself correct?**

Trigger: The task is a symptom (a bug, a one-off request). If you just do it, the
human repeats the same type of work.

Action: Before executing, ask "what is the goal beyond the goal?"

- Fixing a bug → ask which class of bugs it belongs to. Can this class be prevented?
- Delivering a feature → ask if there is a durable workflow that removes the loop.
- Test: if you would need a meeting to discuss what you are doing, go up a level.
- The goal beyond the goal is often not "finish faster" but "make finishing unnecessary".

### Three-level ladder (understand → decide → redesign)

Walk up as needed. Not every task needs all three levels.

| Level | Question | Pstack tools |
|---|---|---|
| **1. Understand** | What is actually happening? Give the model all raw data. | `investigation` playbook, `how` skill, `principle-experience-first`, `principle-model-the-domain` |
| **2. Decision** | What are the key decisions? List support and opposition for each. | `arena` skill (competing proposals), `interrogate` skill (adversarial review), `architect` skill (shape design) |
| **3. Redesign** | Design a better mechanism. Prove it could have caught the problem earlier. | `principle-redesign-from-first-principles`, `principle-build-the-lever`, `principle-encode-lessons-in-structure`, `principle-subtract-before-you-add` |

### Altitude check before playbook selection

Before selecting a pstack playbook, run this check:

1. Is this task a symptom of a deeper problem?
2. If I fix only the surface, will the human need to do this again?
3. Can I go up a level (add a test, add a lint, add a type, build a tool)?
4. If yes, adjust the task scope to include the altitude fix.

---

## Depth (深度) — 像领域第一的专家那样工作

**Question: Is the method correct?**

Trigger: About to use a naive/default tool (guess, printf, markdown table, self-grading).

Action: Use the expert's tools, not markdown tables.

### Four-question rewrite

Answer these four questions, then rewrite "I will do X" into
"I use tool T on raw material M to produce evidence E, verified by external judge J".

| # | Question | Pstack tools |
|---|---|---|
| 1 | What would the #1 person in this field do that the task did not ask for? | `principle-experience-first`, `principle-model-the-domain` |
| 2 | What is the rawest material? | `principle-guard-the-context-window`, `how` skill — go back to raw data/logs/repro, not second-hand summaries |
| 3 | What are the specific methods and tools? | `principle-prove-it-works`, `benchmark-checklist` skill, `blast-radius` skill — name the tool, not "I will be careful" |
| 4 | Besides me, what else can prove this is correct? | `interrogate` skill, `fleet-panguan` (external judge), `principle-fix-root-causes` — never self-grade |

### Depth check during playbook execution

During any playbook step:

1. Am I using a naive tool (guess, printf, markdown table)? Switch to the expert tool.
2. Am I inferring from second-hand data? Go back to the raw material.
3. Am I self-grading? Get an external judge (`interrogate` or `fleet-panguan`).
4. Did I pick an "unreasonable" target and insist it is fully solvable?

---

## Range (范围) — 调多个领域，而不是一个

**Question: Is the team correct?**

Trigger: The task needs a domain you do not have, or verification would become self-grading.

Action: Swap nouns for verbs. Not "a deck" but "convince a group of busy people of a
causal story and get them to decide in 30 minutes under uncertainty".

### Team composition mapping

| Need | Pstack/Fleet tool |
|---|---|
| Parallel independent work | `swarm` skill — fan out N workers |
| Multiple design directions | `arena` skill — N parallel candidates, cross-judge |
| Adversarial verification | `interrogate` skill — adversarial reviewers with evidence |
| Cross-domain expertise | Fleet roles — request crew in output, orchestrator dispatches |
| Read-only investigation | `explore` subagent or `investigation` playbook |

### Range check before playbook selection

1. Does this task need a domain I do not have?
2. Would verification become self-grading?
3. If yes, list the needed fleet roles in your output and request crew.
4. The orchestrator (Sisyphus) dispatches `task(subagent_type="fleet-<roleId>")`.

---

## Integration with pstack workflow

When you receive a task:

1. Load `poteto-mode` skill (pstack methodology).
2. Load this `ambition` skill (Altitude/Depth/Range lens).
3. **Altitude check**: Is this the right problem? Should I go up a level?
4. **Range check**: Do I need other domains? Request crew if yes.
5. Select the playbook from poteto-mode's Playbooks section.
6. **During execution**: Depth check — am I using expert tools and external judges?
7. **After completion**: Altitude check — did I build the lever? Encode lessons in structure?
8. Unslop the reply. Verify on the real surface.

## Fleet role ambition variations

Each fleet role has its own ambition emphasis (see `fleet/agents.js` ROLE_SKILLS):

- **寕缺** (CTO): Altitude-first — architecture decisions that make future changes cheap.
- **鲁班** (engineer): Depth-first — real tools (debugger, profiler, type system), not printf.
- **猫头鹰** (reviewer): Depth-first — hard review tools (blast-radius, vulture, lint).
- **啄木鸟** (governance): Altitude-first — prevent recurrence, not just clean up.
- **墨客** (SDD): Altitude-first — self-verifying changes (executable scenarios).
- **画师** (React): Depth-first — component tree, state model, performance budget.
- **亭亭玉立** (UI/UX): Depth-first — HIG, token system, usability checks.
- **小馒头** (full-stack): Altitude-first — end-to-end closure, reusable path.
- **算盘** (requirements): Altitude-first — decide what not to build.
- **判官** (judge): Depth-first — SHA binding, receipts, author ≠ judge.

---

## Anti-patterns

- Using Altitude on creative tasks (it works less well — over-engineering).
- Using Depth to justify tool sprawl (name the tool that fits the job, not every tool).
- Using Range to avoid solo work (fan out only when domains are genuinely needed).
- Relaxing the predicate to declare victory (a plateau is not a stop).
- Self-grading (always use an external judge: `interrogate` or `fleet-panguan`).
