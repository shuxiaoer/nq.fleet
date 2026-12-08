import { readFileSync } from "node:fs";
import { join } from "node:path";
import { splitFrontmatter } from "../adapters/frontmatter.mjs";
import { modelFor, roleAgents } from "./models.js";

export function readBody(root, relPath) {
  const { body } = splitFrontmatter(readFileSync(join(root, relPath), "utf8"));
  return body.trim();
}

// Agents the plugin registers. opencode fixes a subagent's model at
// registration, so a pstack role becomes an agent; one agent carries one model.
export function buildAgents(root, manifest, models, options = {}) {
  const poteto = readBody(root, "agents/poteto-agent.md").replaceAll("<package>", root);
  const sicko = readBody(root, "agents/comment-sicko.md");

  const agents = {
    "poteto-agent": {
      description:
        "pstack delegate for code-writing and helper tasks in a poteto-mode run. Reads worker.md and poteto-mode/SKILL.md before any work.",
      mode: "subagent",
      prompt: poteto,
    },
    "comment-sicko": {
      description: "Read-only comment reviewer. Deletes narration, banners, and commented-out corpses.",
      mode: "subagent",
      permission: { edit: "deny" },
      prompt: sicko,
    },
  };

  const codeRole = modelFor(models, "feature, refactoring");
  if (codeRole) agents["poteto-agent"].model = codeRole;

  // opencode disables task on subagents by default, so a delegate cannot spawn a
  // delegate. pstack's worker rules assume it can. Opt in rather than widen the
  // default permission surface.
  const nested = options.nestedTasks === true;
  if (nested) {
    agents["poteto-agent"].tools = { task: true };
    agents["poteto-agent"].permission = { task: "allow" };
  }

  for (const entry of roleAgents(manifest, models)) {
    const roleLine = [
      "",
      "## Role",
      `You are the pstack \`${entry.role}\` agent${entry.index ? `, entry ${entry.index} of that role's list` : ""}.`,
      "The parent chat spawned you for that role, and your model was chosen for it. Keep the rest of this brief.",
      "",
    ].join("\n");
    agents[entry.name] = {
      description: `pstack ${entry.role} delegate${entry.index ? ` ${entry.index}` : ""}. Same worker rules as poteto-agent.`,
      mode: "subagent",
      model: entry.model,
      prompt: poteto + roleLine,
    };
    // A judge reads and scores; it never edits the work it judges.
    if (entry.name.includes("judge")) agents[entry.name].permission = { edit: "deny" };
    if (nested) {
      agents[entry.name].tools = { task: true };
      agents[entry.name].permission = { ...(agents[entry.name].permission ?? {}), task: "allow" };
    }
  }

  return agents;
}
