---
name: property-test
description: "Run bounded Bombadil fuzzing against a UI or API and read the exit-code contract: 0 clean, 1 tool error, 2 property violation. Use for random-input property tests in CI."
license: MIT
---

# Property Test (Bombadil)

Bombadil is a property-based random-input tester (Antithesis). It runs a
bounded campaign against a live surface and prints a trace you can inspect.
Use it where a human cannot: random clicks, random inputs, timing.

## Contract

| Exit code | Meaning | Action |
| --- | --- | --- |
| `0` | Campaign finished clean | Continue |
| `1` | Tool or environment error | Fix the harness, re-run |
| `2` | A property was violated | Fail the run; investigate the trace |

Do not treat `2` as a test bug. It is a finding.

## Specification

A specification is TypeScript that exports temporal-logic properties and
weighted action generators. Each captured state runs all generators into a
weighted tree; Bombadil picks a branch and fills ranges at random.

Write properties in plain assertions, not in generated scenarios. Keep the
generators honest so a violated property is a real product bug.

## Run a time-boxed campaign

Run from the project root. A time-bound avoids an unbounded CI job.

```sh
./node_modules/.bin/bombadil --timeout 5m --exit-on-violation ./spec
```

If `--exit-on-violation` is unavailable in the installed version, inspect the
exit code and trace yourself. Do not assume newer options exist:

```sh
bombadil --version
bombadil --help
bombadil skill show writing-specifications
bombadil skill show investigating-failures
```

## Read the trace

`bombadil trace` prints the captured trace as text or JSON. Look for the
violated property and the action sequence that reached it.

```sh
bombadil trace path/to/trace
```

## Report

For a clean run: name the surface, the property set, and the time box.
For a violation: attach the trace, the violated property, and the minimal
reproducer in the trace. Never summarize a violation away.

## CI integration

Schedule a time-boxed fuzz job (not every commit). Expect exit `2` on a finding
and fail on it. Keep the trace as an artifact:

```yaml
- name: property test
  run: ./node_modules/.bin/bombadil --timeout 5m --exit-on-violation ./spec
```

## Caveat

Bombadil is a separate dependency. If the project does not carry it, do not
fabricate a run; record the surface as `unreachable` and note the missing tool.
