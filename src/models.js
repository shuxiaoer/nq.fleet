import { existsSync, readFileSync } from "node:fs";
import { modelsPath } from "./paths.js";

// pstack-models.json is written by /setup-pstack. Shape:
//   { "budget": "large", "roles": { "<role>": "provider/model" | ["a","b"] } }
// A missing value, "inherit-parent", or "auto" means: no dedicated agent, run on
// the parent's model.

export const INHERIT = new Set(["inherit-parent", "auto"]);

export function readModels(file = modelsPath()) {
  if (!existsSync(file)) return { file, exists: false, budget: null, roles: {} };
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    const roles = {};
    for (const [role, value] of Object.entries(parsed.roles ?? {})) {
      const list = Array.isArray(value) ? value : [value];
      const cleaned = list
        .filter((item) => typeof item === "string" && item.trim())
        .map((item) => item.trim())
        .filter((item) => !INHERIT.has(item));
      if (cleaned.length) roles[role] = Array.isArray(value) ? cleaned : cleaned[0];
    }
    return { file, exists: true, budget: parsed.budget ?? null, roles };
  } catch (error) {
    return { file, exists: true, budget: null, roles: {}, error: String(error?.message ?? error) };
  }
}

export function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const LIST_NAMES = {
  "arena runners": (index) => (index === 1 ? "pstack-agent-arena-1" : `pstack-agent-arena-${index}`),
  "arena cross-judge pool": (index) => (index === 1 ? "pstack-agent-judge" : `pstack-agent-judge-${index}`),
  "interrogate reviewers": (index) => `pstack-agent-interrogate-${index}`,
};

// Returns [{ name, role, model, index }]. The base poteto-agent is not included;
// register() adds it with the "feature, refactoring" role.
export function roleAgents(manifest, models = readModels()) {
  const agents = [];
  for (const [role, value] of Object.entries(models.roles)) {
    if (!manifest.roles.includes(role)) continue;
    if (Array.isArray(value)) {
      const namer = LIST_NAMES[role] ?? ((i) => `pstack-${slug(role)}-${i}`);
      value.forEach((model, i) => agents.push({ name: namer(i + 1), role, model, index: i + 1 }));
    } else {
      const name = manifest.roleAgents?.[role] ?? `pstack-${slug(role)}`;
      agents.push({ name, role, model: value, index: null });
    }
  }
  return agents;
}

export function modelFor(models, role) {
  const value = models.roles?.[role];
  if (!value) return null;
  return Array.isArray(value) ? value[0] : value;
}
