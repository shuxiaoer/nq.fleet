import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));
const script = join(repo, "scripts", "install-plugin.mjs");

function tempDir() {
  return mkdtempSync(join(tmpdir(), "install-test-"));
}

test("install-plugin: adds the file:// entry, backs up, preserves keys, idempotent", () => {
  const dir = tempDir();
  writeFileSync(join(dir, "opencode.json"), JSON.stringify({ model: "test" }, null, 2));
  const run = () => spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8" });

  let r = run();
  assert.equal(r.status, 0, r.stderr);
  const cfg = JSON.parse(readFileSync(join(dir, "opencode.json"), "utf8"));
  assert.ok(Array.isArray(cfg.plugin), "plugin array created");
  assert.equal(cfg.plugin.length, 1, "exactly one entry");
  assert.ok(cfg.plugin[0].startsWith("file://"), "entry is a file:// URL");
  assert.ok(cfg.plugin[0].endsWith("/src/plugin.js"), "points at src/plugin.js");
  assert.equal(cfg.model, "test", "existing keys preserved");
  assert.ok(existsSync(join(dir, "opencode.json.bak")), "backup written");

  r = run();
  assert.equal(r.status, 0, r.stderr);
  const cfg2 = JSON.parse(readFileSync(join(dir, "opencode.json"), "utf8"));
  assert.equal(cfg2.plugin.length, 1, "no duplicate on re-run");
});

test("install-plugin: refuses to touch an unparseable config", () => {
  const dir = tempDir();
  writeFileSync(join(dir, "opencode.json"), "{ bad json");
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8" });
  assert.notEqual(r.status, 0, "non-zero exit on bad JSON");
  assert.match(`${r.stdout}${r.stderr}`, /could not parse/);
  assert.equal(readFileSync(join(dir, "opencode.json"), "utf8"), "{ bad json", "bad file left untouched");
});

test("install-plugin: writes to the `plugins` key when the config uses it", () => {
  const dir = tempDir();
  writeFileSync(join(dir, "opencode.json"), JSON.stringify({ plugins: ["other-plugin"] }, null, 2));
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const cfg = JSON.parse(readFileSync(join(dir, "opencode.json"), "utf8"));
  assert.ok(Array.isArray(cfg.plugins), "plugins array preserved");
  assert.equal(cfg.plugins.length, 2, "entry added to plugins");
  assert.ok(cfg.plugins.some((e) => typeof e === "string" && e.startsWith("file://")), "file:// entry present");
  assert.equal(cfg.plugin, undefined, "did not create a stray plugin key");
});
