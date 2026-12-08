#!/usr/bin/env node
// Deterministic inventory of the vendored pstack snapshot.
// Every port artifact is checked against this list, so "complete replication"
// is a test result rather than a claim.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR = join(ROOT, "vendor", "pstack");

export function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

export function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function buildInventory() {
  const files = walk(VENDOR)
    .map((path) => relative(VENDOR, path).split(sep).join("/"))
    .sort();
  const skills = files
    .filter((f) => f.startsWith("skills/") && f.endsWith("/SKILL.md"))
    .map((f) => f.split("/")[1])
    .sort();
  const playbooks = files
    .filter((f) => f.startsWith("skills/poteto-mode/playbooks/") && f.endsWith(".md"))
    .map((f) => f.split("/").pop().replace(/\.md$/, ""))
    .sort();
  const agents = files.filter((f) => f.startsWith("agents/") && f.endsWith(".md"))
    .map((f) => f.split("/").pop().replace(/\.md$/, ""))
    .sort();
  const guide = files.filter((f) => f.startsWith("docs/guide/") && f.endsWith(".md")).sort();
  const bennySkills = files
    .filter((f) => f.startsWith("automations/benny/skills/") && f.endsWith("/SKILL.md"))
    .map((f) => f.split("/")[3])
    .sort();
  const principles = skills.filter((s) => s.startsWith("principle-"));
  return {
    upstream: JSON.parse(readFileSync(join(ROOT, "UPSTREAM.json"), "utf8")),
    fileCount: files.length,
    skills,
    principles,
    playbooks,
    agents,
    guide,
    bennySkills,
    files: Object.fromEntries(files.map((f) => [f, sha256(join(VENDOR, f))])),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const inventory = buildInventory();
  mkdirSync(join(ROOT, "inventory"), { recursive: true });
  writeFileSync(join(ROOT, "inventory", "upstream.json"), JSON.stringify(inventory, null, 2) + "\n");
  console.log(
    `inventory: ${inventory.fileCount} files, ${inventory.skills.length} skills ` +
      `(${inventory.principles.length} principles), ${inventory.playbooks.length} playbooks, ` +
      `${inventory.agents.length} agents, ${inventory.guide.length} guide pages, ` +
      `${inventory.bennySkills.length} benny skills`,
  );
}
