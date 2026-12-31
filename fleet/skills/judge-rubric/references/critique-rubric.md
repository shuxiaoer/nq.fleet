# Architectural Critique Rubric

Read the real code first. Use whichever lens fits the subsystem you are reviewing.

## 1. Abstraction Fit

Ask whether the abstractions earn their place.

- Does each abstraction name a real concept, or is it a hedge against a change
  that may never come?
- Are boundaries placed between things that change independently?
- Do two components share implementation details they should not know?
- Is business logic separated from framework wiring, or tangled with it?

A flat, simple structure is fine when the domain is simple. Over-abstraction
is a defect too.

## 2. Data Model

Ask whether the shapes match the access pattern.

- Was the model shaped by how it was conceptually drawn, or by how it is read
  and written?
- Does code keep reshaping data because the model does not fit?
- Do types describe what is actually present at runtime, or claim more than
  exists?

## 3. Boundary Discipline

Ask whether the edges hold.

- Is validation concentrated at entry points, or repeated inside logic?
- Are errors handled at the boundary and propagated, or caught and rethrown at
  every layer?
- Does data cross boundaries in typed shapes, or as bags of optional fields?
- Can this subsystem be tested alone, or only with the whole system running?

## 4. Evolution Readiness

Ask whether the next change is cheap.

- If the most likely requirement landed tomorrow, how many files change?
- Which hard assumptions would need relaxing?
- Is the design integrated or bolted on?
- Is there legacy nobody depends on yet everybody must carry?

Do not fault a design for skipping unlikely futures. Judge only the plausible
ones given the trajectory.

## 5. Complexity vs Value

Ask whether the complexity budget is spent in the right place.

- Is complexity in the core invariant, or in boilerplate and indirection?
- Is there a simpler path with the same behavior?
- Does every component earn its existence?

## 6. Consistency

Ask whether this subsystem speaks the same language as the codebase.

- Are similar problems solved the same way elsewhere?
- If the pattern differs, is there a stated reason?
- Unexplained inconsistency is a maintenance cost; explained variation is a
  design choice.

## Severity tags

| Tag | Meaning |
| --- | --- |
| `structural` | A fundamental problem: wrong boundary, broken data model, coupling that blocks future work |
| `concern` | A real cost to working in or reasoning about the system, but not fundamentally broken |
| `observation` | Worth noting: a trade-off that may age badly, an inconsistent pattern, debt |
