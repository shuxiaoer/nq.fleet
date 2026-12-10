# Install-chain audit & handoff — nq.fleet v0.1.0

Status of the effort to make the nq.fleet install chain coherent end-to-end. The
engineering side (in the repo) is complete and verified; what remains is a short
list of human-only steps (merge, publish, release, credential) at the end.

## Audit findings

| Surface | Finding |
| --- | --- |
| Install path `opencode plugin nq.fleet` | fails today — the command resolves an npm name and the package is unpublished (`npm view nq.fleet` → E404). README now leads with the working git-clone path. |
| Install path git-clone + configurator | works — `packageRoot()` resolves from `import.meta.url`, so skills/agents/fleet load from the clone in any project; `scripts/install-plugin.mjs` (#84) does the `opencode.json` edit robustly (handles `plugin`/`plugins`, backs up, refuses bad JSON). |
| npm contract | package.json was not publish-ready on `main` (no `publishConfig`, `repository.url` lacked `git+`); the npm-ready package.json lives on `dev/ningque`. `assets/` and three README-referenced files were missing from `files`. |
| Release linkage | GitHub `v0.1.0` targets `main` (`b9ac3a7`) but `main` lacks `mergeWatch.js` (which the release body advertises) and the npm-ready package.json; the release has no tarball asset and its body says `npm install nq.fleet` (404s until publish). |

## Fix PRs (all open against `dev/ningque`, MERGEABLE/CLEAN, judge-PASS)

| PR | What it fixes |
| --- | --- |
| #79 | README install paths (git-clone leads, configurator wired, npm gated), ship `assets` posters, zh tools 15, dead npm/CI badges replaced with pending static |
| #80 | `fleet_judge` tool hashed evidence (was always EVIDENCE_EMPTY) + regression test |
| #81 | ship `AGENTS.md`/`CONTRIBUTING.md`/`UPSTREAM.json` so npm README links resolve |
| #82 | `fleet_report` skips incomplete runs (was ENOENT crash) + regression test |
| #84 | one-command install configurator `scripts/install-plugin.mjs` (+ `plugins` key) + regression test |

Two real latent bugs were found by a QA pass over the fleet tools and fixed with
regression tests (#80, #82). PR #78 (the release source: merge-watch + npm pkg
fix) was reviewed PASS and merge-safe.

## Verification (all green)

- `npm run verify`: check ok · 113 unit tests on this branch (116 across the fix PRs once #84's configurator tests merge) · source smoke · tarball smoke.
- Fleet tools (10) + runtime hooks (7) QA'd clean (after the 2 fixes).
- npm install path proven: packed tarball extracted to an installed-package
  layout loads and registers 97 commands / 12 base agents / 15 tools.
- All fix PRs trial-merged together: zero conflicts, gates green on the
  combined tree (692 files).

## Remaining human-only steps

1. Merge #80, #84, #81, #82, #79 into `dev/ningque` (pre-verified clean; merge #84 before #79 so the README's configurator command exists).
2. Merge #78 → `main` (brings merge-watch + the npm-ready package.json).
3. Re-cut `v0.1.0` on the new main (or cut `v0.1.1`); attach the tarball; fix the
   body (drop the merge-watch bullet if #78 is not merged, mark npm pending).
4. `npm publish nq.fleet` from an authenticated machine (package proven
   packable + loadable).
5. CI: grant a `workflow`-scoped token or a user SSH key, then push the prepared
   `auto/ci-real-badge-20261210-0943` branch (verified-green `ci.yml`).
6. Optional: move `panguan` off the `pangu` model family so judge receipts are not
   flagged `degraded_independence`.

Note: the git-clone path works today without any publish — use
`node scripts/install-plugin.mjs` (#84). `npm publish` unblocks the one-command
npm path (`opencode plugin nq.fleet`) for end users, and it needs npm credentials
this machine lacks (`ENEEDAUTH`).
