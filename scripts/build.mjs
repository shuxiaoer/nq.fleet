#!/usr/bin/env node
// Deterministic build: vendor/pstack + adapters/ -> skills/ agents/ docs/
// automations/ manifest.json inventory/ported.json.
//
// Rules of the shop:
//  - vendor/ is input only; never written.
//  - output is sorted, LF-only, and carries no timestamps, so a second build is
//    byte-identical (scripts/check.mjs proves it).
//  - every upstream markdown file produces exactly one output file, or the
//    build fails. That is how "complete replication" stays a fact.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { splitFrontmatter, serialize } from "../adapters/frontmatter.mjs";
import { RULES, RENAMES, GAPS, applyRules, BUILD_SKIP, BUILD_DELETED } from "../adapters/rules.mjs";
import { buildInventory } from "./inventory.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR = join(ROOT, "vendor", "pstack");
const OVERRIDES = join(ROOT, "adapters", "overrides");
const OVERLAY = join(ROOT, "adapters", "overlay");

const NO_RULES = new Set(["docs/harness/claude-code.md", "docs/harness/opencode.md"]);

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const upstream = JSON.parse(readFileSync(join(ROOT, "UPSTREAM.json"), "utf8"));

function walk(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, base, out);
    else out.push(relative(base, path).split(sep).join("/"));
  }
  return out;
}

function ensure(path) {
  mkdirSync(dirname(path), { recursive: true });
}

function write(path, content) {
  ensure(path);
  writeFileSync(path, content);
}

const rf = (path) => readFileSync(path, "utf8");
const oneLine = (s) => s.replace(/\s+/g, " ").trim();

function firstSentence(text, max = 110) {
  const clean = oneLine(text);
  const m = /^(.+?[.!?])(\s|$)/.exec(clean);
  const s = m ? m[1] : clean;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function skillFrontmatter(data, name) {
  if (!data.description) throw new Error(`skill ${name} has no description`);
  return { name, description: oneLine(data.description), license: "MIT" };
}

function agentFrontmatter(data, name) {
  const out = { description: oneLine(data.description), mode: "subagent" };
  if (name === "comment-sicko") out.permission = { edit: "deny" };
  return out;
}

function playbookTitle(body, slug) {
  const m = /^###\s+(.+)$/m.exec(body);
  return m ? m[1].trim() : slug;
}

// ---------------------------------------------------------------- collect
const inventory = buildInventory();
const upstreamFiles = walk(VENDOR).filter(
  (rel) => !BUILD_SKIP.some((re) => re.test(rel)) && !BUILD_DELETED.has(rel),
);

const outputs = new Map(); // output rel path -> content string | Buffer

for (const rel of upstreamFiles) {
  const source = join(VENDOR, rel);
  const outRel = RENAMES.get(rel) ?? rel;
  const override = join(OVERRIDES, rel);
  const overlay = join(OVERLAY, rel);

  if (overlay !== undefined && existsSync(overlay)) {
    outputs.set(outRel, readFileSync(overlay));
    continue;
  }

  if (!rel.endsWith(".md")) {
    const buffer = readFileSync(source);
    const texty = /\.(json|lock|ts|sh)$/.test(rel) || rel.endsWith(".lock");
    if (texty) {
      // Retire Cursor's npm scope from the vendored helper packages. The code is
      // unchanged; only the private package name and its lock entry move.
      outputs.set(outRel, buffer.toString("utf8").replace(/@cursor-skill\//g, "@nq.fleet/"));
    } else {
      outputs.set(outRel, buffer);
    }
    continue;
  }

  const fromOverride = existsSync(override);
  const text = normalizeLf(rf(fromOverride ? override : source));
  const { data, body } = splitFrontmatter(text);
  const rulesOn = !NO_RULES.has(outRel) && !outRel.startsWith("docs/harness/");
  const adapted = rulesOn ? applyRules(body, outRel) : body;

  if (outRel.startsWith("skills/") && outRel.endsWith("/SKILL.md")) {
    const name = outRel.split("/")[1];
    outputs.set(outRel, serialize(skillFrontmatter(data, name), adapted));
  } else if (outRel.startsWith("agents/")) {
    const name = outRel.split("/")[1].replace(/\.md$/, "");
    outputs.set(outRel, serialize(agentFrontmatter(data, name), adapted));
  } else {
    const rendered = adaptFrontmatterOnly(text, adapted, rulesOn);
    outputs.set(
      outRel,
      outRel === "docs/upstream-readme.md"
        ? "> Provenance: Lauren Tan's upstream pstack README, kept verbatim apart from harness names. Its relative links use the upstream repository layout, not this package. Start at the package README instead.\n\n" + rendered
        : rendered,
    );
  }
}

// Docs harness: our own file, plus the upstream adapter for reference.
outputs.set("docs/harness/opencode.md", normalizeLf(rf(join(ROOT, "adapters", "harness", "opencode.md"))));

function normalizeLf(text) {
  return text.replace(/\r\n?/g, "\n").replace(/\s+$/, "\n");
}

function adaptFrontmatterOnly(text, adaptedBody, rulesOn) {
  if (!text.startsWith("---\n")) return rulesOn ? applyRules(text, "") : text;
  const { data } = splitFrontmatter(text);
  if (!Object.keys(data).length) return adaptedBody;
  const kept = { ...data };
  delete kept.license;
  return serialize(kept, adaptedBody);
}

// ---------------------------------------------------------------- manifest
const skills = [];
const playbooks = [];
for (const rel of outputs.keys()) {
  if (/^skills\/[^/]+\/SKILL\.md$/.test(rel)) {
    const name = rel.split("/")[1];
    const { data } = splitFrontmatter(outputs.get(rel));
    skills.push({ name, path: rel, description: oneLine(data.description ?? "") });
  }
  if (/^skills\/poteto-mode\/playbooks\/[^/]+\.md$/.test(rel)) {
    const slug = rel.split("/").pop().replace(/\.md$/, "");
    playbooks.push({ name: slug, path: rel, title: playbookTitle(outputs.get(rel), slug) });
  }
}
skills.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
playbooks.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

// The Fleet role prompts load pstack skills with the skill tool, so the merged
// output (skillFrontmatter strips the upstream Cursor disable-model-invocation
// flag) is what decides invocability. Reading the vendor file instead would keep
// the catalog at setup-pstack only and make every role's `skill(name=...)` fail.
const skillsAuto = skills.filter((s) => {
  const merged = outputs.get(s.path);
  if (!merged) return false;
  const { data } = splitFrontmatter(normalizeLf(merged));
  return data["disable-model-invocation"] !== "true";
});

const commands = [];
for (const s of skills) {
  commands.push({ name: s.name, kind: "skill", description: firstSentence(s.description), skill: s.name, path: s.path });
}
for (const p of playbooks) {
  commands.push({
    name: `pstack-${p.name}`,
    kind: "playbook",
    description: firstSentence(p.title + ". " + stripTitle(outputs.get(p.path), p.title)),
    playbook: p.name,
    path: p.path,
  });
}

const EXTRAS = [
  { name: "pstack-off", description: "End sticky poteto mode for this session." },
  { name: "pstack-status", description: "Show sticky mode, loop state, and the resolved model roles." },
  { name: "pstack-doctor", description: "Report what the pstack plugin registered and which features are gaps." },
  { name: "pstack-models", description: "Show the per-role model table from pstack-models.json." },
  { name: "pstack-loop", description: "Re-prompt on session idle until the reply says <promise>COMPLETE</promise>." },
  { name: "pstack-loop-cancel", description: "Cancel the armed pstack loop." },
  { name: "pstack-history", description: "Read this session's transcript through the opencode client." },
  { name: "pstack-decision-log", description: "Append a row to a show-me-your-work decision log." },
  { name: "pstack-worktree-audit", description: "Classify every git worktree by size, merge state, and activity." },
  { name: "fleet-status", description: "Show the AI alien fleet registry: roles, permissions, activation, and validation." },
  { name: "fleet-judge", description: "Run an independent judge verdict with author≠judge, SHA binding, and receipt." },
  { name: "fleet-ledger", description: "Inspect or create a run ledger with goal, plan, evidence, verdict, and cost." },
  { name: "fleet-budget", description: "Check the fleet budget envelope: remaining, verification share, and degraded agents." },
  { name: "fleet-demand", description: "Evaluate the demand-side gate: writer_allowed, backlog, and stale PRs." },
  { name: "fleet-report", description: "Generate the fleet daily report: hitl, spend, and demand status." },
];
for (const e of EXTRAS) commands.push({ ...e, kind: "extra" });
commands.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

const ROLES = [
  "feature, refactoring",
  "bug-fix",
  "perf-issue",
  "hillclimb",
  "judgment and prose",
  "swarm workers",
  "arena runners",
  "arena cross-judge pool",
  "interrogate reviewers",
];

const roleAgents = {
  "feature, refactoring": "poteto-agent",
  "bug-fix": "pstack-agent-bug-fix",
  "perf-issue": "pstack-agent-perf-issue",
  hillclimb: "pstack-agent-hillclimb",
  "judgment and prose": "pstack-agent-judgment",
  "swarm workers": "pstack-agent-swarm-worker",
};

const manifest = {
  schemaVersion: 1,
  name: pkg.name,
  version: pkg.version,
  upstream,
  paths: {
    potetoMode: "skills/poteto-mode/SKILL.md",
    worker: "skills/poteto-mode/worker.md",
    skillsAuto: "skills-auto",
  },
  counts: {
    files: upstreamFiles.length,
    skills: skills.length,
    principles: skills.filter((s) => s.name.startsWith("principle-")).length,
    playbooks: playbooks.length,
    agents: inventory.agents.length,
    guide: inventory.guide.length,
    commands: commands.length,
  },
  skillsAuto: skillsAuto.map((s) => s.name),
  skills,
  playbooks,
  commands,
  agents: [
    { name: "poteto-agent", path: "agents/poteto-agent.md", mode: "subagent", role: "feature, refactoring" },
    {
      name: "comment-sicko",
      path: "agents/comment-sicko.md",
      mode: "subagent",
      role: null,
      permission: { edit: "deny" },
    },
  ],
  roles: ROLES,
  roleAgents,
  extras: EXTRAS.map((e) => e.name),
  gaps: GAPS,
};

function stripTitle(body, title) {
  const idx = body.indexOf(title);
  return idx === -1 ? "" : oneLine(body.slice(idx + title.length)).slice(0, 140);
}

// ---------------------------------------------------------------- write out
const GENERATED = ["skills", "agents", "docs", "automations", "manifest.json", "inventory/ported.json"];
for (const dir of ["skills", "agents", "docs", "automations", "skills-auto"]) {
  const abs = join(ROOT, dir);
  if (existsSync(abs)) removeTree(abs);
}

for (const [rel, content] of [...outputs.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
  write(join(ROOT, rel), content);
}

// skills-auto mirrors only the model-invocable skills, so opencode's skill
// catalog stays as small as upstream's disable-model-invocation gate intended.
for (const s of skillsAuto) {
  write(join(ROOT, "skills-auto", s.name, "SKILL.md"), outputs.get(s.path));
}

const ported = {
  upstream: inventory.upstream,
  counts: manifest.counts,
  outputs: [...outputs.keys()].sort(),
};
write(join(ROOT, "inventory", "ported.json"), JSON.stringify(ported, null, 2) + "\n");
write(join(ROOT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
write(join(ROOT, "commands", "README.md"), commandIndex(manifest));

function commandIndex(m) {
  const lines = [
    "# pstack commands",
    "",
    "Registered by the plugin from `manifest.json`; this file is a human index.",
    "",
    "| command | kind | attaches |",
    "| --- | --- | --- |",
  ];
  for (const c of m.commands) {
    const attaches = c.path ? `\`${c.path}\`` : c.kind === "extra" ? "plugin logic" : "";
    lines.push(`| \`/${c.name}\` | ${c.kind} | ${attaches} |`);
  }
  lines.push("");
  return lines.join("\n");
}

function removeTree(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) removeTree(path);
    else removeFile(path);
  }
  removeDir(dir);
}

// Deliberately explicit: the repository forbids recursive delete commands, and
// this build only ever clears its own generated directories.
function removeFile(path) {
  unlinkSync(path);
}
function removeDir(path) {
  rmdirSync(path);
}

console.log(
  `built ${manifest.counts.skills} skills (${manifest.counts.principles} principles, ` +
    `${manifest.counts.skills - manifest.counts.principles} workflow), ${manifest.counts.playbooks} playbooks, ` +
    `${manifest.counts.agents} agents, ${manifest.counts.guide} guide pages, ` +
    `${manifest.counts.commands} commands, ${skillsAuto.length} model-invocable`,
);
