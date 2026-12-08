import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTools } from "../src/tools.js";
import { createStore } from "../src/store.js";
import { readModels, roleAgents } from "../src/models.js";
import manifest from "../manifest.json" with { type: "json" };

const messages = [
  { info: { role: "user" }, parts: [{ type: "text", text: "fix the scroll drift" }] },
  {
    info: { role: "assistant" },
    parts: [
      { type: "text", text: "reproduced it" },
      { type: "tool", tool: "bash", state: { title: "bun test" } },
    ],
  },
];

function tools({ clientMessages = messages } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pstack-tools-"));
  const store = createStore(join(dir, "state.json"));
  const models = readModels(join(dir, "missing.json"));
  const client = { session: { messages: async () => ({ data: clientMessages }) } };
  return {
    dir,
    store,
    models,
    tools: createTools({ client, root: process.cwd(), store, manifest, models, directory: dir }),
  };
}

const ctx = (dir) => ({ sessionID: "s1", directory: dir, worktree: dir, messageID: "m", agent: "build" });

test("history renders roles, text, and tool counts", async () => {
  const { tools: t, dir } = tools();
  const out = await t.pstack_history.execute({ limit: 10 }, ctx(dir));
  assert.match(out, /1 user, 1 assistant, 1 tool call/);
  assert.match(out, /\[1\] user: fix the scroll drift/);
  assert.match(out, /\[2\] assistant \(1 tool call: bash\): reproduced it/);
});

test("history can include tool lines", async () => {
  const { tools: t, dir } = tools();
  const out = await t.pstack_history.execute({ include_tools: true }, ctx(dir));
  assert.match(out, /tool:bash: bun test/);
});

test("models reports the parent-model fallback when no file exists", async () => {
  const { tools: t, dir } = tools();
  const out = await t.pstack_models.execute({}, ctx(dir));
  assert.match(out, /not written/);
  assert.match(out, /feature, refactoring \| \(parent model\) \| poteto-agent \(inherits\)/);
});

test("doctor reports counts, gaps, and the current session", async () => {
  const { tools: t, dir, store } = tools();
  store.setSticky("sX", true);
  const out = await t.pstack_doctor.execute({}, ctx(dir));
  assert.match(out, /60 skills/);
  assert.match(out, /22 playbooks/);
  assert.match(out, /91 commands/);
  assert.match(out, /sticky sessions: sX/);
  assert.match(out, /current session: s1/);
  assert.match(out, /gaps: \/deslop/);
});

test("decision log writes a safe TSV with one header", async () => {
  const { tools: t, dir } = tools();
  const logfile = join(dir, "logs", "decision.tsv");
  await t.pstack_decision_log.execute(
    {
      logfile,
      phase: "repro",
      decision: "=SUM(A1)",
      why: "because\ttabs",
      evidence: "line\nbreak",
      result: "kept",
    },
    ctx(dir),
  );
  await t.pstack_decision_log.execute(
    { logfile, phase: "fix", decision: "d", why: "w", evidence: "e", result: "reverted" },
    ctx(dir),
  );
  const text = readFileSync(logfile, "utf8").trimEnd().split("\n");
  assert.equal(text[0], "ts\tphase\tdecision\twhy\tevidence\tresult");
  assert.equal(text.length, 3);
  assert.match(text[1], /'=SUM\(A1\)/);
  assert.match(text[1], /because tabs/);
  assert.match(text[1], /line break/);
});

test("roleAgents honours list order and the name map", () => {
  const models = readModels(join(mkdtempSync(join(tmpdir(), "pstack-m-")), "x.json"));
  models.roles = {
    "feature, refactoring": "p/c",
    "arena runners": ["p/a", "p/b"],
    "arena cross-judge pool": ["p/j"],
    "interrogate reviewers": ["p/i"],
    "judgment and prose": "p/jp",
  };
  const agents = roleAgents(manifest, models);
  const names = agents.map((a) => a.name);
  assert.deepEqual(names, [
    "poteto-agent",
    "pstack-agent-arena-1",
    "pstack-agent-arena-2",
    "pstack-agent-judge",
    "pstack-agent-interrogate-1",
    "pstack-agent-judgment",
  ]);
});
