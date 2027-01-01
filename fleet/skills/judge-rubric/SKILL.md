---
name: judge-rubric
description: "Critique an architecture before you commit to it: six lenses, severity-tagged findings with concrete evidence, and a handoff to the fleet judge. Use on design, refactor, and module-boundary work."
license: MIT
---

# Judge Rubric

Explain first, then critique. Run this before a large change lands, and after an
implementation passes. It outputs findings a human or `fleet-panguan` can act on.

## When to use

- A refactor touches module boundaries or data flow.
- A subsystem is hard to test, hard to change, or keeps breaking in one place.
- You are about to open a PR and want the design checked, not just the diff.

## Steps

1. **Explain the subsystem in plain terms.** One paragraph on what it does, how
   data flows, and where the seams are. If you cannot explain it, you are not
   ready to critique it.
2. **Read the real code.** Do not critique from the explanation alone. The
   explanation is a map; the code is the ground.
3. **Run the six lenses** (`references/critique-rubric.md`). Use only the lenses
   that apply. An empty critique is a valid outcome.
4. **Tag each finding** with `structural`, `concern`, or `observation`
   (`references/critic-prompt.md` for the field definitions).
5. **Hand off.** Findings that name a real defect go to the owner role. Findings
   that block a merge go to `fleet-panguan` through `/fleet-judge`.

## The six lenses

| Lens | Question |
| --- | --- |
| Abstraction Fit | Does each abstraction carry a real concept, or is it a layer "in case"? |
| Data Model | Do the shapes fit how the data is actually read and written? |
| Boundary Discipline | Is validation and error handling at the edge, or scattered? |
| Evolution Readiness | If the next requirement lands, does it touch one file or everything? |
| Complexity vs Value | Is complexity where the hard invariant actually is? |
| Consistency | Are similar problems solved the same way as elsewhere? |

## Output

```
## Findings

### 1. [structural|concern|observation] title
**Components**: the parts involved
**Finding**: the architectural issue, named precisely
**Evidence**: concrete files/symbols that show it
**Impact**: the cost (testability, changeability, or performance)
```

Rules for the output: name components, not vibes. Show the dependency chain.
Do not propose a rewrite without showing the defect in the current shape.
Do not call an intentional trade-off a defect. If the architecture is sound,
say that and stop.

## Boundary

This skill critiques architecture; it does not replace the fleet judge. The
judge runs evidence gates and signs a receipt. `judge-rubric` produces the
reasoning a human reviewer or a judge lane can read.
