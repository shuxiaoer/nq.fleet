// Fleet dependency pre-check — a wave's `deps` field lists the npm module
// names the wave needs before it can run. probeDeps resolves each name through
// an injected resolver (default: a find_spec-style import probe anchored at the
// project root), installDeps installs the missing ones through an injected
// runner (default: npm install), and precheckWave composes the two — probe,
// install, re-probe — blocking the wave when the install fails or modules are
// still missing afterwards.
//
// Deterministic: the resolver and runner are injectable so the decision is
// testable without touching the real filesystem or npm. Installation is
// explicit (tool-triggered): nothing installs at import time, only when a
// caller invokes installDeps or precheckWave.

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { cwd } from "node:process";

function normalizeNames(names) {
  const out = [];
  const seen = new Set();
  for (const name of Array.isArray(names) ? names : []) {
    const text = String(name ?? "").trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

function importProbe(baseDir) {
  const require = createRequire(join(baseDir ?? cwd(), "package.json"));
  return (name) => {
    try {
      return require.resolve(name);
    } catch {
      return null;
    }
  };
}

function npmInstall(names, { cwd: base } = {}) {
  const result = spawnSync("npm", ["install", "--no-audit", "--no-fund", ...names], {
    cwd: base ?? cwd(),
    encoding: "utf8",
    timeout: 120000,
  });
  if (result.status === 0) return { installed: [...names], failed: [] };
  return { installed: [], failed: [...names] };
}

export function probeDeps(required, { resolver, cwd: base } = {}) {
  const probe = resolver ?? importProbe(base);
  const present = [];
  const missing = [];
  for (const name of normalizeNames(required)) {
    if (probe(name)) present.push(name);
    else missing.push(name);
  }
  return { ok: missing.length === 0, missing, present };
}

export function installDeps(missing, { runner, cwd: base } = {}) {
  const names = normalizeNames(missing);
  if (!names.length) return { ok: true, installed: [], failed: [] };
  const run = runner ?? npmInstall;
  const result = run(names, { cwd: base ?? cwd() });
  const installed = Array.isArray(result?.installed) ? result.installed.map(String) : [];
  const failed = Array.isArray(result?.failed)
    ? result.failed.map(String)
    : names.filter((name) => !installed.includes(name));
  return { ok: failed.length === 0, installed, failed };
}

export function precheckWave(wave, { resolver, runner, cwd: base } = {}) {
  const deps = normalizeNames(wave?.deps);
  if (!deps.length) return { ok: true, missing: [], installed: [], reason: "" };
  const probe = probeDeps(deps, { resolver, cwd: base });
  if (probe.ok) return { ok: true, missing: [], installed: [], reason: "" };
  const install = installDeps(probe.missing, { runner, cwd: base });
  const stillMissing = probeDeps(probe.missing, { resolver, cwd: base }).missing;
  if (!install.ok) {
    return {
      ok: false,
      missing: stillMissing,
      installed: install.installed,
      reason: `install failed: ${install.failed.join(", ")}`,
    };
  }
  if (stillMissing.length) {
    return {
      ok: false,
      missing: stillMissing,
      installed: install.installed,
      reason: `still missing after install: ${stillMissing.join(", ")}`,
    };
  }
  return { ok: true, missing: [], installed: install.installed, reason: "" };
}
