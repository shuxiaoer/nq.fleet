// nq.fleet native skill layer — loads fleet/skills/<name>/SKILL.md at runtime.
//
// pstack vendor is the verbatim upstream snapshot (never edit; refresh overwrites).
// nq.fleet's own methodology skills (ste100, diagram, html-explain, explainer-video)
// live under fleet/skills/ and are registered here, outside the deterministic build,
// so manifest.json and the check counts gate stay untouched.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { splitFrontmatter } from "../adapters/frontmatter.mjs";
import { atPath } from "../src/paths.js";

function oneLine(s) {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}

function firstSentence(text, max = 110) {
  const clean = oneLine(text);
  const m = /^(.+?[.!?])(\s|$)/.exec(clean);
  const s = m ? m[1] : clean;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

// Read fleet/skills/*/SKILL.md and return opencode commands keyed by skill name.
// Same template shape as a pstack skill command: "@<abs path>\n\n$ARGUMENTS".
export function buildFleetSkillsCommands(root) {
  const dir = join(root, "fleet", "skills");
  const commands = {};
  if (!existsSync(dir)) return commands;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillFile = join(dir, entry.name, "SKILL.md");
    if (!existsSync(skillFile)) continue;
    let data;
    try {
      ({ data } = splitFrontmatter(readFileSync(skillFile, "utf8")));
    } catch {
      continue;
    }
    const name = String(data.name ?? entry.name).trim();
    const description = firstSentence(data.description ?? "");
    if (!description) continue;
    commands[name] = {
      description,
      template: `${atPath(skillFile)}\n\n$ARGUMENTS`,
    };
  }
  return commands;
}

// Directory opencode should add to cfg.skills.paths so the skills are loadable.
export function fleetSkillsPath(root) {
  return join(root, "fleet", "skills");
}
