---
name: diagram
description: "Turn a prose flow that needs several reads into a Mermaid diagram obvious at a glance. Pick the diagram type from the structure, apply the visual grammar, keep every fact."
license: MIT
---

# Diagram

Turn prose that needs several reads into a diagram whose structure is obvious at a glance. This is level 2 of the Karpathy 4-level explanation model (L1 prose → L2 diagram → L3 interactive HTML → L4 video). A diagram is not a picture of the text; it is a re-encoding of the text's structure into nodes and edges, so the reader sees the shape, not the sentences.

## Structure → diagram

Pick the diagram type from the shape of the prose, not from habit. The grammar of each diagram type matches one structure:

| Prose structure | Diagram | Why |
| --- | --- | --- |
| Sequence, process, steps, pipeline | `flowchart` (TD or LR) | Order and branching are the point. A flowchart's grammar is nodes + directed edges, which is exactly a sequence. |
| Hierarchy, taxonomy, org, containment | `mindmap` (or `graph TD`) | Parent-child is the point. A tree nests children under parents. |
| Relationship, entities, schema, foreign keys | `erDiagram` | Connections between things are the point. An ER diagram's grammar is entities + relationships. |
| State, lifecycle, modes, status | `stateDiagram-v2` | Transitions between states are the point. A statechart's grammar is states + events. |
| Time, schedule, roadmap, phases | `gantt` (or `timeline`) | When things happen is the point. A gantt puts bars on a time axis. |
| Comparison, options, pros-cons, matrix | table (or swimlane `flowchart`) | Side-by-side is the point. A table aligns rows and columns for comparison. |
| Decision, branching, if-then | `flowchart` with `{diamond}` nodes | Branching logic is the point. A decision tree forks on conditions. |
| Causality, feedback, loop | `flowchart` (causal loop) | Cause-effect cycles are the point. A loop diagram shows the cycle. |

A deterministic pick is available: `node fleet/diagram.js pick <structure>` prints the type (e.g. `pick sequence` → `flowchart`). The same table is encoded in `fleet/diagram.js` as `pickDiagramType`, so the prose and the code cannot drift.

## Visual grammar

1. **One node, one concept.** A box holds one idea. If a box needs an "and", split it.
2. **One edge, one relation.** An arrow shows one relation. If an arrow needs two reasons, split it.
3. **Label the edge, not the node.** The node is the thing; the edge is the relation. Put the condition or verb on the arrow (`-->|commit|`), not inside the box.
4. **Group with subgraph.** Use `subgraph` to show a phase, a lane, or a system. Containment becomes visible.
5. **Direction follows the flow.** `LR` for a linear process (reads left→right like time). `TD` for a hierarchy or decision tree (reads top→down like a tree).
6. **Cap the nodes (~12).** More than ~12 nodes becomes spaghetti. Split into two diagrams, or chunk with subgraphs.
7. **classDef for semantics, not decoration.** Color carries meaning (risk=red, decision=amber, terminal=green), not rainbow. `classDef risk fill:#fee, stroke:#c00;` then `class n1 risk`.
8. **Keep text short (STE100-friendly).** Node labels are a few words. Put the detail in the prose, not in the box.

## Mermaid correctness

1. **Quote labels with special characters.** A label with `(`, `)`, `[`, `]`, `{`, `}`, or `"` must be quoted: `A["Step (1)"]`. Bare parens are the #1 silent render failure.
2. **No bare parens in node text.** `A[Step (1)]` breaks; `A["Step (1)"]` renders.
3. **Deterministic ids.** Use stable ids (`arm`, `step1`, `load`), not auto-generated ones. Stable ids keep the diagram diffable and the edges addressable.
4. **Valid header.** Start with a valid diagram header: `flowchart TD`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram`, `gantt`, `mindmap`, `timeline`.
5. **Edge labels.** `A -->|label| B` or `A -- label --> B`. Quote if special chars: `A -->|"yes (commit)"| B`.
6. **Close every subgraph.** `subgraph id [title]` ... `end`.
7. **classDef once, apply by `class` or inline `:::`.** Keep it semantic.

A dependency-free linter checks rules 1, 2, and 4: `fleet/diagram.js` exports `validateMermaid(block)` → `{ ok, errors }`. It is not a full parser; it catches the common render-killers.

## How to apply

1. Read the prose. Name its structure (sequence, hierarchy, state, time, comparison…).
2. Pick the diagram type from the table above.
3. List the concepts (one per node) and the relations (one per edge). Cap at ~12 nodes; split if more.
4. Choose the direction (LR for process, TD for hierarchy/decision).
5. Draw. Group with subgraph. Color with classDef, semantically.
6. Lint with `validateMermaid`. Fix every unquoted bracket char.
7. Keep the prose facts. The diagram simplifies the structure; it does not drop the numbers, the citations, or the ✅/⚠️ marks.

## Before / after

Before (prose that needs several reads, from the nq.fleet three-system dispatch):

> "A user gives a task. Sisyphus, the orchestrator that lives in oh-my-openagent, reads the Fleet delegation table, which the plugin injected into the system prompt, and it matches the task to a Fleet role by semantic intent, then dispatches it with the task tool; the role, say fleet-luban, loads its skills with the skill() call, and those skills come from pstack, which supplies 60 skills, 22 playbooks, and the worker rules, and the role does the work, and meanwhile the Fleet layer records the run in a ledger, checks the budget with a preflight, and the judge returns a verdict with a receipt, and the daily report closes the loop."

After (the same flow as a Mermaid diagram; 7 nodes, 7 edges, 3 subgraphs):

```mermaid
flowchart TD
    subgraph OO[oh-my-openagent]
        S["Sisyphus (orchestrator)"]
    end
    subgraph FF[nq.fleet governance]
        R[fleet-luban role]
        G[registry + budget + ledger]
        J[judge verdict + receipt]
        RP[daily report]
    end
    subgraph PP[pstack]
        SK[skills + playbooks]
    end
    U[User task] --> S
    S -->|match by intent| R
    R -->|skill call| SK
    R --> G
    G --> J --> RP
    RP --> U
```

The diagram has 7 nodes and 7 edges. The prose's 7 concepts (user task, Sisyphus reads the table, the role, pstack skills, fleet registry/budget/ledger, judge verdict, daily report) are the 7 nodes; its 2 relations (match by intent, skill call) are the 2 labeled edges, and the other 5 edges are the structural path. The three subgraphs show the three systems (oh-my-openagent, nq.fleet, pstack), which the prose buried in clauses.

## What this skill does not do

It does not fabricate data. It does not draw a chart that lies (no node for a step that is not in the source; no edge for a relation that is not in the source). It does not drop numbers, citations, or ✅/⚠️ marks; those stay in the prose around the diagram. It does not translate. It does not add a node that carries no fact. It makes the same facts easier to see.

## Sources

- Barbara Minto, *The Pyramid Principle* — structure first: the governing thought at the top, key lines below, grouped support. A diagram's top node is the governing thought.
- Edward Tufte, *The Visual Display of Quantitative Information* and *Envisioning Information* — data-ink ratio, chartjunk, lie factor, small multiples. One concept per node; no decorative ink.
- Scott Berkun, *Confessions of a Public Speaker* and his writing on explanation — make the unfamiliar familiar; a diagram serves explanation.
- 3Blue1Brown (Grant Sanderson) — the first-frame principle; color as semantic, not decorative; build complexity step by step.
- Observable (observablehq.com) and NYT graphics — direct labeling, annotation, choosing the diagram type from the structure.
- Mermaid official docs (mermaid.js.org) — flowchart, sequence, state, ER, gantt, mindmap, timeline syntax.
