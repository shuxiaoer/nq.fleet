import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import manifest from "../manifest.json" with { type: "json" };
import { parseLoopArgs, commandTemplate } from "../src/commands.js";

const root = process.cwd();

test("manifest counts match the port contract", () => {
  assert.equal(manifest.counts.skills, 60);
  assert.equal(manifest.counts.principles, 24);
  assert.equal(manifest.counts.playbooks, 22);
  assert.equal(manifest.counts.agents, 2);
  assert.equal(manifest.counts.guide, 11);
  assert.equal(manifest.skillsAuto.length, 1);
  assert.equal(manifest.skillsAuto[0], "setup-pstack");
});

test("every command points at a file that exists", () => {
  for (const command of manifest.commands) {
    if (command.kind === "extra") continue;
    assert.ok(existsSync(join(root, command.path)), `${command.name}: ${command.path}`);
  }
});

test("command names are unique and commands never collide with agent names", () => {
  const names = manifest.commands.map((command) => command.name);
  assert.equal(new Set(names).size, names.length);
  const agents = new Set(manifest.agents.map((agent) => agent.name));
  for (const name of names) assert.ok(!agents.has(name), `command ${name} collides with an agent`);
});

test("every role that can name a single model maps to an agent name", () => {
  for (const role of ["feature, refactoring", "bug-fix", "perf-issue", "hillclimb", "judgment and prose", "swarm workers"]) {
    assert.ok(manifest.roleAgents[role], `missing agent for ${role}`);
  }
});

test("generated templates attach the skill or playbook by absolute path", () => {
  const skill = manifest.commands.find((c) => c.name === "arena");
  assert.match(commandTemplate(skill, root), /^@.*skills\/arena\/SKILL\.md/);
  assert.match(commandTemplate(skill, root), /\$ARGUMENTS/);
  const playbook = manifest.commands.find((c) => c.name === "pstack-bug-fix");
  assert.match(commandTemplate(playbook, root), /^Follow this playbook's steps/);
  assert.match(commandTemplate(playbook, root), /@.*playbooks\/bug-fix\.md/);
});

test("parseLoopArgs reads --max, --until, and leaves the goal", () => {
  assert.deepEqual(parseLoopArgs("--max 3 --until DONE land the thing"), {
    max: 3,
    until: "DONE",
    goal: "land the thing",
  });
  assert.deepEqual(parseLoopArgs('--until "all merged" ship it'), {
    max: 20,
    until: "all merged",
    goal: "ship it",
  });
  assert.equal(parseLoopArgs("").goal, "");
  assert.equal(parseLoopArgs("--max 9999 x").max, 200);
});
