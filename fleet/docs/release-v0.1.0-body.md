# Release v0.1.0 — corrected body
<!-- lint: no-author-required -->

npm v0.1.0 is live (published 2026-12-11). This file is the GitHub Release body
source; editing a GitHub Release is a human-only action.

## Corrected release body

First release of nq.fleet — AI Fleet governance plugin for opencode.

## What's included
- 10 Fleet roles with personas, permissions, budgets (fleet/fleet.yaml)
- 60 skills, 22 playbooks, 97 commands (pstack port)
- Governance engine: registry, budget, ledger, judge, receipt, queue, waves, recover, checkpoint, demand, report
- Merge-watch loop: guaranteed merge-needed PR notification
- 116 tests, smoke source + tarball green

## Install

Published on npm. One command:

```bash
opencode plugin nq.fleet
```

From source:

```bash
git clone https://github.com/shuxiaoer/nq.fleet
cd nq.fleet && npm install
node scripts/install-plugin.mjs            # this project
node scripts/install-plugin.mjs --global   # all projects
```

Then restart opencode.

## Re-cut / release commands (human-only)

`v0.1.0` is already cut on `main` and npm `nq.fleet@0.1.0` is live. To re-cut or
attach the tarball:

```bash
git fetch origin
git checkout main && git pull --ff-only
# Option A: re-cut v0.1.0 on the new main (destructive; deletes the old tag)
git push origin :refs/tags/v0.1.0
git tag v0.1.0
git push origin v0.1.0
gh release edit v0.1.0 --repo shuxiaoer/nq.fleet --target main \
  --title "v0.1.0 — first release" --body-file fleet/docs/release-v0.1.0-body.md
# Option B: cut v0.1.1 instead (bump package.json to 0.1.1 first)
# then: gh release create v0.1.1 --target main --title ... --body-file ...

# Attach the packed tarball:
gh release upload v0.1.0 --repo shuxiaoer/nq.fleet nq.fleet-0.1.0.tgz
```

If #78 is not merged, delete the “Merge-watch loop” bullet from the body. If the
install-chain fix PRs are not all merged, use “113 tests” instead of “116”.
