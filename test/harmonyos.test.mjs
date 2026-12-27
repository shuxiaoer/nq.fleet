import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import plugin from "../src/plugin.js";
import { packageRoot } from "../src/paths.js";
import {
  detectHarmonyProject,
  detectHarmonyContext,
  harmonySkillsPath,
  harmonyRulesPaths,
} from "../fleet/harmonyos.js";

const root = packageRoot();

function tempDir(prefix = "hmos-test-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

function writeProject(dir, { app = true } = {}) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "build-profile.json5"),
    app ? `{ app: { products: [{ name: "default" }] } }` : `{ apiType: "stageMode" }`,
  );
  writeFileSync(join(dir, "oh-package.json5"), `{ name: "x" }`);
  return dir;
}

function hostInput(directory) {
  return {
    client: {
      session: {
        messages: async () => ({ data: [] }),
        status: async () => ({ data: {} }),
        promptAsync: async () => ({ data: {} }),
      },
    },
    directory,
    worktree: directory,
    project: { id: "p" },
  };
}

async function loadPlugin(directory) {
  const stateDir = tempDir("hmos-state-");
  return plugin(hostInput(directory), {
    stateFile: join(stateDir, "state.json"),
    modelsFile: join(stateDir, "models.json"),
  });
}

test("detectHarmonyProject walks up from a nested module directory to the project root", () => {
  const project = writeProject(tempDir());
  const nested = join(project, "entry", "src", "main", "ets");
  mkdirSync(nested, { recursive: true });
  assert.equal(detectHarmonyProject(nested), project);
  assert.equal(detectHarmonyProject(project), project);
});

test("a module-level build-profile (no app block) does not stop the walk", () => {
  const project = writeProject(tempDir());
  const moduleDir = join(project, "entry");
  mkdirSync(moduleDir, { recursive: true });
  writeFileSync(join(moduleDir, "build-profile.json5"), `{ apiType: "stageMode" }`);
  assert.equal(detectHarmonyProject(moduleDir), project);
});

test("a general repo detects nothing", () => {
  const dir = tempDir();
  assert.equal(detectHarmonyProject(dir), null);
  assert.equal(detectHarmonyContext(dir), null);
});

test("a workspace with several HarmonyOS child projects is workspace mode", () => {
  const ws = tempDir();
  writeProject(join(ws, "app-a"));
  writeProject(join(ws, "app-b"));
  const ctx = detectHarmonyContext(ws);
  assert.equal(ctx.kind, "workspace");
  assert.equal(ctx.projectRoot, null);
  assert.deepEqual(ctx.projects.sort(), [join(ws, "app-a"), join(ws, "app-b")].sort());
});

test("a workspace with a single HarmonyOS child project resolves to that project", () => {
  const ws = tempDir();
  const project = writeProject(join(ws, "app-a"));
  const ctx = detectHarmonyContext(ws);
  assert.equal(ctx.kind, "project");
  assert.equal(ctx.projectRoot, project);
});

test("a nested workspace project (workspace/watchface/app) is found one level down", () => {
  const ws = tempDir();
  const nested = writeProject(join(ws, "watchface", "niuma-box"));
  const ctx = detectHarmonyContext(ws);
  assert.equal(ctx.kind, "project");
  assert.equal(ctx.projectRoot, nested);
});

test("config hook injects ArkTS rules, hmos skills path and MCP for a HarmonyOS project", async () => {
  const project = writeProject(tempDir());
  const hooks = await loadPlugin(project);
  const cfg = {};
  await hooks.config(cfg);

  assert.ok(cfg.skills.paths.includes(harmonySkillsPath(root)));
  for (const rulePath of harmonyRulesPaths(root)) assert.ok(cfg.instructions.includes(rulePath));
  assert.equal(cfg.mcp["deveco-mcp"].environment.PROJECT_PATH, project);
  assert.deepEqual(cfg.mcp["deveco-mcp"].command, ["devecocli", "serve", "mcp"]);
  assert.equal(cfg.mcp["harmonyos_developer_knowledge"].type, "remote");
});

test("config hook leaves a general repo untouched", async () => {
  const hooks = await loadPlugin(tempDir());
  const cfg = {};
  await hooks.config(cfg);
  assert.equal(cfg.mcp, undefined);
  assert.equal(cfg.instructions, undefined);
  assert.ok(!cfg.skills.paths.includes(harmonySkillsPath(root)));
});

test("a user-defined deveco-mcp entry is not overwritten", async () => {
  const project = writeProject(tempDir());
  const hooks = await loadPlugin(project);
  const cfg = { mcp: { "deveco-mcp": { type: "local", command: ["mine"], enabled: true } } };
  await hooks.config(cfg);
  assert.deepEqual(cfg.mcp["deveco-mcp"].command, ["mine"]);
});

test("the HarmonyOS prompt block is pushed only for HarmonyOS work", async () => {
  const project = writeProject(tempDir());
  const harmonyHooks = await loadPlugin(project);
  const out = { system: [] };
  await harmonyHooks["experimental.chat.system.transform"]({ sessionID: "s1" }, out);
  assert.ok(out.system.some((s) => s.includes("<harmonyos-arkts>")));

  const plainHooks = await loadPlugin(tempDir());
  const out2 = { system: [] };
  await plainHooks["experimental.chat.system.transform"]({ sessionID: "s2" }, out2);
  assert.ok(!out2.system.some((s) => s.includes("<harmonyos-arkts>")));
});

test("workspace mode injects rules and skills but no single-project MCP", async () => {
  const ws = tempDir();
  writeProject(join(ws, "app-a"));
  writeProject(join(ws, "app-b"));
  const hooks = await loadPlugin(ws);
  const cfg = {};
  await hooks.config(cfg);
  assert.ok(cfg.skills.paths.includes(harmonySkillsPath(root)));
  assert.ok(cfg.instructions.includes(harmonyRulesPaths(root)[0]));
  assert.equal(cfg.mcp, undefined);
});
