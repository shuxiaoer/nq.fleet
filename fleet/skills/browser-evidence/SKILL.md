---
name: browser-evidence
description: "Capture a browser proof with Playwright artifacts (trace, HTML report, JSON/JUnit) and bind it as judge evidence. Use for any UI change that must be seen, not asserted."
license: MIT
---

# Browser Evidence

For a visual or interactive change, the proof is a rendered surface, not a unit
test. Drive the real page, record the artifact, and hand it to the judge.

## Capture

Run the target's Playwright setup (or the project's browser skill) and produce:

- `trace.zip` per test (self-contained; includes DOM snapshots and network)
- an HTML report folder, plus JSON and JUnit for machine consumption
- a merge of shard reports when the run is split

Prefer `trace: retain-on-failure` so a passing run does not drown you in data.

## Make the assertion machine-checked

- A screenshot you eyeball is a note, not evidence.
- Use Playwright's expect/locator assertions for visible ids, text, and state.
- Keep the raw JSON next to the screenshot; the judge reads the JSON.

## Bind to the judge

```bash
node fleet/longtaskctl.mjs evidence --run <run_id> --name trace.zip --file <trace.zip> --kind test
node fleet/longtaskctl.mjs evidence --run <run_id> --name report.json --file <report.json> --kind test
```

The ledger hashes the file; the judge folds the sorted evidence hashes into the
receipt's `input_digest`. A receipt bound to a trace proves the surface was
exercised at that commit.

## Surface rules

- Use the owned engine for pages with no login; use the attached engine only
  when the page needs the user's signed-in state.
- Never clear cookies or site data on a live profile.
- Assert visible components, the primary action, and the resulting state; do
  not pin prose.
- If the browser or the service is unavailable, record `unreachable` and keep
  the seed data; do not fabricate a passing screenshot.

## Handoff

Attach the artifact path and the exit code to the run, then let
`fleet-panguan` judge it. A UI change without a browser artifact is not done.
