---
name: verification-boundary
description: "Verify on the real surface, not a mock of it: the mock boundary rule, the unreachable-path report, and the evidence that proves the check ran. Use before declaring any feature done."
license: MIT
---

# Verification Boundary

A test that passes proves nothing if it cannot fail on the real surface. This
skill sets three rules that keep verification honest.

## Rule 1 - Mocks live behind the external boundary

A mock is allowed only where the system meets an external service, network, or
database you cannot run in CI. Everything inside the system under test must run
for real.

- Replace a payment gateway with a mock at the HTTP edge: allowed.
- Replace the function you claim to test with a stub: not allowed.
- A mock that returns the value your code expects is a record of the answer, not
  a test of the behavior.

Ask: "If this mock returned the wrong value, would the test fail?" If no, the
test is a mirror, not a check.

## Rule 2 - Report the unreachable paths

Every test run must list what it could not reach.

- Which acceptance criterion or branch has no coverage here?
- Which path is unreachable because a service, permission, or device is absent?
- Which path is covered only on a surface you did not exercise?

State each gap as `unreachable: <path> - <reason>`. Do not silently omit it. A
gap you name is a finding; a gap you hide becomes a defect.

## Rule 3 - Capture the evidence

A claim of "verified" must carry a machine-checked artifact.

- Record the exact command and its exit code, not a paraphrase.
- Save the artifact: test output, trace file, screenshot, HTTP status + body,
  or a fixture hash.
- Prefer an artifact a third party can re-run or re-read over your summary.

Then hand the artifact to the fleet ledger:

```bash
node fleet/longtaskctl.mjs evidence --run <run_id> --name <file> --file <path> --kind test
```

## Before / after

Before a change, write down the acceptance criteria and the surface that proves
them. After the change, run the proof on that surface and attach the output.

If the surface is unavailable (service down, permission denied), still report:
`unreachable: <path> - <reason>` and keep the seed data. Do not report green.

## Handoff

Findings and artifacts go to the judge (`fleet-panguan`), which binds the evidence
into a receipt. If the real surface cannot be exercised, the run is `FAIL` with
the unreachable reason; never pretend the mock is the real thing.
