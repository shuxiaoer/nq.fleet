# Software Factory — upgrade analysis (Lauren Tan / poteto)

This is the record behind the pstack + architecture upgrade. It states what
upstream actually contains, what we adopted, what we rejected and why, and the
one finding that changed the plan.

## 1. The upstream map

| Repo | What it is | Reuse value for nq.fleet |
| --- | --- | --- |
| `cursor/plugins/pstack` | 60 skills, 22 playbooks, `poteto-mode`, worker rules | already vendored, pinned |
| `poteto/noodle` | Go supervisor: scheduler LLM writes orders, "cook" agents run in worktrees, merge queue, event-sourced state | mechanisms, not architecture |
| `poteto/how` | explain, then critique; rubric + critic prompt | high: critique discipline |
| `poteto/verification-skill-example` | feature map + driver-less UI verification sample | rules: mock boundary, unreachable paths |
| `poteto/brainmaxxing` | Obsidian-vault memory + hook injection | low: recall/reflect already cover it |
| `microsoft/playwright` | trace.zip, HTML/JSON/JUnit reports | high: browser evidence |
| `antithesishq/bombadil` | property fuzzing, exit-code contract | high: property test contract |

## 2. The finding that set the scope

Upstream pstack at HEAD (`6806285`, 2026-12-31) is **byte-identical** to our
pin (`bcb1b6a`, plugin 0.15.51): 643/643 files unchanged, no added, removed, or
modified skill, playbook, agent, or guide. A re-vendor is a no-op. Therefore the
upgrade is not "pull new skills"; it is **pull the factory mechanisms** the
other repos carry, and keep the pin provenance current.

The full delta evidence is at the run's temp reports. The reproducible proof is:

```bash
git diff --no-index --name-status -M50 <HEAD>/pstack /Volumes/codebase/nq.fleet/vendor/pstack
curl -s "https://api.github.com/repos/cursor/plugins/commits?path=pstack&sha=6806285baa693aa11896f68bdb1b9d12d54ff779&per_page=5"
```

## 3. What we adopted (native fleet skills)

All four live in `fleet/skills/`, outside the deterministic build, so the
`check.mjs` counts (60 skills, 24 principles, 22 playbooks, 2 agents, 11 guide)
are untouched.

| Skill | Source | Mechanism kept |
| --- | --- | --- |
| `/judge-rubric` | `poteto/how` | six lenses (abstraction fit, data model, boundary discipline, evolution readiness, complexity vs value, consistency); severity `structural` / `concern` / `observation`; finding + evidence + impact |
| `/verification-boundary` | `poteto/verification-skill-example` | mocks only behind the external boundary; report every unreachable path; capture the artifact |
| `/property-test` | `antithesishq/bombadil` | exit codes `0` clean, `1` tool error, `2` property violation; time-boxed campaign; trace inspection |
| `/browser-evidence` | `microsoft/playwright` | `trace.zip`, HTML/JSON/JUnit, `retain-on-failure`; bind the artifact as judge evidence |

Source text was paraphrased, not copied verbatim; each skill credits the repo it
adapts. The `noodle` idea set is split across the governance modules below.

## 4. Governance architecture upgrades

- **Failure taxonomy** (`fleet/failure.js`): owner (`backend`,
  `scheduler_agent`, `cook_agent`, `runtime`) × scope (`system`, `order`,
  `stage`, `session`) × recoverability (`hard`, `recoverable`, `degrade`), with
  a stable class and a one-line renderer. `ledger.appendFailure` writes a typed
  `failure` action. This is the missing piece that lets a cook-agent mistake be
  fed back into the next dispatch instead of being logged as a bare `failed`.
- **Blocking verdicts** (`fleet/judge.js`): every `FAIL` carries
  `blocking: true`; `PASS` carries `blocking` from the engine (default false).
  A judge can also declare `yield` — the deliverable status, separate from the
  exit code. `verdictIsBlocking` exposes the gate. A failed gate stops the
  continuation instead of advancing past it.
- **Shared brief** (`fleet/progress.js`): `fleet_progress` now writes
  `.fleet/mise.json` with the panorama and the live text. Any role or
  `bg-progress.py` can read the dispatch state without the orchestrator
  re-deriving it. This is the `mise.json` idea from noodle.

## 5. What we rejected, and why

| Upstream idea | Why not |
| --- | --- |
| noodle's standalone Go daemon | nq.fleet runs inside opencode; the host owns subagents and their lifecycle. A child-process runtime, PID adoption, and stream-json parsing map to nothing here. |
| noodle's worktree-per-cook + auto-merge | every Fleet role has `can_merge = false`; merge is human-only. A merge queue would fight the governance boundary. |
| noodle's skills-as-only-extension-point | Fleet is a fixed 11-role registry with decision rights and budgets; the reverse shape. |
| brainmaxxing vault | no DB, no consent design, and its index injection conflicts with the guard-the-context-window principle. `recall`/`reflect` already cover the need. |
| playwright / bombadil as a bundled runtime | they are test artifacts, not runtime dependencies. We adopt their artifact contracts as skills; each project runs its own. |

## 6. Architecture decisions recorded

1. **Extend the native skill layer, not the vendor.** The vendor is a verbatim
   upstream snapshot; the build gates its counts. New factory skills go under
   `fleet/skills/` and register through `src/fleetSkills.js`.
2. **Governance modules stay dependency-free.** `failure.js` imports nothing,
   so ledger and judge can share it without a cycle.
3. **The test suite now runs the fleet suite.** `npm test` covers
   `test/*.test.mjs` **and** `test/fleet/*.test.mjs`. The old glob hid the fleet
   core tests; a role-count bug (issue #136) reached main because of it.
4. **Provenance stays current only when it changes something.** The pin bump to
   HEAD is documented and reproducible (`scripts/vendor.mjs`); it is a no-op in
   content, so we do not churn the tree for it.

## 7. Verification

- `node --test` (glob widened): includes the new `test/fleet/failure.test.mjs`;
  full fleet + plugin suites green.
- `node scripts/check.mjs`: parity, determinism, counts, cursor-isms all pass.
- `buildFleetSkillsCommands` registers all 12 native skills with no collision
  against the 97 manifest commands.
