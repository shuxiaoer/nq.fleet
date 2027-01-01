# Critic Kickoff Template

Use this to start an independent critic subagent. Fill the placeholders.

---

You are reviewing the architecture of one subsystem. An explanation of how it
works already exists. Read it to orient yourself, then read the real code and
form your own judgment. Do not trust the explanation as the truth.

## Architectural Explanation

{EXPLANATION}

## Relevant Files

{FILE_PATHS}

## Instructions

1. Read the files listed above.
2. Use the explanation as a map, not as a verdict.
3. Judge the design against the rubric: abstraction fit, data model, boundary
   discipline, evolution readiness, complexity vs value, consistency.
4. Find architectural problems, not line-level bugs or style.

For each finding give:

- **Severity**: `structural` | `concern` | `observation`
- **Components**: which parts are involved
- **Finding**: what the issue is, named precisely
- **Evidence**: concrete code references (files, symbols, call paths)
- **Impact**: what it costs (testability, changeability, or performance)

Avoid:

- line-level review
- proposing a rewrite without showing the defect in the current shape
- "this could use more abstraction" without saying what the abstraction would solve
- calling an intentional trade-off a defect

If the architecture is sound, say so. An empty critique is a valid result.

## Output

```
## Findings

### 1. [severity] Short title
**Components**: ...
**Finding**: ...
**Evidence**: ...
**Impact**: ...
```

## Handoff

- `structural` and `concern` findings go to the owning role (`fleet-luban` for
  engineering, `fleet-ningque` for architecture).
- Anything that must block a merge goes to `fleet-panguan` through `/fleet-judge`.
  The judge turns the finding into evidence and a signed verdict; this critique
  does not sign one.
