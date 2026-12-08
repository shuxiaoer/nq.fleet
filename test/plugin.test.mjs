import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import plugin from "../src/plugin.js";
import manifest from "../manifest.json" with { type: "json" };

function tempState() {
  const dir = mkdtempSync(join(tmpdir(), "pstack-test-"));
  return { dir, file: join(dir, "state.json"), models: join(dir, "pstack-models.json") };
}

function host({ messages = [], busy = false } = {}) {
  const prompts = [];
  return {
    prompts,
    input: {
      client: {
        session: {
          messages: async () => ({ data: messages }),
          status: async () => ({ data: busy ? { s1: { type: "busy" } } : {} }),
          promptAsync: async (payload) => {
            prompts.push(payload);
            return { data: {} };
          },
        },
      },
      directory: process.cwd(),
      worktree: process.cwd(),
      project: { id: "p" },
    },
  };
}

test("entry module exports only the plugin function", async () => {
  const mod = await import("../src/plugin.js");
  assert.deepEqual(Object.keys(mod), ["default"]);
  assert.equal(typeof mod.default, "function");
});

test("config registers the skill path, every command, and the base agents", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const cfg = {};
  await hooks.config(cfg);

  assert.ok(cfg.skills.paths.some((p) => p.endsWith("skills-auto")));
  assert.equal(Object.keys(cfg.command).length, manifest.commands.length);
  assert.ok(cfg.command["poteto-mode"].template.includes("skills/poteto-mode/SKILL.md"));
  assert.ok(cfg.command["pstack-bug-fix"], "the playbook command exists");
  assert.equal(cfg.command["pstack-agent-arena-1"], undefined, "role agents are agents, not commands");
  assert.equal(cfg.agent["pstack-agent-bug-fix"], undefined, "no models file means no role agent");
  assert.ok(cfg.agent["poteto-agent"]);
  assert.equal(cfg.agent["poteto-agent"].mode, "subagent");
  assert.equal(cfg.agent["poteto-agent"].model, undefined, "no models file means inherit");
  assert.deepEqual(cfg.agent["comment-sicko"].permission, { edit: "deny" });
});

test("a user command and agent with a pstack name is not overwritten", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const cfg = { command: { how: { template: "mine" } }, agent: { "poteto-agent": { prompt: "mine" } } };
  await hooks.config(cfg);
  assert.equal(cfg.command.how.template, "mine");
  assert.equal(cfg.agent["poteto-agent"].prompt, "mine");
});

test("role models become agents, list roles become numbered agents", async () => {
  const state = tempState();
  writeFileSync(
    state.models,
    JSON.stringify({
      budget: "large",
      roles: {
        "feature, refactoring": "p/m-code",
        "bug-fix": "p/m-bug",
        "arena runners": ["p/a1", "p/a2", "p/a3"],
        "arena cross-judge pool": ["p/j1", "p/j2"],
        "interrogate reviewers": ["p/i1"],
        "swarm workers": "inherit-parent",
      },
    }),
  );
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const cfg = {};
  await hooks.config(cfg);
  assert.equal(cfg.agent["poteto-agent"].model, "p/m-code");
  assert.equal(cfg.agent["pstack-agent-bug-fix"].model, "p/m-bug");
  assert.equal(cfg.agent["pstack-agent-arena-1"].model, "p/a1");
  assert.equal(cfg.agent["pstack-agent-arena-3"].model, "p/a3");
  assert.equal(cfg.agent["pstack-agent-judge"].model, "p/j1");
  assert.equal(cfg.agent["pstack-agent-judge-2"].model, "p/j2");
  assert.equal(cfg.agent["pstack-agent-interrogate-1"].model, "p/i1");
  assert.equal(cfg.agent["pstack-agent-swarm-worker"], undefined, "inherit produces no agent");
});

test("nestedTasks lets a pstack agent spawn another, and is off by default", async () => {
  const state = tempState();
  const { input } = host();
  const off = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const cfgOff = {};
  await off.config(cfgOff);
  assert.equal(cfgOff.agent["poteto-agent"].tools, undefined);

  const on = await plugin(input, { stateFile: state.file, modelsFile: state.models, nestedTasks: true });
  const cfgOn = {};
  await on.config(cfgOn);
  assert.deepEqual(cfgOn.agent["poteto-agent"].tools, { task: true });
  assert.equal(cfgOn.agent["poteto-agent"].permission.task, "allow");
  assert.deepEqual(cfgOn.agent["comment-sicko"].permission, { edit: "deny" }, "comment-sicko stays read-only");
});

test("sticky poteto mode injects the skill until /pstack-off", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const cfg = {};
  await hooks.config(cfg);

  await hooks["command.execute.before"]({ command: "poteto-mode", sessionID: "s1", arguments: "fix a bug" });
  const system = [];
  await hooks["experimental.chat.system.transform"]({ sessionID: "s1" }, { system });
  assert.equal(system.length, 2);
  assert.match(system[0], /fleet-delegation-table/);
  assert.match(system[1], /pstack poteto mode is ON/);
  assert.match(system[1], /## Non-negotiables/);
  assert.match(system[1], /skills\/poteto-mode\/worker\.md/);

  const other = [];
  await hooks["experimental.chat.system.transform"]({ sessionID: "s2" }, { system: other });
  assert.equal(other.length, 1, "sticky state is per session; fleet block always present");
  assert.match(other[0], /fleet-delegation-table/);

  await hooks["command.execute.before"]({ command: "pstack-off", sessionID: "s1", arguments: "" });
  const after = [];
  await hooks["experimental.chat.system.transform"]({ sessionID: "s1" }, { system: after });
  assert.equal(after.length, 1);
  assert.match(after[0], /fleet-delegation-table/);
});

test("a task to a pstack agent gets the worker rule and the skill path", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const output = { args: { subagent_type: "poteto-agent", prompt: "do the thing" } };
  await hooks["tool.execute.before"]({ tool: "task", sessionID: "s1", callID: "c1" }, output);
  assert.match(output.args.prompt, /^Read .*worker\.md before anything else\./);
  assert.match(output.args.prompt, /skills\/poteto-mode\/SKILL\.md/);
  assert.match(output.args.prompt, /do the thing/);

  const general = { args: { subagent_type: "general", prompt: "do the thing" } };
  await hooks["tool.execute.before"]({ tool: "task", sessionID: "s1", callID: "c2" }, general);
  assert.equal(general.args.prompt, "do the thing");
});

test("pstack-loop rewrites the prompt with the parsed phrase, cap, and goal", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const output = { parts: [{ type: "text", text: "static template" }] };
  await hooks["command.execute.before"](
    { command: "pstack-loop", sessionID: "s1", arguments: '--max 2 --until "ALL GREEN" ship it' },
    output,
  );
  assert.match(output.parts[0].text, /reply with ALL GREEN/);
  assert.match(output.parts[0].text, /Goal: ship it/);
  const loop = JSON.parse(readFileSync(state.file, "utf8")).loops.s1;
  assert.equal(loop.max, 2);
  assert.equal(loop.until, "ALL GREEN");
  assert.equal(loop.goal, "ship it");
});

test("pstack-loop survives a missing parts array", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const output = {};
  await hooks["command.execute.before"](
    { command: "pstack-loop", sessionID: "s1", arguments: "finish it" },
    output,
  );
  assert.equal(output.parts.length, 1);
  assert.match(output.parts[0].text, /Goal: finish it/);
});

test("a real user message cancels an armed loop, a continuation does not", async () => {
  const state = tempState();
  writeFileSync(
    state.file,
    JSON.stringify({
      version: 1,
      sessions: {},
      loops: { s1: { goal: "g", max: 3, until: "DONE", iterations: 1, armedAt: 0, lastAt: 0 } },
    }),
  );
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });

  await hooks["chat.message"](
    { sessionID: "s1" },
    { message: {}, parts: [{ type: "text", text: "<!-- pstack-loop -->\ncontinue" }] },
  );
  assert.ok(JSON.parse(readFileSync(state.file, "utf8")).loops.s1, "continuation keeps the loop");

  await hooks["chat.message"]({ sessionID: "s1" }, { message: {}, parts: [{ type: "text", text: "stop, new direction" }] });
  assert.equal(JSON.parse(readFileSync(state.file, "utf8")).loops.s1, undefined);
});

test("session.deleted drops sticky and loop state", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  await hooks["command.execute.before"]({ command: "poteto-mode", sessionID: "s1", arguments: "" });
  await hooks.event({ event: { type: "session.deleted", properties: { info: { id: "s1" } } } });
  const after = JSON.parse(readFileSync(state.file, "utf8"));
  assert.equal(after.sessions.s1, undefined);
});
