#!/usr/bin/env node
// Fleet merge factory — wave 2 control plane.
//
// fleet/merge-policy.js (wave 1) has the pure decision functions
// (classifyPr/decideMerge/rollbackPlan/capacity). This CLI exposes them so the
// review -> merge -> rollback loop can run from any session without a plugin
// reload. The apply step is safe by default: it never runs `gh` unless every
// gate passes AND --yes is given, and the runner is injectable so tests never
// touch a real `gh`.
//
// Usage:
//   node fleet/mergectl.mjs classify --pr '<json|@file>'
//   node fleet/mergectl.mjs decide   --pr '<json|@file>' --evidence '<json|@file>' [--config <path>] [--record <runDir>]
//   node fleet/mergectl.mjs capacity [--auto-open N] [--cycle-hours H] [--wip-target W]
//   node fleet/mergectl.mjs rollback --pr '<json|@file>' [--sha <sha>] [--record <runDir>]
//   node fleet/mergectl.mjs apply    --pr '<json|@file>' --evidence '<json|@file>' --repo <id> [--config <path>] [--record <runDir>] [--yes]
//   node fleet/mergectl.mjs batch    --batch '<json|@file>' --repo <defaultRepo> [--config <path>] [--record <runDir>] [--yes]
//   node fleet/mergectl.mjs status   [--auto-open N]
//
// `--pr`/`--evidence` accept a literal JSON string or `@<file>`. `--record`
// writes a sha256-hashed receipt into an existing run ledger (fleet/ledger.js
// recordEvidence + appendAction). Config defaults come from
// fleet/merge-policy.json next to this file when present.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { classifyPr, decideMerge, rollbackPlan, capacity } from "./merge-policy.js";
import { recordEvidence, appendAction } from "./ledger.js";
import { parseYaml } from "./registry.js";

const REPO_SECTIONS = ["repos", "reference_repos", "product_repos", "local_access_points"];

// The canonical config shape. Matches fleet/merge-policy.json, so an absent or
// partial config degrades to these exact values.
function defaultConfig() {
  return {
    version: 1,
    auto_merge: {
      enabled: false,
      repos: ["ontonexus", "ontoloom", "public-safety-suite", "nq.fleet"],
      classes: ["doc", "test", "dep"],
    },
    capacity: { cycle_hours: 12, wip_target: 48 },
    rollback: { command: "git revert --no-edit {sha}" },
  };
}

function mergeConfig(base, extra) {
  return {
    version: extra?.version ?? base.version,
    auto_merge: {
      enabled: extra?.auto_merge?.enabled ?? base.auto_merge.enabled,
      repos: Array.isArray(extra?.auto_merge?.repos) ? extra.auto_merge.repos.map(String) : base.auto_merge.repos,
      classes: Array.isArray(extra?.auto_merge?.classes) ? extra.auto_merge.classes.map(String) : base.auto_merge.classes,
    },
    capacity: {
      cycle_hours: extra?.capacity?.cycle_hours ?? base.capacity.cycle_hours,
      wip_target: extra?.capacity?.wip_target ?? base.capacity.wip_target,
    },
    rollback: {
      command: extra?.rollback?.command ?? base.rollback.command,
    },
  };
}

// A non-zero gh exit is the one case that must fail the process (CI/operators
// depend on it); every other error is a recoverable usage error returned as a
// string. The ApplyFailure marker lets ctl rethrow only this class.
class ApplyFailure extends Error {}

// A batch that ran at least one failing `gh` command signals a non-zero exit
// through this marker. It carries the full summary (not an error message) so
// main() can print the honest audit to stdout and still fail the process.
class BatchFailure extends Error {
  constructor(output, exitCode = 1) {
    super(output);
    this.output = output;
    this.exitCode = exitCode;
  }
}

// --- flag parsing (mirror fleet/longtaskctl.mjs) --------------------------

function parse(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i += 1;
    }
  }
  return flags;
}

function need(flags, name) {
  if (flags[name] === undefined || flags[name] === true) throw new Error(`--${name} is required`);
  return String(flags[name]);
}

// Accept a literal JSON string or `@<file>`; return the parsed value or throw a
// recoverable usage error (caught by ctl, never thrown to the caller).
function parseJsonInput(flags, key, readFile) {
  const value = flags[key];
  if (value === undefined || value === true) throw new Error(`--${key} is required`);
  const text = String(value);
  const raw = text.startsWith("@") ? readFile(text.slice(1), "utf8") : text;
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`--${key} is not valid JSON: ${error.message}`);
  }
}

// The --batch payload is either a bare array of {pr,evidence} objects or an
// object with a `runs` array of the same. Anything else is a usage error.
function parseBatchPayload(flags, readFile) {
  const value = parseJsonInput(flags, "batch", readFile);
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray(value.runs)) return value.runs;
  throw new Error("--batch must be a JSON array or { runs: [...] }");
}

// --- config ----------------------------------------------------------------

const PACKAGE_DIR = dirname(fileURLToPath(import.meta.url));

function loadConfig(workspace, configPath, readFile, exists) {
  const candidates = configPath
    ? [String(configPath)]
    : [
        join(workspace, "fleet", "merge-policy.json"),
        join(PACKAGE_DIR, "merge-policy.json"),
      ];
  const path = candidates.find((candidate) => exists(candidate)) ?? candidates[0];
  if (!exists(path)) {
    return { config: defaultConfig(), path: null };
  }
  let parsed;
  try {
    parsed = JSON.parse(readFile(path, "utf8"));
  } catch (error) {
    throw new Error(`invalid config JSON at ${path}: ${error.message}`);
  }
  return { config: mergeConfig(defaultConfig(), parsed), path };
}

function decisionCfg(config) {
  return {
    autoMergeClasses: Array.isArray(config?.auto_merge?.classes) ? config.auto_merge.classes : [],
    requireJudgeIndependence: true,
    maxLines: 400,
  };
}

// --- repo path resolution ---------------------------------------------------

function findWorkspaceYaml(startDir, exists) {
  let dir = startDir;
  for (let level = 0; level < 4; level++) {
    const candidate = join(dir, "workspace.yaml");
    if (exists(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function resolveRepoPath(repo, workspace, readFile, exists) {
  const yamlPath = findWorkspaceYaml(workspace, exists);
  if (yamlPath) {
    try {
      const data = parseYaml(readFile(yamlPath, "utf8"));
      const root = typeof data?.root === "string" && isAbsolute(data.root) ? data.root : dirname(yamlPath);
      for (const section of REPO_SECTIONS) {
        const list = data?.[section];
        if (!Array.isArray(list)) continue;
        for (const entry of list) {
          if (entry && typeof entry === "object" && entry.id === repo && typeof entry.local === "string" && entry.local) {
            return resolve(root, entry.local);
          }
        }
      }
    } catch {
      // fall through to the workspace-relative fallback
    }
  }
  return join(workspace, repo);
}

// --- ledger recording --------------------------------------------------------

// --record takes a run directory (not an id). Validate it up front so a missing
// dir is an actionable error and never a crash or a half-run gh merge.
function recordDir(flags, exists) {
  if (flags.record === undefined || flags.record === true) return null;
  const dir = String(flags.record);
  if (!exists(dir)) {
    throw new Error(
      `record run dir not found: ${dir} (create a run ledger first, e.g. node fleet/longtaskctl.mjs create --id <id> --goal "...")`,
    );
  }
  return dir;
}

function recordReceipt(runDir, kind, payload, summary) {
  const name = `mergectl-${kind}-${Date.now()}.json`;
  const content = JSON.stringify({ kind, ...payload, ts: new Date().toISOString() }, null, 2);
  const hash = recordEvidence(runDir, name, content, { kind: "receipt", summary });
  appendAction(runDir, { action: `mergectl-${kind}`, ...payload, hash });
  return hash;
}

// --- rendering ---------------------------------------------------------------

function renderReasons(reasons) {
  if (!reasons || !reasons.length) return "  - (none)";
  return reasons.map((r) => `  - ${r}`).join("\n");
}

function renderDecision(out) {
  return [
    `decision: ${out.decision}`,
    `cls: ${out.cls}`,
    `klass: ${out.klass}`,
    "reasons:",
    renderReasons(out.reasons),
    `rollback: ${out.rollback ? out.rollback.command : "none"}`,
  ].join("\n");
}

// --- runner ------------------------------------------------------------------

function defaultRun(file, args, opts = {}) {
  try {
    const stdout = execFileSync(file, args, { encoding: "utf8", ...opts });
    return { code: 0, stdout, stderr: "" };
  } catch (error) {
    return {
      code: typeof error.status === "number" ? error.status : typeof error.code === "number" ? error.code : 1,
      stdout: error.stdout ? String(error.stdout) : "",
      stderr: error.stderr ? String(error.stderr) : String(error.message ?? error),
    };
  }
}

// The shared gate + apply sequence for one entry. `apply` and `batch` both run
// through this so the gate order (decision -> enabled -> repo allowlist -> run)
// can never drift between the two. A runner failure is returned in the result
// (token "failed"), never thrown here — apply rethrows it as ApplyFailure,
// batch records it and continues to the next entry.
function applyOne({ pr, evidence, repo, config, workspace, runDir, yes, runCmd, readFile, exists }) {
  const number = pr.number;
  const decision = decideMerge(pr, evidence, decisionCfg(config));
  const out = {
    repo,
    number,
    decision: decision.decision,
    cls: decision.cls,
    klass: decision.klass,
    reasons: decision.reasons,
    token: "denied",
    result: "denied",
    refusal: "",
    command: "",
    exitCode: 0,
    stdout: "",
    stderr: "",
    receiptHash: null,
  };

  if (decision.decision !== "ALLOW_AUTO") {
    out.refusal = `apply denied: ${decision.decision}`;
    if (runDir) {
      out.receiptHash = recordReceipt(runDir, "apply", {
        decision: decision.decision, cls: decision.cls, klass: decision.klass,
        repo, number, command: "", result: "denied",
      }, `apply ${repo}#${number}: denied (${decision.decision})`);
    }
    return out;
  }

  if (config.auto_merge.enabled !== true) {
    out.result = "denied-disabled";
    out.refusal = "apply denied: auto_merge.enabled is false (set it to true to allow auto-merge)";
    if (runDir) {
      out.receiptHash = recordReceipt(runDir, "apply", {
        decision: decision.decision, cls: decision.cls, klass: decision.klass,
        repo, number, command: "", result: "denied-disabled",
      }, `apply ${repo}#${number}: denied (auto_merge.enabled false)`);
    }
    return out;
  }

  const repos = Array.isArray(config.auto_merge.repos) ? config.auto_merge.repos.map(String) : [];
  if (!repos.includes(repo)) {
    out.result = "denied-repo";
    out.refusal = `apply denied: repo "${repo}" is not in auto_merge.repos`;
    if (runDir) {
      out.receiptHash = recordReceipt(runDir, "apply", {
        decision: decision.decision, cls: decision.cls, klass: decision.klass,
        repo, number, command: "", result: "denied-repo",
      }, `apply ${repo}#${number}: denied (repo not allowlisted)`);
    }
    return out;
  }

  const repoPath = resolveRepoPath(repo, workspace, readFile, exists);
  const args = ["pr", "merge", String(number), "--auto", "--squash"];
  const command = `gh ${args.join(" ")}`;
  out.command = command;

  if (!yes) {
    out.token = "decision";
    out.result = "dry-run";
    return out;
  }

  const result = runCmd("gh", args, { cwd: repoPath });
  const exitCode = Number(result?.code ?? 0);
  const stdout = String(result?.stdout ?? "").trim();
  const stderr = String(result?.stderr ?? "");
  const outcome = exitCode === 0 ? "merged" : "failed";
  out.exitCode = exitCode;
  out.stdout = stdout;
  out.stderr = stderr;
  out.token = outcome;
  out.result = outcome;

  if (runDir) {
    out.receiptHash = recordReceipt(runDir, "apply", {
      decision: decision.decision, cls: decision.cls, klass: decision.klass,
      repo, number, command, result: outcome, code: exitCode, stdout, stderr,
    }, `apply ${repo}#${number}: ${outcome}`);
  }
  return out;
}

function renderBatch(entries, yes) {
  const total = entries.length;
  const merged = entries.filter((entry) => entry.token === "merged").length;
  const denied = entries.filter((entry) => entry.token === "denied").length;
  const failed = entries.filter((entry) => entry.token === "failed").length;
  const lines = [`batch: ${total} total / ${merged} merged / ${denied} denied / ${failed} failed`];
  for (const entry of entries) {
    lines.push(`${entry.repo}/${entry.number}: ${entry.token}`);
    if (!yes) {
      lines.push(`  decision: ${entry.decision}`);
      lines.push(entry.token === "decision" ? `  command: ${entry.command}` : `  refusal: ${entry.refusal}`);
    } else if (entry.token === "denied") {
      lines.push(`  refusal: ${entry.refusal}`);
    } else if (entry.token === "failed") {
      lines.push(`  command: ${entry.command}`);
      lines.push(`  exit: ${entry.exitCode}${entry.stderr ? `: ${entry.stderr.trim()}` : ""}`);
    }
  }
  return lines.join("\n");
}

// --- dispatch -----------------------------------------------------------------

function dispatch(argv, { workspace, runCmd, readFile, exists }) {
  const command = String(argv[0] ?? "").trim();
  const flags = parse(argv.slice(1));

  if (command === "classify") {
    const pr = parseJsonInput(flags, "pr", readFile);
    const result = classifyPr(pr);
    return [`cls: ${result.cls}`, `klass: ${result.klass}`, `reasons: ${result.reasons.join("; ")}`, JSON.stringify(result)].join("\n");
  }

  if (command === "decide") {
    const pr = parseJsonInput(flags, "pr", readFile);
    const evidence = parseJsonInput(flags, "evidence", readFile);
    const { config } = loadConfig(workspace, flags.config ?? null, readFile, exists);
    const runDir = recordDir(flags, exists);
    const out = decideMerge(pr, evidence, decisionCfg(config));
    const lines = [renderDecision(out)];
    if (runDir) {
      const hash = recordReceipt(runDir, "decide", {
        decision: out.decision,
        cls: out.cls,
        klass: out.klass,
        reasons: out.reasons,
        rollback: out.rollback?.command ?? null,
      }, `decide #${pr?.number ?? "?"}: ${out.decision}`);
      lines.push(`recorded: ${hash}`);
    }
    return lines.join("\n");
  }

  if (command === "capacity") {
    const result = capacity({
      autoOpen: flags["auto-open"] !== undefined ? Number(flags["auto-open"]) : 0,
      cycleHours: flags["cycle-hours"] !== undefined ? Number(flags["cycle-hours"]) : undefined,
      wipTarget: flags["wip-target"] !== undefined ? Number(flags["wip-target"]) : undefined,
    });
    return [
      `maxAutoPrs: ${result.maxAutoPrs}`,
      `autoOpen: ${result.autoOpen}`,
      `cycleHours: ${result.cycleHours}`,
      `wipTarget: ${result.wipTarget}`,
    ].join("\n");
  }

  if (command === "rollback") {
    const pr = parseJsonInput(flags, "pr", readFile);
    const runDir = recordDir(flags, exists);
    const sha = flags.sha !== undefined && flags.sha !== true ? String(flags.sha) : undefined;
    const plan = rollbackPlan(pr, sha);
    const lines = [`ok: ${plan.ok}`, `command: ${plan.command}`, `notes: ${plan.notes}`];
    if (runDir) {
      const hash = recordReceipt(runDir, "rollback", { ok: plan.ok, command: plan.command, sha: sha ?? "" }, `rollback: ${plan.command || plan.notes}`);
      lines.push(`recorded: ${hash}`);
    }
    return lines.join("\n");
  }

  if (command === "apply") {
    const pr = parseJsonInput(flags, "pr", readFile);
    const evidence = parseJsonInput(flags, "evidence", readFile);
    const repo = need(flags, "repo");
    const { config } = loadConfig(workspace, flags.config ?? null, readFile, exists);
    const runDir = recordDir(flags, exists);

    const number = pr?.number;
    if (number === undefined || number === null) throw new Error("pr.number is required for apply");

    const entry = applyOne({
      pr, evidence, repo, config, workspace, runDir,
      yes: flags.yes === true, runCmd, readFile, exists,
    });

    const lines = [];
    if (entry.result === "denied") {
      lines.push(`apply denied: ${entry.decision}`, "reasons:", renderReasons(entry.reasons));
    } else if (entry.result === "denied-disabled" || entry.result === "denied-repo") {
      lines.push(entry.refusal);
    } else if (entry.result === "dry-run") {
      lines.push(`DRY-RUN: ${entry.command}`);
    } else {
      if (entry.result === "failed") {
        throw new ApplyFailure(`apply FAILED: ${entry.command} (exit ${entry.exitCode})${entry.stderr ? `: ${entry.stderr.trim()}` : ""}`);
      }
      lines.push(`apply: ${entry.command}`, `exit: ${entry.exitCode}`, `stdout: ${entry.stdout || "(empty)"}`);
    }

    const denied = entry.result === "denied" || entry.result === "denied-disabled" || entry.result === "denied-repo";
    if (runDir && denied && entry.receiptHash) {
      lines.push(`recorded: ${entry.receiptHash}`);
    }
    return lines.join("\n");
  }

  if (command === "batch") {
    const payload = parseBatchPayload(flags, readFile);
    const defaultRepo = need(flags, "repo");
    const { config } = loadConfig(workspace, flags.config ?? null, readFile, exists);
    const runDir = recordDir(flags, exists);
    const yes = flags.yes === true;

    const entries = payload.map((entry, index) => {
      const pr = entry?.pr;
      if (!pr || typeof pr !== "object") {
        throw new Error(`--batch entry ${index}: pr is required (an object with a number)`);
      }
      if (pr.number === undefined || pr.number === null) {
        throw new Error(`--batch entry ${index}: pr.number is required`);
      }
      const evidence = entry?.evidence && typeof entry.evidence === "object" ? entry.evidence : {};
      const repo = typeof pr.repo === "string" && pr.repo ? pr.repo : defaultRepo;
      return applyOne({
        pr, evidence, repo, config, workspace, runDir,
        yes, runCmd, readFile, exists,
      });
    });

    const summary = renderBatch(entries, yes);
    if (entries.some((entry) => entry.token === "failed")) {
      throw new BatchFailure(summary);
    }
    return summary;
  }

  if (command === "status") {
    const { config, path } = loadConfig(workspace, flags.config ?? null, readFile, exists);
    const autoOpen = flags["auto-open"] !== undefined ? Number(flags["auto-open"]) : 0;
    const measured = capacity({
      autoOpen,
      cycleHours: config.capacity.cycle_hours,
      wipTarget: config.capacity.wip_target,
    });
    return [
      `config: ${path ?? "defaults (no fleet/merge-policy.json)"}`,
      `auto_merge.enabled: ${config.auto_merge.enabled}`,
      `auto_merge.repos: ${config.auto_merge.repos.join(", ")}`,
      `auto_merge.classes: ${config.auto_merge.classes.join(", ")}`,
      `capacity.cycle_hours: ${config.capacity.cycle_hours}`,
      `capacity.wip_target: ${config.capacity.wip_target}`,
      `maxAutoPrs (measured): ${measured.maxAutoPrs}`,
      `rollback.command: ${config.rollback.command}`,
    ].join("\n");
  }

  return `unknown command: ${command} (classify|decide|capacity|rollback|apply|batch|status)`;
}

export function ctl(argv, { workspace = process.cwd(), runCmd = defaultRun, readFile = readFileSync } = {}) {
  try {
    return dispatch(argv, { workspace, runCmd, readFile, exists: existsSync });
  } catch (error) {
    if (error instanceof ApplyFailure) throw error;
    if (error instanceof BatchFailure) throw error;
    return `mergectl error: ${error.message}`;
  }
}

function main() {
  const argv = process.argv.slice(2);
  const workspace = process.env.BYOT_WORKSPACE ?? process.cwd();
  try {
    console.log(ctl(argv, { workspace }));
  } catch (error) {
    if (error instanceof BatchFailure) {
      console.log(error.output);
      process.exitCode = error.exitCode;
    } else {
      console.error(`mergectl error: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main();
}
