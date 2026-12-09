import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { probeDeps, installDeps, precheckWave } from "../fleet/deps.js";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "fleet-deps-"));
}

// ── probeDeps ─────────────────────────────────────────────────────────────

test("deps: probeDeps finds missing modules via injected resolver", () => {
  const resolver = (name) => name === "zod";
  const result = probeDeps(["zod", "left-pad"], { resolver });
  assert.equal(result.ok, false);
  assert.deepEqual(result.present, ["zod"]);
  assert.deepEqual(result.missing, ["left-pad"]);
});

test("deps: probeDeps ok when every required module resolves", () => {
  const result = probeDeps(["a", "b"], { resolver: () => true });
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.present, ["a", "b"]);
});

test("deps: probeDeps dedupes repeated module names", () => {
  const result = probeDeps(["a", "a", "b"], { resolver: (name) => name === "a" });
  assert.deepEqual(result.present, ["a"]);
  assert.deepEqual(result.missing, ["b"]);
});

test("deps: default import probe resolves from the project root", () => {
  const root = tempDir();
  mkdirSync(join(root, "node_modules", "fake-pkg"), { recursive: true });
  writeFileSync(
    join(root, "node_modules", "fake-pkg", "package.json"),
    JSON.stringify({ name: "fake-pkg", main: "index.js" }),
  );
  writeFileSync(join(root, "node_modules", "fake-pkg", "index.js"), "module.exports = 1");
  const present = probeDeps(["fake-pkg"], { cwd: root });
  assert.equal(present.ok, true);
  assert.deepEqual(present.present, ["fake-pkg"]);
  const missing = probeDeps(["absent-pkg"], { cwd: root });
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.missing, ["absent-pkg"]);
});

// ── installDeps ───────────────────────────────────────────────────────────

test("deps: installDeps installs missing modules via injected runner", () => {
  const calls = [];
  const runner = (names, opts) => {
    calls.push({ names, opts });
    return { installed: names, failed: [] };
  };
  const result = installDeps(["left-pad"], { runner, cwd: "/project" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.installed, ["left-pad"]);
  assert.deepEqual(result.failed, []);
  assert.deepEqual(calls, [{ names: ["left-pad"], opts: { cwd: "/project" } }]);
});

test("deps: installDeps reports failed modules", () => {
  const runner = (names) => ({ installed: [], failed: names });
  const result = installDeps(["a", "b"], { runner });
  assert.equal(result.ok, false);
  assert.deepEqual(result.installed, []);
  assert.deepEqual(result.failed, ["a", "b"]);
});

test("deps: installDeps with nothing missing never calls the runner", () => {
  const runner = () => {
    throw new Error("runner must not run");
  };
  const result = installDeps([], { runner });
  assert.equal(result.ok, true);
  assert.deepEqual(result.installed, []);
  assert.deepEqual(result.failed, []);
});

// ── precheckWave ──────────────────────────────────────────────────────────

test("deps: precheckWave passes when deps already present", () => {
  const resolver = () => true;
  const runner = () => {
    throw new Error("runner must not run when nothing is missing");
  };
  const result = precheckWave({ id: "W1", deps: ["zod"] }, { resolver, runner });
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.installed, []);
  assert.equal(result.reason, "");
});

test("deps: precheckWave installs then re-probes to ok", () => {
  const installed = new Set();
  const resolver = (name) => installed.has(name) || name === "zod";
  const runner = (names) => {
    for (const name of names) installed.add(name);
    return { installed: names, failed: [] };
  };
  const result = precheckWave({ id: "W1", deps: ["zod", "extra"] }, { resolver, runner });
  assert.equal(result.ok, true);
  assert.deepEqual(result.installed, ["extra"]);
  assert.deepEqual(result.missing, []);
  assert.equal(result.reason, "");
});

test("deps: precheckWave blocks on failed install", () => {
  const resolver = () => false;
  const runner = (names) => ({ installed: [], failed: names });
  const result = precheckWave({ id: "W1", deps: ["left-pad"] }, { resolver, runner });
  assert.equal(result.ok, false);
  assert.match(result.reason, /install failed/);
  assert.deepEqual(result.missing, ["left-pad"]);
  assert.deepEqual(result.installed, []);
});

test("deps: precheckWave blocks when modules stay missing after install", () => {
  const resolver = () => false;
  const runner = (names) => ({ installed: names, failed: [] });
  const result = precheckWave({ id: "W1", deps: ["left-pad"] }, { resolver, runner });
  assert.equal(result.ok, false);
  assert.match(result.reason, /still missing/);
  assert.deepEqual(result.missing, ["left-pad"]);
  assert.deepEqual(result.installed, ["left-pad"]);
});

test("deps: precheckWave with no deps is ok without touching the runner", () => {
  const runner = () => {
    throw new Error("runner must not run");
  };
  const result = precheckWave({ id: "W1", deps: [] }, { runner });
  assert.equal(result.ok, true);
  assert.equal(result.reason, "");
});
