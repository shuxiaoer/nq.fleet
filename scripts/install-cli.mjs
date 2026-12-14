#!/usr/bin/env node
// One-command installer for the nq.fleet CLI (nq.fleetcli). Run it from a clone of
// this repo; it does not need an npm publish and does not touch the plugin:
//
//   git clone https://github.com/shuxiaoer/nq.fleet
//   cd nq.fleet && node scripts/install-cli.mjs
//
// It copies the dispatcher to ~/.local/bin/nq.fleetcli, drops an `nf` symlink alias
// next to it, installs the zsh completion/entry as ~/.local/bin/nq.fleetcli.zsh, and
// removes any stale `wq`/`wq.zsh` from a previous install. Idempotent. It never
// edits ~/.zshrc; it prints the two lines to add instead.
//
// Add --init to also create a workspace.yaml for a multi-repo workspace:
//
//   node scripts/install-cli.mjs --init [--root /path/to/codebase] [--force]
//
// --init asks for the root directory, scans it for git repos, writes
// ~/workspace.yaml with one entry per repo, and points NF_CONFIG at it. Repos are
// written as mode=source (editable); flip a repo to reference-readonly in the yaml
// if it is a third-party read-only projection.
import { existsSync, readFileSync, writeFileSync, copyFileSync, chmodSync, symlinkSync, unlinkSync, rmSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { stdin, stderr } from "node:process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BIN = process.env.NF_BIN_DIR || join(homedir(), ".local", "bin");

const srcPy = join(ROOT, "tools", "nq.fleetcli", "nq.fleetcli.py");
const srcZsh = join(ROOT, "tools", "nq.fleetcli", "nq.fleetcli.zsh");
const srcExample = join(ROOT, "tools", "nq.fleetcli", "workspace.example.yaml");

const args = process.argv.slice(2);
const INIT = args.includes("--init");
const FORCE = args.includes("--force");
function flagValue(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}
const INIT_ROOT = flagValue("--root");
const CONFIG_TARGET = process.env.NF_CONFIG || join(homedir(), "workspace.yaml");

function fail(message) {
  console.error(`\u2717 ${message}`);
  process.exit(1);
}

for (const f of [srcPy, srcZsh]) {
  if (!existsSync(f)) fail(`missing source file ${f} — run from a clone of nq.fleet.`);
}

mkdirSync(BIN, { recursive: true });

const pyPath = join(BIN, "nq.fleetcli");
const nfPath = join(BIN, "nf");
const zshPath = join(BIN, "nq.fleetcli.zsh");

// 1. Dispatcher + the `nf` alias symlink.
copyFileSync(srcPy, pyPath);
chmodSync(pyPath, 0o755);
try { unlinkSync(nfPath); } catch {}
symlinkSync(pyPath, nfPath);

// 2. zsh entry/completion.
copyFileSync(srcZsh, zshPath);

// 3. Remove stale names from previous installs (best effort): wq, nqfleet, nq.fleet.
const staleNames = ["wq", "wq.zsh", "nqfleet", "nqfleet.zsh", "nq.fleet", "nq.fleet.zsh"];
for (const name of staleNames) {
  try { rmSync(join(BIN, name), { force: true }); } catch {}
}

// 4. PATH hint.
const pathEnv = process.env.PATH || "";
const onPath = pathEnv.includes(BIN);

console.log(`\u2713 nq.fleet CLI installed to ${BIN}`);
console.log(`  dispatcher: ${pyPath}`);
console.log(`  alias:      ${nfPath} -> nq.fleetcli`);
console.log(`  zsh entry:  ${zshPath}`);
if (!onPath) {
  console.log(`  note: ${BIN} is not on your PATH; add it to ~/.zshrc.`);
}

// 5. Optional workspace bootstrap.
if (INIT) {
  await initWorkspace();
} else {
  console.log(`\nnext (add these two lines to ~/.zshrc):`);
  console.log(`  source ${zshPath}`);
  console.log(`  export NF_CONFIG=${CONFIG_TARGET}   # 可选：不设则从 cwd 向上自动发现`);
  console.log(`\nthen:  nq.fleetcli list   |   nqc <id>   |   nf <id> -- <cmd>`);
  console.log(`\ntip: run \`node scripts/install-cli.mjs --init\` to create a workspace.yaml.`);
}

async function initWorkspace() {
  const rl = createInterface({ input: stdin, output: stderr, terminal: false });
  const ask = async (q, fallback) => {
    const a = (await rl.question(q)).trim();
    return a || fallback;
  };

  let root = INIT_ROOT;
  if (!root) {
    root = await ask(`workspace root [${process.cwd()}]: `, process.cwd());
  }
  root = resolve(expandHome(root));
  if (!existsSync(root)) {
    rl.close();
    fail(`root does not exist: ${root}`);
  }

  const repos = discoverRepos(root);
  if (repos.length === 0) {
    rl.close();
    fail(`no git repos found under ${root} — pass --root <dir> that holds your clones.`);
  }

  console.error(`\nfound ${repos.length} repo(s):`);
  for (const r of repos) console.error(`  ${r.id.padEnd(20)} ${r.local}`);

  const venv = findInterpreter(root, repos);
  const pythonpath = findPythonpath(root, repos);

  const body = renderYaml({ root, repos, interpreter: venv, pythonpath });
  if (existsSync(CONFIG_TARGET) && !FORCE) {
    rl.close();
    fail(`${CONFIG_TARGET} already exists; re-run with --force to overwrite.`);
  }
  mkdirSync(dirname(CONFIG_TARGET), { recursive: true });
  writeFileSync(CONFIG_TARGET, body, "utf8");
  rl.close();

  console.log(`\u2713 workspace.yaml written: ${CONFIG_TARGET}`);
  console.log(`  root: ${root}`);
  console.log(`  repos: ${repos.length} (all mode=source; edit the yaml to mark read-only projections)`);
  if (venv) console.log(`  interpreter: ${venv}`);
  console.log(`\nnext (add to ~/.zshrc):`);
  console.log(`  source ${zshPath}`);
  console.log(`  export NF_CONFIG=${CONFIG_TARGET}`);
  console.log(`\nthen:  nq.fleetcli list   |   nqc <id>   |   nf <id> -- <cmd>`);
}

function expandHome(p) {
  return p.startsWith("~") ? join(homedir(), p.slice(1)) : p;
}

// A repo is any directory holding .git (a directory or a worktree file). Nested
// clones are included with a relative path, which is how submodules are named.
function discoverRepos(root) {
  const found = [];
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() && !e.isSymbolicLink()) continue;
      if (e.name === "node_modules" || e.name === ".git" || e.name === ".venv") continue;
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      const childAbs = join(dir, e.name);
      if (existsSync(join(childAbs, ".git"))) {
        found.push({ id: e.name, local: childRel });
      }
      walk(childAbs, childRel);
    }
  };
  walk(root, "");
  return found.sort((a, b) => a.local.localeCompare(b.local));
}

// Prefer the interpreter of a repo named ontonexus, then any .venv, so the
// shared runtime injection has a real venv to point at.
function findInterpreter(root, repos) {
  const order = [
    repos.find((r) => r.id === "ontonexus"),
    repos.find((r) => r.id === "nq.fleet"),
    repos.find((r) => existsSync(join(root, r.local, ".venv", "bin", "python"))),
  ].filter(Boolean);
  for (const r of order) {
    const rel = `${r.local}/.venv/bin/python`;
    if (existsSync(join(root, rel))) return rel;
  }
  return "";
}

// Repos that carry a src/ package are importable by the others.
function findPythonpath(root, repos) {
  return repos
    .filter((r) => existsSync(join(root, r.local, "src")))
    .map((r) => `${r.local}/src`);
}

function renderYaml({ root, repos, interpreter, pythonpath }) {
  const lines = [
    "# nq.fleetcli workspace routing table — generated by install-cli.mjs --init",
    "# Edit freely: mode=reference-readonly for third-party read-only projections.",
    'version: "1"',
    `root: ${root}`,
  ];
  if (interpreter) lines.push(`interpreter: ${interpreter}`);
  if (pythonpath.length) lines.push(`pythonpath: [${pythonpath.join(", ")}]`);
  lines.push("", "repos:");
  for (const r of repos) {
    lines.push(
      `  - id: ${r.id}`,
      `    local: ${r.local}`,
      `    role: ${r.id === "ontonexus" ? "kernel" : "repo"}`,
      `    classification: company-internal`,
      `    mode: source`,
    );
  }
  return lines.join("\n") + "\n";
}

