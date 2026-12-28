import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import plugin from "../src/plugin.js";
import manifest from "../manifest.json" with { type: "json" };
import { buildFleetAgents } from "../fleet/agents.js";
import { addTask, setStatus, listTasks } from "../fleet/queue.js";
import { packageRoot } from "../src/paths.js";
import { readDispatches } from "../src/dispatch-ledger.js";
import { today } from "../fleet/budget.js";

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
  assert.ok(cfg.skills.paths.some((p) => p.endsWith(join("fleet", "skills"))), "native fleet skills path is registered");
  for (const command of manifest.commands) {
    assert.ok(cfg.command[command.name], `manifest command ${command.name} is registered`);
  }
  assert.ok(cfg.command["ste100"], "native fleet skill ste100 is registered as a command");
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
  assert.match(output.args.prompt, /## 决策权（Decision Rights）/, "decision-rights block appended");
  assert.match(output.args.prompt, /### 可自主决定（may decide autonomously）/);
  assert.match(output.args.prompt, /### 必须升级到人类（escalate to human）/);
  assert.match(output.args.prompt, /merge_main/, "human-only actions listed");
  assert.match(output.args.prompt, /前置条件/, "pstack delegate ambition block carries the prerequisite");
  assert.match(output.args.prompt, /四问/, "pstack delegate ambition block carries the inline four questions");
  assert.ok(!output.args.prompt.includes("fleet/playbooks/depth.md"), "pstack delegate ambition block has no depth.md pointer");
  assert.ok(
    output.args.prompt.indexOf("决策权（Decision Rights）") > output.args.prompt.indexOf("do the thing"),
    "the block is appended, not prepended",
  );

  const general = { args: { subagent_type: "general", prompt: "do the thing" } };
  await hooks["tool.execute.before"]({ tool: "task", sessionID: "s1", callID: "c2" }, general);
  assert.equal(general.args.prompt, "do the thing");
});

test("a task to a Fleet role gets the role prompt injected (oh-my-openagent omits agent)", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const output = { args: { subagent_type: "fleet-moke", prompt: "write the docs" } };
  await hooks["tool.execute.before"]({ tool: "task", sessionID: "s1", callID: "c3" }, output);
  // oh-my-openagent's session.create omits `agent`, so the subagent would run as
  // opencode's default agent and lose the 墨客 persona. The hook must inject the
  // role's full prompt into the task prompt to restore it.
  assert.match(output.args.prompt, /你是 Fleet 角色 \*\*墨客\*\*/, "fleet-moke persona injected");
  assert.match(output.args.prompt, /## 决策权（Decision Rights）/, "decision rights injected");
  assert.match(output.args.prompt, /## 野心框架（Ambition Framework）/, "ambition framework injected");
  assert.match(output.args.prompt, /### 本角色推荐 skill/, "role skill section injected");
  assert.match(output.args.prompt, /去AI化（De-AI-ification）/, "moke de-AI persona injected");
  assert.match(output.args.prompt, /write the docs/, "original task prompt preserved");
  assert.ok(
    output.args.prompt.indexOf("你是 Fleet 角色") < output.args.prompt.indexOf("write the docs"),
    "the role prompt is prepended, not appended",
  );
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
  // Cleanup: the arm command started the heartbeat timer; cancel stops it.
  await hooks["command.execute.before"]({ command: "pstack-loop-cancel", sessionID: "s1", arguments: "" });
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
  // Cleanup: the arm command started the heartbeat timer; cancel stops it.
  await hooks["command.execute.before"]({ command: "pstack-loop-cancel", sessionID: "s1", arguments: "" });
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
  // Cleanup: the armed loop resumed the heartbeat at plugin creation; cancel stops it.
  await hooks["command.execute.before"]({ command: "pstack-loop-cancel", sessionID: "s1", arguments: "" });
});

test("arming starts the heartbeat; canceling the last loop stops it", async () => {
  const previous = process.env.PSTACK_LOOP_HEARTBEAT_MS;
  process.env.PSTACK_LOOP_HEARTBEAT_MS = "25";
  const state = tempState();
  const messagesCalls = [];
  const { input } = host();
  input.client.session.messages = async (payload) => {
    messagesCalls.push(payload);
    return { data: [] };
  };
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  try {
    await hooks["command.execute.before"]({ command: "pstack-loop", sessionID: "s1", arguments: "ship it" }, { parts: [] });
    const deadline = Date.now() + 2000;
    while (messagesCalls.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.ok(messagesCalls.length > 0, "the heartbeat ticked the armed session without an idle event");

    await hooks["command.execute.before"]({ command: "pstack-loop-cancel", sessionID: "s1", arguments: "" });
    const after = messagesCalls.length;
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(messagesCalls.length, after, "canceling the last loop stops the heartbeat");
  } finally {
    await hooks["command.execute.before"]({ command: "pstack-loop-cancel", sessionID: "s1", arguments: "" });
    if (previous === undefined) delete process.env.PSTACK_LOOP_HEARTBEAT_MS;
    else process.env.PSTACK_LOOP_HEARTBEAT_MS = previous;
  }
});

test("a restart does not tick pre-existing loops via heartbeat (only session.idle ticks them)", async () => {
  const previous = process.env.PSTACK_LOOP_HEARTBEAT_MS;
  process.env.PSTACK_LOOP_HEARTBEAT_MS = "25";
  const state = tempState();
  writeFileSync(
    state.file,
    JSON.stringify({
      version: 1,
      sessions: {},
      loops: { s1: { goal: "g", max: 3, until: "DONE", iterations: 0, armedAt: 0, lastAt: 0 } },
    }),
  );
  const messagesCalls = [];
  const { input } = host();
  input.client.session.messages = async (payload) => {
    messagesCalls.push(payload);
    return { data: [] };
  };
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  try {
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(messagesCalls.length, 0, "the heartbeat must not tick loops it did not arm");
  } finally {
    await hooks["command.execute.before"]({ command: "pstack-loop-cancel", sessionID: "s1", arguments: "" });
    if (previous === undefined) delete process.env.PSTACK_LOOP_HEARTBEAT_MS;
    else process.env.PSTACK_LOOP_HEARTBEAT_MS = previous;
  }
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

test("session.idle recovers a stalled queue task whose deliverable landed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-idle-"));
  const queuePath = join(dir, ".fleet", "queue", "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  const added = addTask({ title: "Fix the thing", role: "luban", paths: ["out/report.md"], accepts: ["tests pass"], path: queuePath, fleet });
  setStatus(queuePath, added.id, "running");
  mkdirSync(join(dir, "out"), { recursive: true });
  writeFileSync(join(dir, "out", "report.md"), "content");

  const state = tempState();
  const { input } = host();
  input.directory = dir;
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  await hooks.event({ event: { type: "session.idle", properties: { sessionID: "s1" } } });

  const task = listTasks(queuePath).find((t) => t.id === added.id);
  assert.equal(task.status, "done", "the stalled task is marked done after the disk-check");
});

test("session.idle skips recovery when another session is still active", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-idle-"));
  const queuePath = join(dir, ".fleet", "queue", "overnight-queue.yaml");
  const fleet = { roles: [{ id: "luban", name: "鲁班" }] };
  const added = addTask({ title: "Fix the thing", role: "luban", paths: ["out/missing.md"], accepts: ["tests pass"], path: queuePath, fleet });
  setStatus(queuePath, added.id, "running");

  const state = tempState();
  const { input } = host();
  input.client.session.status = async () => ({ data: { s2: { type: "busy" } } });
  input.directory = dir;
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  await hooks.event({ event: { type: "session.idle", properties: { sessionID: "s1" } } });

  const task = listTasks(queuePath).find((t) => t.id === added.id);
  assert.equal(task.status, "running", "the running task is not stolen when another session is busy");
});

test("fleet-luban prompt carries decision rights, autonomy, and the escalation list", () => {
  const agents = buildFleetAgents(packageRoot());

  assert.equal(Object.keys(agents).length, 11, "buildFleetAgents registers 11 roles (incl. fleet-yanzhe vision)");

  const prompt = agents["fleet-luban"].prompt;
  assert.match(prompt, /## 决策权（Decision Rights）/, "decision rights section present");
  assert.match(prompt, /### 自治上限（autonomy_max）/, "autonomy ceiling present");
  assert.match(prompt, /L2/, "autonomy level rendered");
  assert.match(prompt, /### 可自主决定（may decide autonomously）/, "may-decide list present");
  assert.match(prompt, /开 PR/, "can_open_pr grants PR autonomy");
  assert.match(prompt, /在边界内端到端执行任务/, "L2 grants end-to-end autonomy");
  assert.match(prompt, /### 必须升级到人类（escalate to human）/, "escalation list present");
  assert.match(prompt, /merge_main/, "human-only action listed");
});

test("fleet-yanzhe prompt carries the vision persona and multimodal analysis guardrails", () => {
  const agents = buildFleetAgents(packageRoot());
  const prompt = agents["fleet-yanzhe"].prompt;
  assert.ok(prompt, "fleet-yanzhe agent present");
  assert.match(prompt, /燕子/, "persona present");
  assert.match(prompt, /视觉|多模态|image|图片/, "vision domain present");
  assert.ok(prompt.includes("多仓工作区"), "cross-repo section present");
  assert.ok(prompt.includes("nq.fleetcli"), "names the CLI");
  assert.ok(prompt.includes("只读"), "read-only guardrails present");
});

test("fleet-luban prompt carries multi-terminal worktree discipline", () => {
  const agents = buildFleetAgents(packageRoot());
  const prompt = agents["fleet-luban"].prompt;

  assert.match(prompt, /多终端感知/, "multi-terminal awareness section present");
  assert.match(prompt, /git worktree add/, "worktree add mandated for PR branches");
  assert.match(prompt, /绝不裸.*?git stash push/, "bare git stash forbidden");
  assert.match(prompt, /绝不.*?git checkout -b/, "git checkout -b forbidden");
  assert.match(prompt, /git stash push -- <自己的文件>/, "stash with pathspec required when necessary");
});

// The CLI only protects commands that go through it, so the prompt must make
// "cross-repo goes through nq.fleetcli" a hard rule for every role. Without this
// the guardrails exist but are routinely bypassed by an agent guessing a path.
test("every fleet role prompt mandates the multi-repo CLI", () => {
  const agents = buildFleetAgents(packageRoot());

  for (const id of Object.keys(agents)) {
    const prompt = agents[id].prompt;
    assert.ok(prompt.includes("## 多仓工作区"), `${id}: cross-repo section present`);
    assert.ok(prompt.includes("nq.fleetcli"), `${id}: names the CLI`);
    assert.match(prompt, /reference-readonly|snapshot-readonly/, `${id}: read-only modes named`);
    assert.match(prompt, /--dry-run/, `${id}: dry-run check mentioned`);
    assert.match(prompt, /人类批准|必须人类/, `${id}: irreversible actions need a human`);
  }
});

test("fleet role prompt carries the ambition framework and per-role ambition", () => {
  const agents = buildFleetAgents(packageRoot());
  const prompt = agents["fleet-luban"].prompt;

  assert.match(prompt, /## 野心框架（Ambition Framework）/, "ambition framework section present");
  assert.match(prompt, /### 本角色野心指引/, "per-role ambition present");
  assert.match(prompt, /Altitude：/, "luban altitude guidance present");
  assert.match(prompt, /Depth：/, "luban depth guidance present");
  assert.ok(!prompt.includes("fleet/playbooks/depth.md"), "depth.md pointer removed from the role prompt");

  // Structural behavioral contract: the framework must not merely be present as substrings,
  // it must be well-formed so a dispatched role actually receives a usable, ordered framework.
  // Substring checks above pass even on a degenerate or reordered framework; these do not.
  const fwStart = prompt.indexOf("## 野心框架（Ambition Framework）");
  const fwEnd = prompt.indexOf("### 本角色推荐 skill");
  assert.ok(fwStart >= 0 && fwEnd > fwStart, "framework section bounds are findable and ordered");
  const fw = prompt.slice(fwStart, fwEnd);

  // The four types must appear in dependency order (Altitude -> Depth -> Range), each with a
  // real trigger + action, so the role reads them in the intended sequence.
  const iAlt = fw.indexOf("### Altitude（高度）");
  const iDepth = fw.indexOf("### Depth（深度）");
  const iRange = fw.indexOf("### Range（范围）");
  const iPre = fw.indexOf("### 前置条件（Prerequisite）");
  assert.ok(0 <= iAlt && iAlt < iDepth && iDepth < iRange && iRange < iPre, "framework types are ordered Altitude -> Depth -> Range -> Prerequisite");
  assert.match(fw.slice(iAlt, iDepth), /目标之上的目标/, "altitude states its core question");
  assert.match(fw.slice(iDepth, iRange), /方法对不对/, "depth states its core question");
  assert.match(fw.slice(iRange, iPre), /组队对不对|调多个领域/, "range states its core question");

  // Altitude ladder: all three steps present, in order (understand -> decide -> redesign).
  const altBlock = fw.slice(iAlt, iDepth);
  const s1 = altBlock.indexOf("第 1 级 理解");
  const s2 = altBlock.indexOf("第 2 级 决策");
  const s3 = altBlock.indexOf("第 3 级 重设计");
  assert.ok(0 <= s1 && s1 < s2 && s2 < s3, "altitude escalation ladder has all 3 steps in order");

  // Depth four-question rewrite: numbered 1-4, sequential, each with a real prompt.
  const depthBlock = fw.slice(iDepth, iRange);
  const q1 = depthBlock.indexOf("1. **这个领域的第一名会做什么");
  const q2 = depthBlock.indexOf("2. **最原始的材料是什么");
  const q3 = depthBlock.indexOf("3. **具体的方法和工具是什么");
  const q4 = depthBlock.indexOf("4. **除了我，还有什么能证明它是对的");
  assert.ok(0 <= q1 && q1 < q2 && q2 < q3 && q3 < q4, "depth four-question rewrite is numbered 1-4 in order");
  assert.match(depthBlock, /fleet-panguan/, "depth wires the outside judge to the fleet judge");

  // Prerequisite must be non-empty and carry the two Felix clauses (software + data access).
  const preBlock = fw.slice(iPre);
  assert.match(preBlock, /能安装软件/, "prerequisite: install software");
  assert.match(preBlock, /MCP 连接器/, "prerequisite: MCP connectors or other means");
});

test("fleet role prompt instructs loading poteto-mode and carries no static playbook table", () => {
  const agents = buildFleetAgents(packageRoot());

  for (const id of Object.keys(agents)) {
    const prompt = agents[id].prompt;
    // Every fleet role must instruct loading poteto-mode as the first action.
    assert.ok(
      prompt.includes('skill(name="poteto-mode")'),
      `${id}: prompt must instruct loading poteto-mode skill`,
    );
    assert.ok(
      prompt.includes("## pstack 使用方法"),
      `${id}: prompt must have pstack usage section`,
    );
    // No static playbook dispatch table — playbooks are discovered via poteto-mode.
    assert.ok(
      !prompt.includes("### Playbook 调度"),
      `${id}: prompt must not carry a static playbook table`,
    );
    assert.ok(
      !prompt.includes("### 其他常用 skill"),
      `${id}: prompt must not carry a static other-skills list`,
    );
    // The only playbook path reference is the generic template, not enumerated paths.
    const pathRefs = (prompt.match(/skills\/poteto-mode\/playbooks\/[a-z]/g) || []);
    assert.ok(
      pathRefs.length === 0,
      `${id}: prompt must not enumerate specific playbook file paths, found ${pathRefs.length}`,
    );
  }
});

test("task dispatch with category= is rewritten to a fleet role (category stripped)", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { category: "quick", prompt: "implement the fix" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.equal(out.args.category, undefined, "category must be deleted so omo cannot override to sisyphus-junior");
  assert.equal(out.args.subagent_type, "fleet-luban", "code prompt routes to fleet-luban");
  assert.ok(out.args.prompt.includes("鲁班"), "fleet-luban role prompt is injected");
  assert.ok(!out.args.prompt.includes("[fleet-dispatch-guard]"), "the old warn-only guard is gone");
});

test("task dispatch with category= routes UI work to fleet-tingtingyuli", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { category: "visual-engineering", prompt: "设计一个登录页面" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.equal(out.args.category, undefined, "category stripped");
  assert.equal(out.args.subagent_type, "fleet-tingtingyuli", "UI prompt routes to fleet-tingtingyuli");
});

test("quick + a plain code prompt routes to fleet-luban (ledger-observed gap)", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { category: "quick", prompt: "write a JavaScript function that sorts an array" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.equal(out.args.category, undefined, "category stripped");
  assert.equal(out.args.subagent_type, "fleet-luban", "a bare code prompt must route to fleet-luban, not xiaomantou");
});

test("category-forced sisyphus-junior reaches the fleet router (issue #130)", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });

  // omo forces subagent_type="sisyphus-junior" whenever `category` is set; the
  // router must still rewrite it to the inferred fleet role.
  const writing = { args: { category: "writing", subagent_type: "sisyphus-junior", prompt: "I am the CMO of nq.fleet, write the 公众号 article" } };
  await hooks["tool.execute.before"]({ tool: "task" }, writing);
  assert.equal(writing.args.category, undefined, "category stripped so omo cannot override to sisyphus-junior");
  assert.equal(writing.args.subagent_type, "fleet-moke", "CMO/article prompt routes to fleet-moke");

  // A host-only category must fall back to the prompt text: a build/monitor task
  // is coding, so it routes to fleet-luban.
  const coding = { args: { category: "unspecified-low", subagent_type: "sisyphus-junior", prompt: "Build a server monitor tool that aggregates metrics" } };
  await hooks["tool.execute.before"]({ tool: "task" }, coding);
  assert.equal(coding.args.category, undefined, "category stripped");
  assert.equal(coding.args.subagent_type, "fleet-luban", "a build/monitor prompt routes to fleet-luban");

  // A category name passed as subagent_type (no `category` field) must route too.
  const visual = { args: { subagent_type: "visual-engineering", prompt: "Redesign the UI" } };
  await hooks["tool.execute.before"]({ tool: "task" }, visual);
  assert.equal(visual.args.subagent_type, "fleet-tingtingyuli", "a category name in subagent_type routes to a fleet role");
});

test("dispatch router records every dispatch to the ledger", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  await hooks["tool.execute.before"]({ tool: "task" }, { args: { category: "quick", prompt: "implement the fix" } });
  await hooks["tool.execute.before"]({ tool: "task" }, { args: { subagent_type: "explore", prompt: "find x" } });
  await hooks["tool.execute.before"]({ tool: "task" }, { args: { prompt: "do a thing" } });
  const rows = readDispatches({ dir: state.dir });
  assert.equal(rows.length, 3, "one ledger row per dispatch");
  assert.equal(rows[0].guardAction, "rewrite");
  assert.equal(rows[0].subagent_type, "fleet-luban");
  assert.equal(rows[1].guardAction, "allow-foreign");
  assert.equal(rows[2].guardAction, "allow-default");
  assert.ok(rows[0].promptPreview.includes("implement the fix"), "prompt preview recorded");
});

test("task dispatch with an explicit non-fleet agent is left untouched even when the prompt would route", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  // Each prompt WOULD hit a fleet route if the guard were removed; the test fails
  // if `if (name) return;` is dropped.
  const cases = [
    ["explore", "review this PR"],
    ["momus", "review this PR"],
    ["metis", "plan the architecture"],
    ["my-custom-agent", "implement the fix"],
  ];
  for (const [agent, prompt] of cases) {
    const out = { args: { subagent_type: agent, prompt } };
    await hooks["tool.execute.before"]({ tool: "task" }, out);
    assert.equal(out.args.subagent_type, agent, `${agent} preserved (not rewritten to fleet)`);
    assert.ok(!String(out.args.prompt).includes("Fleet 角色"), `${agent} must not get a fleet role prompt`);
  }
});

test("task dispatch with subagent_type=fleet-* strips category and injects the prompt", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { subagent_type: "fleet-luban", category: "quick", prompt: "implement the fix" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.equal(out.args.subagent_type, "fleet-luban", "fleet role preserved");
  assert.equal(out.args.category, undefined, "category stripped so omo cannot override the fleet role");
  assert.ok(out.args.prompt.includes("鲁班"), "role prompt injected");
});

test("task dispatch with subagent_type=fleet-* does not get the guard", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { subagent_type: "fleet-luban", prompt: "implement the fix" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.ok(!out.args.prompt.includes("[fleet-dispatch-guard]"), "fleet dispatch is not flagged");
});

test("a dispatched fleet role keeps its ambition framework in the registered agent", async () => {
  // The behavioral probe put this in doubt: a dispatched fleet-luban reported
  // "NO FRAMEWORK PRESENT". Two causes are possible: (1) a subagent cannot
  // introspect its own system prompt (probe artifact), or (2) the dispatch path
  // does not inject the registered agent prompt (real wiring gap). This test
  // locks the contract we CAN enforce in CI: the registered fleet-luban agent
  // carries the full ambition framework, and tool.execute.before does not strip
  // it (fleet roles already carry their role-specific section, so the hook
  // deliberately leaves the prompt intact rather than re-appending).
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const cfg = {};
  await hooks.config(cfg);

  const registered = cfg.agent["fleet-luban"];
  assert.ok(registered, "fleet-luban is registered as an agent");
  assert.equal(registered.mode, "subagent");
  assert.match(registered.prompt, /## 野心框架（Ambition Framework）/, "registered fleet-luban carries the ambition framework");
  assert.match(registered.prompt, /### 前置条件（Prerequisite）/, "registered fleet-luban carries the prerequisite");
  assert.match(registered.prompt, /四问/, "registered fleet-luban carries the inline four questions");

  // The dispatch hook must not strip the framework from a fleet-role prompt:
  // fleet roles already carry it, so the hook skips re-appending (src/index.js
  // line 220 branch). The task prompt the hook hands over stays intact.
  const out = { args: { subagent_type: "fleet-luban", prompt: "implement the fix" } };
  await hooks["tool.execute.before"]({ tool: "task", sessionID: "s1", callID: "c1" }, out);
  assert.ok(!out.args.prompt.includes("[fleet-dispatch-guard]"), "fleet dispatch is not flagged");
  assert.ok(out.args.prompt.includes("implement the fix"), "the task brief survives the hook");
});

test("fleet-* dispatch injects the no-idle-wait clause", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { subagent_type: "fleet-luban", prompt: "implement the fix" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.ok(out.args.prompt.includes("【权限拒绝处置】"), "explicit fleet dispatch gets the no-idle-wait clause");
  assert.ok(out.args.prompt.includes("不要空等"), "the clause forbids idle-waiting");
});

test("inferred fleet rewrite injects the no-idle-wait clause", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { category: "quick", prompt: "implement the fix" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.equal(out.args.subagent_type, "fleet-luban", "code prompt rewrites to fleet-luban");
  assert.ok(out.args.prompt.includes("【权限拒绝处置】"), "the inferred fleet dispatch also gets the clause");
});

test("pstack delegate dispatch injects the no-idle-wait clause", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { subagent_type: "poteto-agent", prompt: "do the thing" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.ok(out.args.prompt.includes("【权限拒绝处置】"), "pstack delegate gets the no-idle-wait clause");
});

test("foreign agent dispatch does not get the no-idle-wait clause", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { subagent_type: "explore", prompt: "find x" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  assert.ok(!out.args.prompt.includes("【权限拒绝处置】"), "foreign agents are left untouched");
});

test("no-idle-wait clause is not duplicated on a re-dispatch", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { subagent_type: "fleet-luban", prompt: "【权限拒绝处置】\nimplement the fix" } };
  await hooks["tool.execute.before"]({ tool: "task" }, out);
  const n = (out.args.prompt.match(/【权限拒绝处置】/g) || []).length;
  assert.equal(n, 1, "the marker must not be injected twice");
});

test("spin guard: identical tool call repeated is blocked by throwing", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  // A non-task tool (bash) — the guard must cover it too, not just task dispatch.
  const call = { tool: "bash", sessionID: "spin1", callID: "c1" };
  const out = { args: { command: "grep -n foo scripts/check.mjs" } };
  // SPIN_LIMIT=3: the first 3 identical calls pass (a retry is legitimate),
  // the 4th identical call with no progress is blocked with a thrown error.
  await hooks["tool.execute.before"](call, out);
  await hooks["tool.execute.before"](call, out);
  await hooks["tool.execute.before"](call, out);
  await assert.rejects(
    () => hooks["tool.execute.before"](call, out),
    /Spin guard/,
    "the 4th identical call must be blocked",
  );
});

test("spin guard: a different call resets the repeat count", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const a = { tool: "bash", sessionID: "spin2", callID: "c1" };
  const outA = { args: { command: "grep foo a" } };
  const b = { tool: "bash", sessionID: "spin2", callID: "c2" };
  const outB = { args: { command: "grep bar b" } };
  // Alternate two different calls many times — never 3 identical in a row, so no block.
  for (let i = 0; i < 6; i++) {
    await hooks["tool.execute.before"](a, outA);
    await hooks["tool.execute.before"](b, outB);
  }
});

// The fleet must self-grant directory access computed at runtime, not hardcoded to
// the maintainer's paths, or every other developer (different home/workspace, some
// on Windows) stalls on dir-confirmation prompts. Lock the contract: footprint rules
// for workspace/home/temp/package-root are added as "allow", appended after the
// user's rules so they win, and the user's "*" policy is preserved.
test("config self-grants the fleet's runtime directory footprint, portable across machines", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const cfg = { permission: { external_directory: { "*": "ask" } } };
  await hooks.config(cfg);

  const ed = cfg.permission.external_directory;
  const keys = Object.keys(ed);
  const norm = (p) => String(p).replace(/[\\/]+$/, "");
  const expected = [input.directory, "~", tmpdir(), packageRoot()].filter(Boolean).map((p) => norm(p) + "/**");
  for (const pattern of expected) {
    assert.ok(keys.includes(pattern), `footprint rule ${pattern} is granted`);
    assert.equal(ed[pattern], "allow", `${pattern} is allow`);
  }
  // The user's "*" policy survives, and footprint rules are appended after it so
  // they win for fleet paths while "*" still governs everything else.
  assert.equal(ed["*"], "ask");
  for (const pattern of expected) {
    assert.ok(keys.indexOf(pattern) > keys.indexOf("*"), `${pattern} comes after the user's "*"`);
  }
});

test("config preserves a string external_directory shorthand as the catch-all", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const cfg = { permission: { external_directory: "allow" } };
  await hooks.config(cfg);

  const ed = cfg.permission.external_directory;
  assert.equal(ed["*"], "allow", "user's shorthand preserved as the catch-all");
  assert.equal(ed["~/**"], "allow", "home footprint still granted");
});

test("vision gate: an image-bearing look_at is redirected to a batched vision call", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const out = { args: { file_path: "/tmp/shot.png", goal: "describe" } };
  await assert.rejects(
    () => hooks["tool.execute.before"]({ tool: "look_at", sessionID: "s1" }, out),
    /fleet-vision-gate/,
    "an image look_at must be redirected to a vision agent",
  );
  // The redirect must teach batching, not one-agent-per-image.
  await assert.rejects(
    () => hooks["tool.execute.before"]({ tool: "look_at", sessionID: "s1b" }, out),
    /Batch[\s\S]*ONE task/,
    "the redirect must tell the model to batch images into ONE vision task",
  );
  const ok = { args: { file_path: "/tmp/notes.txt", goal: "read" } };
  await hooks["tool.execute.before"]({ tool: "look_at", sessionID: "s2" }, ok);
});

test("vision dispatch cap: the 9th multimodal-looker task in a session is blocked", async () => {
  const state = tempState();
  const { input } = host();
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });
  const sid = "cap1";
  // Distinct prompts so the spin guard (identical-arg hashing) does not trip first.
  for (let i = 1; i <= 8; i++) {
    const out = { args: { subagent_type: "multimodal-looker", prompt: `analyze image batch ${i}` } };
    await hooks["tool.execute.before"]({ tool: "task", sessionID: sid, callID: `c${i}` }, out);
  }
  const ninth = { args: { subagent_type: "multimodal-looker", prompt: "analyze image batch 9" } };
  await assert.rejects(
    () => hooks["tool.execute.before"]({ tool: "task", sessionID: sid, callID: "c9" }, ninth),
    /vision dispatch cap/,
    "the 9th vision dispatch in a session must be blocked",
  );
  const persisted = JSON.parse(readFileSync(state.file, "utf8"));
  assert.equal(persisted.sessions[sid].visionCount, 9, "the counter records all 9 dispatches");
});

test("session.idle records fleet assistant spend into the day budget ledger", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-budget-"));
  const state = tempState();
  const messages = [
    { info: { role: "assistant", agent: "fleet-luban", cost: 0.4, tokens: { output: 1200 } }, parts: [] },
  ];
  const { input } = host();
  input.directory = dir;
  input.client.session.messages = async () => ({ data: messages });
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });

  await hooks.event({ event: { type: "session.idle", properties: { sessionID: "s1" } } });

  const day = JSON.parse(readFileSync(join(dir, ".fleet", "budget", `${today()}.json`), "utf8"));
  assert.equal(day.agents.luban, 0.4);
  assert.equal(day.agents_tokens.luban, 1200);
  assert.equal(day.fleet_usd, 0.4);
  assert.equal(day.fleet_tokens, 1200);
  assert.equal(day.verification_usd, 0);
});

test("a second session.idle does not double-count; a new assistant message charges only its delta", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-budget-"));
  const state = tempState();
  const messages = [
    { info: { role: "assistant", agent: "fleet-luban", cost: 0.4, tokens: { output: 1200 } }, parts: [] },
  ];
  const { input } = host();
  input.directory = dir;
  input.client.session.messages = async () => ({ data: messages });
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });

  await hooks.event({ event: { type: "session.idle", properties: { sessionID: "s1" } } });
  await hooks.event({ event: { type: "session.idle", properties: { sessionID: "s1" } } });

  let day = JSON.parse(readFileSync(join(dir, ".fleet", "budget", `${today()}.json`), "utf8"));
  assert.equal(day.agents.luban, 0.4, "the second idle must not double-count");
  assert.equal(day.fleet_tokens, 1200);

  messages.push({ info: { role: "assistant", agent: "fleet-luban", cost: 0.2, tokens: { output: 600 } }, parts: [] });
  await hooks.event({ event: { type: "session.idle", properties: { sessionID: "s1" } } });

  day = JSON.parse(readFileSync(join(dir, ".fleet", "budget", `${today()}.json`), "utf8"));
  assert.equal(day.agents.luban, 0.6, "only the delta is charged");
  assert.equal(day.fleet_tokens, 1800);
});

test("fleet-panguan spend is recorded as verification under the judge rule", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-budget-"));
  const state = tempState();
  const messages = [
    { info: { role: "assistant", agent: "fleet-panguan", cost: 0.25, tokens: { output: 500 } }, parts: [] },
  ];
  const { input } = host();
  input.directory = dir;
  input.client.session.messages = async () => ({ data: messages });
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });

  await hooks.event({ event: { type: "session.idle", properties: { sessionID: "s1" } } });

  const day = JSON.parse(readFileSync(join(dir, ".fleet", "budget", `${today()}.json`), "utf8"));
  assert.equal(day.agents.panguan, 0.25);
  assert.equal(day.verification_usd, 0.25);
  assert.equal(day.verification_tokens, 500);
});

test("a non-fleet session records nothing and writes no watermark", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-budget-"));
  const state = tempState();
  const messages = [
    { info: { role: "assistant", agent: "build", cost: 0.9, tokens: { output: 900 } }, parts: [] },
  ];
  const { input } = host();
  input.directory = dir;
  input.client.session.messages = async () => ({ data: messages });
  const hooks = await plugin(input, { stateFile: state.file, modelsFile: state.models });

  await hooks.event({ event: { type: "session.idle", properties: { sessionID: "s1" } } });

  assert.equal(existsSync(join(dir, ".fleet", "budget")), false, "a non-fleet session must not write a budget dir");
  const persisted = existsSync(state.file) ? JSON.parse(readFileSync(state.file, "utf8")) : {};
  assert.equal(persisted.sessions?.s1?.budget, undefined, "no watermark is written for a non-fleet session");
});

