# nq.fleet Tutorial — Install Both Capabilities and Wire a Multi-Repo Workspace

> A step-by-step path from an empty machine to a working setup: the governance
> plugin installed, the multi-repo CLI installed, and a `workspace.yaml` that lets
> one terminal reach every clone. Every command below was run on macOS (zsh, Node 26,
> Python 3 with PyYAML). Exit codes are asserted, not assumed.

nq.fleet ships two capabilities in one repository. They install separately and
answer different questions:

| Capability | Tool | Question it answers |
| --- | --- | --- |
| AI fleet governance | `nq.fleet` (npm, opencode plugin) | Who may do what, with what budget, verified by whom |
| Multi-repo workspace CLI | `nq.fleetcli` (Python + zsh) | Which repo am I touching, and is this command allowed here |

The plugin is pure Node and ships on npm. The CLI is a Python dispatcher plus a zsh
entry file; it installs from a clone.

---

## Part 1 — Install the governance plugin

### Option A: from npm (one command)

```bash
opencode plugin nq.fleet
```

`nq.fleet@0.2.0` is published. Restart opencode afterwards.

### Option B: from a clone (run this repo's own code)

```bash
git clone https://github.com/shuxiaoer/nq.fleet
cd nq.fleet
npm install
node scripts/install-plugin.mjs            # this project's opencode.json
node scripts/install-plugin.mjs --global   # every project
```

The configurator writes an absolute `file://` entry, backs `opencode.json` up to
`.bak`, and is safe to re-run. To wire it by hand instead:

```json
{ "plugin": ["file:///absolute/path/to/nq.fleet/src/plugin.js"] }
```

### Verify

```bash
opencode run /pstack-doctor   # what the plugin loaded
```

A healthy load registers 103 commands, 12 base agents, and 15 tools.

### Map models to roles (once)

Run `/setup-pstack` in the opencode TUI. It lists the models `opencode models`
prints, asks for a budget per role, and writes
`~/.config/opencode/pstack-models.json`. Any role you leave out runs on the parent
chat's model.

---

## Part 2 — Install the multi-repo CLI

The CLI needs Node only to run the installer; the tool itself is Python 3 and zsh.

```bash
git clone https://github.com/shuxiaoer/nq.fleet && cd nq.fleet
node scripts/install-cli.mjs
```

This lays down three files in `~/.local/bin` (override the directory with
`NF_BIN_DIR`):

| File | Purpose |
| --- | --- |
| `nq.fleetcli` | the dispatcher (Python, mode 755) |
| `nf` | short alias symlink to the dispatcher |
| `nq.fleetcli.zsh` | shell entry: `nq.fleetcli`, `nqc` (cd), `nqg` (git), completions |

Then add two lines to `~/.zshrc`:

```bash
source ~/.local/bin/nq.fleetcli.zsh
export NF_CONFIG=$HOME/workspace.yaml
```

The installer never edits `~/.zshrc` itself; it prints those lines. `NF_CONFIG` is
optional — without it the CLI walks up from the cwd looking for `workspace.yaml`.

Verify the install:

```bash
nq.fleetcli --help     # prints usage
nf --help              # the alias resolves to the same dispatcher
```

---

## Part 3 — Create the workspace routing table

`workspace.yaml` is the single source of truth for the CLI. Do not hand-write it;
let the wizard build it, then edit:

```bash
node scripts/install-cli.mjs --init --root /absolute/path/to/your/code
```

`--init` scans the root for directories containing `.git` (including nested
clones, which is how submodules are named), picks the interpreter from an
`ontonexus/.venv/bin/python` when present, collects every repo that has a `src/`
package into `pythonpath`, and writes the file. It refuses to overwrite an
existing config unless you pass `--force`.

For a workspace shaped like the one this project was developed against, the result
looks like this:

```yaml
version: "1"
root: /Users/you/codebase
workspace_file: codebase.code-workspace
interpreter: ontonexus/.venv/bin/python
pythonpath: [ontonexus/src, ningque/src]

repos:
  - id: ontonexus
    local: ontonexus
    github: you/ontonexus
    role: kernel
    classification: company-upstream
    mode: source

  - id: health-suite
    local: health-suite
    github: you/health-suite
    role: industry-project
    classification: company-internal
    mode: source

  - id: nexent
    local: nexent
    github: ModelEngine-Group/nexent
    role: reference
    classification: external
    mode: reference-readonly
```

### The four groups

A repo may live in any of these groups; the CLI flattens them all into one
`id → path / mode / classification` table.

| Group | Meaning |
| --- | --- |
| `repos` | editable source working copies |
| `product_repos` | standalone product repos |
| `reference_repos` | third-party read-only references |
| `local_access_points` | personal gateways that are not git repos |

### The three fields that matter

- **`mode`** — `source` is writable; `reference-readonly` and `snapshot-readonly`
  are read-only projections. A write against a read-only repo is **blocked**.
- **`classification`** — `personal` / `company-internal` / `company-upstream` /
  `external`. Drives the push-leak warning, not a hard block.
- **`local`** — relative to `root`. Nested paths are fine: `watchface/niuma-box`.

---

## Part 4 — Day-to-day use

```bash
nq.fleetcli list                     # every id, with group / role / mode / class
nq.fleetcli show                     # full table with remote and note
nq.fleetcli which health-suite       # resolved path + whether it is read-only

nq.fleetcli health-suite -- pytest -q     # run tests in that repo
nf ontonexus git status -sb               # short alias; "--" is optional
nqc ningque                               # cd into the repo directory
nqg ontonexus log --oneline -5            # shorthand for nq.fleetcli <id> -- git ...

nq.fleetcli --dry-run health-suite -- pip install -e .   # see the verdict first
```

Global options must come **before** the id. Everything after the id is passed to
the command verbatim, so `nq.fleetcli ontonexus -- git push --force` keeps its
`--force` and is still classified as force-push.

### Environment injection

`interpreter` puts that venv's `bin` at the head of `PATH`, and every `pythonpath`
entry is added to `PYTHONPATH`. That is what lets repo A import repo B's `src`
during cross-repo work without hand-setting environment variables. Entries are
deduplicated, so a path already exported by the parent shell is not injected twice.
Pass `--no-env` to disable injection for a comparison run.

### The three guardrails

| Layer | Trigger | Result |
| --- | --- | --- |
| Read-only write | `mode` is read-only and the command writes (`rm`, `git add`, `npm install`, redirection, an editor) | blocked, exit 2 |
| Irreversible | force-push, `rm -rf`, `git reset --hard`, `DROP`/`TRUNCATE`, `DELETE FROM` without `WHERE`, schema migrate, `npm publish`, `docker push`, deploy, key rotation, `curl -X POST` | needs a human; in CI or without a tty requires `--yes`, else exit 3 |
| Push leak | `company-*` pushed to a personal public remote, `classification: external`, or a note saying `never CodeHub` | warning only, not blocked |

Exit codes: `0` success, `2` usage/config error or read-only block, `3` irreversible
refused, anything else is the command's own exit code.

### Honest limits

- It inspects the command line, not the filesystem. `bash -c 'python x.py'` where
  the script writes files is invisible to it. Real isolation for a read-only repo
  needs filesystem permissions (read-only mount or `chmod -R a-w`).
- It protects only the path that goes through it. Running raw `git`/`rm` yourself
  gets no protection. That is why the Fleet role prompts mandate the CLI for any
  cross-repo work.

---

## Part 5 — Wire the two together

Both capabilities share one philosophy: irreversible actions stay human-only. The
Fleet layer encodes it as the `HUMAN_ONLY` action list in `fleet/registry.js`
(`merge_main`, `publish_external`, `deploy_prod`, `delete_data`, `migrate_data`,
`rotate_secret`, `raise_budget`, `edit_guardlist`, `release`); the CLI encodes it
as its irreversible-command rules.

Every Fleet role prompt carries a mandatory cross-repo section: report the repo
`id`, never write to a read-only projection, ask a human before an irreversible
action, and run `--dry-run` when unsure. Verify it loaded:

```bash
opencode run /fleet-status
```

`/fleet-status` prints the role table with any validation errors. `/fleet-budget`
prints the remaining envelope and per-role spend; `/fleet-report` gives the daily
human queue.

---

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `nq.fleetcli: 未找到 workspace.yaml` | No config found. Set `NF_CONFIG`, pass `--config`, or run `--init`. |
| `未知仓库 id` | The id is not in the table. Run `nq.fleetcli list` to see what exists. |
| `仓库目录不存在` | `local` points at a missing path. Check `nq.fleetcli which <id>`. |
| `只读仓 ... 拒绝写操作` | Correct behaviour for a read-only projection. Change the repo upstream, or pass `--force --yes` deliberately. |
| `非交互环境且未加 --yes` | An irreversible action in CI. Add `--yes` after a human approval. |
| `nqc: command not found` | `~/.zshrc` was not reloaded. `exec zsh` or open a new shell. |
| Plugin commands missing | `opencode.json` lacks the `file://` entry, or opencode was not restarted. |

## Source map

| Path | What it holds |
| --- | --- |
| `src/plugin.js` | the only module the opencode loader sees |
| `fleet/fleet.yaml` | role registry: personas, permissions, budgets, playbook bindings |
| `fleet/registry.js` | YAML load + `validateFleet` + permission checks |
| `fleet/agents.js` | role prompt builder |
| `tools/nq.fleetcli/nq.fleetcli.py` | the CLI dispatcher and its guardrails |
| `tools/nq.fleetcli/nq.fleetcli.zsh` | shell entry and completions |
| `tools/nq.fleetcli/workspace.example.yaml` | annotated routing-table template |
| `scripts/install-cli.mjs` | CLI installer, including `--init` |
