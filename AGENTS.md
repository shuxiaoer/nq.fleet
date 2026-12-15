# AGENTS

This repository ports Lauren Tan's pstack to an opencode plugin. Read this before
changing anything.

## The three trees

| Tree | Owned by | Rule |
| --- | --- | --- |
| `vendor/pstack/` | upstream, pinned in `UPSTREAM.json` | Never edit. `scripts/vendor.mjs` replaces it wholesale when the pin moves. |
| `adapters/` | us | Every adaptation lives here: `rules.mjs`, `overrides/`, `overlay/`, `harness/`, `frontmatter.mjs`. |
| `skills/ agents/ docs/ automations/ commands/ manifest.json` | the build | Never edit by hand. `node scripts/build.mjs` regenerates them from the two trees above. |

If a generated file is wrong, fix the rule, the override, or the overlay, then
rebuild. `scripts/check.mjs` fails when generated output no longer matches the
build, when an upstream item is missing, or when an unadapted Cursor construct
survives.

## Commands

```bash
node scripts/build.mjs          # regenerate the tree
node scripts/check.mjs          # parity, cursor-isms, frontmatter, determinism, counts
node --test test/*.test.mjs     # unit tests (fake host, no opencode needed)
node scripts/smoke.mjs          # real opencode server against src/plugin.js
node scripts/smoke.mjs --tarball # npm pack, install, drive the packaged entry
bun test skills/poteto-mode/scripts/watch-pr   # upstream watch-pr tests
```

`npm run verify` runs all of it.

## How adaptation works

1. `adapters/rules.mjs` holds ordered regex rules applied to upstream markdown
   bodies only (not frontmatter, not code fences). Each rule carries a note.
2. `adapters/overrides/<vendor path>` replaces one file verbatim before the rule
   pass. Use it when a whole paragraph or section must be rewritten, not tweaked.
3. `adapters/overlay/<vendor path>` replaces any file (scripts included) with no
   rule pass. Use it for ported code.
4. Skill and agent frontmatter is normalized in `scripts/build.mjs`: only
   `name`/`description`/`license` (skills) and `description`/`mode`/`permission`
   (agents) survive. Everything else is a recorded drop.

Adding a rule: put it before the general rules it must beat (the file applies top
to bottom), add a test only if it changes behavior not covered by `check.mjs`, and
run `check`. A rule that fires on nothing is dead weight only if the upstream text
is gone; leave a note instead of guessing.

## Moving the upstream pin

```bash
node scripts/vendor.mjs --commit <40-char sha> --version <pstack version> --date <iso>
node scripts/check.mjs
git diff --stat   # expect only vendor/, inventory/, and any newly unmatched text
```

If `check` reports new cursor-isms, add rules or overrides for them before
committing. Never loosen the gate to pass a new upstream file.

## Plugin runtime

`src/plugin.js` is the only module the loader may see, and it exports exactly one
default function. opencode treats every named export as a second plugin, so a
helper exported from the entry would be instantiated twice.

- `src/index.js` wires hooks: `config` registers the skills path, the 97
  commands, and the agents; sticky mode is injected per turn; the loop runs on
  `session.idle` and a heartbeat timer keeps armed loops ticking when the
  session never goes idle; a `task` to a pstack agent gets the worker rule
  prepended.
- `src/models.js` reads `~/.config/opencode/pstack-models.json` and turns each
  role into an agent. opencode's `task` tool has no per-call model, so a role is
  an agent, not a parameter.
- `src/store.js` persists sticky and loop state under
  `${XDG_STATE_HOME:-~/.local/state}/nq.fleet/state.json`.
- `src/tools.js` exposes the five tools. Transcripts come from the client, never
  from storage files.

Adding a command: add it to `manifest.commands` in `scripts/build.mjs` (and to
`src/extras.js` if it is a plugin command). Adding a tool: implement it in
`src/tools.js` and cover it in `test/tools.test.mjs`.

## Tests that are not theatre

- `test/plugin.test.mjs` drives the real hook objects with a fake opencode host.
- `test/loop.test.mjs` injects the clock, so cooldown and caps are provable.
- `test/manifest.test.mjs` pins counts, names, and template shape.
- `scripts/smoke.mjs` is the only test that asks a real opencode binary; run it
  when touching `config`, `command.execute.before`, or the package entry.
- `scripts/check.mjs` is the port's contract: 60 skills, 22 playbooks, 2 agents,
  11 guide pages, 60 model-invocable skills, zero unadapted Cursor constructs, a
  byte-identical rebuild.

Do not weaken a test to pass a change. If a test encodes old behavior, change the
behavior and the test together, and say which in the commit message.
