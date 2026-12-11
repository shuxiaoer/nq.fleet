# Install-chain audit & handoff — nq.fleet v0.2.0
<!-- lint: no-author-required -->

Status of the effort to make the nq.fleet install chain coherent end-to-end. The
engineering side (in the repo) is complete and verified, the package is live on
npm (latest=0.2.0, 2026-12-11), OIDC trusted publishing is configured and proven
end-to-end, and the staged placeholder is deprecated. What remains is a short
list of optional human-only steps (CI badge, panguan model family).

## Audit findings

| Surface | Finding |
| --- | --- |
| Install path `opencode plugin nq.fleet` | works now — `nq.fleet@0.2.0` is live on npm (`npm view nq.fleet` resolves, tarball + integrity present). README leads with it, git-clone is the source alternative. |
| Install path git-clone + configurator | works — `packageRoot()` resolves from `import.meta.url`, so skills/agents/fleet load from the clone in any project; `scripts/install-plugin.mjs` (#84) does the `opencode.json` edit robustly (handles `plugin`/`plugins`, backs up, refuses bad JSON). |
| npm contract | shipped: `publishConfig.access=public`, `repository.url` has `git+`, `assets/` and README-referenced files are in `files`. |
| Release linkage | GitHub `v0.1.0` targets `main`; npm `nq.fleet@0.2.0` live (latest); `v0.2.0` tag cut on `main` and published via OIDC trusted publishing with provenance. |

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

1. ~~Merge #80, #84, #81, #82, #79 into `dev/ningque`~~ — done.
2. ~~Merge #78 → `main`~~ — done.
3. ~~Re-cut `v0.1.0` on the new main~~ — done (`v0.1.0` targets `main`).
4. ~~`npm publish nq.fleet` from an authenticated machine~~ — **done 2026-12-11**: `nq.fleet@0.1.0` was live (staged publishing + browser approve; security-key 2FA). Superseded by `0.2.0`.
5. ~~`nq.fleet@0.2.0` via OIDC trusted publishing~~ — **done 2026-12-11**: `v0.2.0` tag pushed → GitHub Actions `publish.yml` ran (21s) → `npm publish` with OIDC → `+ nq.fleet@0.2.0`, provenance signed and published to sigstore. `latest=0.2.0`, integrity `sha512-BqYfcCkMLiUke…`.
6. ~~Deprecate `0.0.0-stage` placeholder~~ — **done 2026-12-11**: deprecated with message "placeholder superseded by 0.1.0".
7. CI: grant a `workflow`-scoped token or a user SSH key, then push the prepared
   `auto/ci-real-badge-20261210-0943` branch (verified-green `ci.yml`).
8. Optional: move `panguan` off the `pangu` model family so judge receipts are not
   flagged `degraded_independence`.

Note: the git-clone path works without any publish — use
`node scripts/install-plugin.mjs` (#84). The one-command npm path
(`opencode plugin nq.fleet`) is live; future releases publish from CI via OIDC
(trusted publisher configured, provenance automatic). See
`fleet/docs/publish/npm-v0.1.0-retrospective.md`.
