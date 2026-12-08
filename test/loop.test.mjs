import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLoop, LOOP_MARKER } from "../src/loop.js";
import { createStore } from "../src/store.js";

function setup({ messages = [], busy = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pstack-loop-"));
  const store = createStore(join(dir, "state.json"));
  const prompts = [];
  const client = {
    session: {
      messages: async () => ({ data: messages }),
      status: async () => ({ data: busy ? { s1: true } : {} }),
      promptAsync: async (payload) => {
        prompts.push(payload);
        return { data: {} };
      },
    },
  };
  let clock = 1_000_000;
  const loop = createLoop({ store, client, directory: dir, now: () => clock, cooldownMs: 8000 });
  return { store, prompts, loop, advance: (ms) => (clock += ms) };
}

const assistant = (text) => ({ info: { role: "assistant" }, parts: [{ type: "text", text }] });

test("arming stores the goal and caps the iteration count", () => {
  const { store, loop } = setup();
  loop.arm("s1", { goal: "land the PR", max: 2, until: "<promise>COMPLETE</promise>" });
  assert.equal(store.loop("s1").goal, "land the PR");
  assert.equal(store.loop("s1").iterations, 0);
});

test("tick re-prompts on the first idle, then respects the cooldown", async () => {
  const { prompts, loop, advance, store } = setup({ messages: [assistant("working on it")] });
  loop.arm("s1", { goal: "goal", max: 3, until: "DONE" });

  advance(1000);
  const first = await loop.tick("s1");
  assert.equal(first.acted, true);
  assert.equal(first.iteration, 1);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0].body.parts[0].text, /^<!-- pstack-loop -->/);
  assert.match(prompts[0].body.parts[0].text, /iteration 1 of 3/);

  assert.equal((await loop.tick("s1")).reason, "cooldown");
  advance(9000);
  await loop.tick("s1");
  assert.equal(prompts.length, 2);
  assert.equal(store.loop("s1").iterations, 2);
});

test("the completion phrase ends the loop", async () => {
  const { prompts, loop, advance, store } = setup({ messages: [assistant("all merged <promise>COMPLETE</promise>")] });
  loop.arm("s1", { goal: "goal", max: 5, until: "<promise>COMPLETE</promise>" });
  advance(9000);
  const result = await loop.tick("s1");
  assert.equal(result.reason, "complete");
  assert.equal(prompts.length, 0);
  assert.equal(store.loop("s1"), null);
});

test("the iteration cap ends the loop", async () => {
  const { prompts, loop, advance, store } = setup({ messages: [assistant("still going")] });
  loop.arm("s1", { goal: "goal", max: 2, until: "DONE" });
  advance(9000);
  await loop.tick("s1");
  advance(9000);
  await loop.tick("s1");
  advance(9000);
  const result = await loop.tick("s1");
  assert.equal(result.reason, "max-iterations");
  assert.equal(prompts.length, 2);
  assert.equal(store.loop("s1"), null);
});

test("a busy session is left alone", async () => {
  const { prompts, loop, advance } = setup({ messages: [assistant("working")], busy: true });
  loop.arm("s1", { goal: "goal", max: 3, until: "DONE" });
  advance(9000);
  assert.equal((await loop.tick("s1")).reason, "busy");
  assert.equal(prompts.length, 0);
});

test("no assistant text yet means no prompt", async () => {
  const { prompts, loop, advance } = setup({ messages: [] });
  loop.arm("s1", { goal: "goal", max: 3, until: "DONE" });
  advance(9000);
  assert.equal((await loop.tick("s1")).reason, "no-assistant-yet");
  assert.equal(prompts.length, 0);
});

test("an empty goal is dropped", async () => {
  const { loop, store, advance } = setup({ messages: [assistant("x")] });
  loop.arm("s1", { goal: "", max: 3, until: "DONE" });
  advance(9000);
  assert.equal((await loop.tick("s1")).reason, "empty-goal");
  assert.equal(store.loop("s1"), null);
});

test("the continuation marker is what chat.message recognises", () => {
  assert.match(LOOP_MARKER, /pstack-loop/);
});
