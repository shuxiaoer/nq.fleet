import test from "node:test";
import assert from "node:assert/strict";
import { buildFleetSkillsCommands, fleetSkillsPath } from "../src/fleetSkills.js";
import { packageRoot } from "../src/paths.js";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = packageRoot();

test("fleetSkillsPath points at fleet/skills", () => {
  assert.equal(fleetSkillsPath(root), join(root, "fleet", "skills"));
  assert.ok(existsSync(fleetSkillsPath(root)), "fleet/skills dir must exist");
});

test("buildFleetSkillsCommands registers ste100 with @path template", () => {
  const cmds = buildFleetSkillsCommands(root);
  assert.ok("ste100" in cmds, "ste100 command must be registered");
  assert.equal(cmds.ste100.template, `@${join(root, "fleet", "skills", "ste100", "SKILL.md")}\n\n$ARGUMENTS`);
  assert.ok(cmds.ste100.description.length > 0, "ste100 must have a description");
});

test("buildFleetSkillsCommands does not collide with pstack commands", () => {
  const cmds = buildFleetSkillsCommands(root);
  for (const name of Object.keys(cmds)) {
    assert.ok(!/^[a-z].*$/.test(name) || name === "ste100", `unexpected native skill ${name}`);
  }
});
