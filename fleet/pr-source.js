// Fleet PR collection — resolve open PRs for the demand-side gate.
//
// When the process cwd is a git repository, query it directly (today's
// behavior). When it is not — the opencode workspace root, which is a plain
// directory — resolve the registered repos from workspace.yaml and query each
// one with the right cwd, tagging every PR with its repo id. No I/O happens at
// import time; the resolver and executor are injectable for tests.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { parseYaml } from "./registry.js";
import { fleetRoot } from "./paths.js";

const PR_ARGS = [
  "pr",
  "list",
  "--state",
  "open",
  "--limit",
  "100",
  "--json",
  "number,title,headRefName,createdAt",
];

const execFileAsync = promisify(execFile);

function defaultExec(file, args, opts = {}) {
  return execFileAsync(file, args, { encoding: "utf8", ...opts }).then(({ stdout }) => stdout);
}

function firstLine(error) {
  return String(error?.message ?? error ?? "").split("\n")[0].trim();
}

function resolveWorkspaceYaml({ env, exists, startDir }) {
  const ws = env?.NQ_FLEET_WORKSPACE;
  if (ws) {
    const text = String(ws);
    const path = /\.ya?ml$/.test(text) ? text : join(text, "workspace.yaml");
    return { path: exists(path) ? path : null, searched: [path] };
  }
  const searched = [];
  let dir = dirname(startDir);
  for (let level = 0; level < 4; level++) {
    const candidate = join(dir, "workspace.yaml");
    searched.push(candidate);
    if (exists(candidate)) return { path: candidate, searched };
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return { path: null, searched };
}

export async function collectOpenPrs({
  cwd,
  env = process.env,
  exec = defaultExec,
  exists = existsSync,
  startDir = fleetRoot(),
} = {}) {
  // (a) single-repo probe — today's behavior when cwd is a git repo.
  try {
    const toplevel = (await exec("git", ["rev-parse", "--show-toplevel"], { cwd })).trim();
    const out = await exec("gh", PR_ARGS, { cwd, encoding: "utf8", timeout: 30000 });
    const repo = basename(toplevel);
    const prs = JSON.parse(out).map((pr) => ({ ...pr, repo }));
    return { ok: true, prs, notes: [], reason: "", sources: [repo] };
  } catch (error) {
    // not a git repo, or gh failed here → resolve from the workspace registry.
  }

  // (b) registry resolution.
  const { path: yamlPath, searched } = resolveWorkspaceYaml({ env, exists, startDir });
  if (!yamlPath) {
    return {
      ok: false,
      prs: [],
      notes: [],
      sources: [],
      reason: `cwd not a git repository and no workspace.yaml found (searched ${searched.join(", ")})`,
    };
  }

  // (c) repo list from the registry.
  const data = parseYaml(readFileSync(yamlPath, "utf8"));
  const base = typeof data?.root === "string" && isAbsolute(data.root) ? data.root : dirname(yamlPath);
  const sections = ["repos", "reference_repos", "product_repos", "local_access_points"];
  const skipped = [];
  const entries = [];
  for (const section of sections) {
    const list = data?.[section];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const id = entry.id;
      const local = entry.local;
      if (typeof id !== "string" || !id || typeof local !== "string" || !local) continue;
      const dir = resolve(base, local);
      if (!exists(dir)) {
        skipped.push(`${id} (missing)`);
        continue;
      }
      if (!exists(join(dir, ".git"))) {
        skipped.push(`${id} (not a git repo)`);
        continue;
      }
      entries.push({ id, dir });
    }
  }

  // dedupe by realpath (symlinked or nested copies of the same repo).
  const seen = new Set();
  const repos = [];
  for (const entry of entries) {
    let real;
    try {
      real = realpathSync(entry.dir);
    } catch (error) {
      real = entry.dir;
    }
    if (seen.has(real)) continue;
    seen.add(real);
    repos.push(entry);
  }

  const notes = [];
  if (skipped.length) notes.push(`skipped: ${skipped.join(", ")}`);

  if (!repos.length) {
    return {
      ok: false,
      prs: [],
      notes,
      sources: [],
      reason: `no registered local repo exists on disk (${yamlPath})`,
    };
  }

  // (d) fan-out over the registered repos.
  const results = await Promise.allSettled(
    repos.map((repo) => exec("gh", PR_ARGS, { cwd: repo.dir, encoding: "utf8", timeout: 30000 })),
  );
  const prs = [];
  let successes = 0;
  for (let index = 0; index < results.length; index++) {
    const result = results[index];
    const repo = repos[index];
    if (result.status === "fulfilled") {
      successes++;
      for (const pr of JSON.parse(result.value)) prs.push({ ...pr, repo: repo.id });
    } else {
      notes.push(`${repo.id}: ${firstLine(result.reason)}`);
    }
  }

  const ok = successes > 0;
  return {
    ok,
    prs,
    notes,
    sources: repos.map((repo) => repo.id),
    reason: ok ? "" : `gh failed in all ${repos.length} repos: ${notes.slice(0, 3).join("; ")}`,
  };
}
