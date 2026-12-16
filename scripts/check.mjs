#!/usr/bin/env node
// Gates for the port. Exit 1 on the first category with failures, printing every
// failure it found so one run is enough to fix them all.
//
//   parity        every upstream item has a ported artifact
//   cursorisms    no unadapted Cursor construct survived outside a stated gap
//   frontmatter   every generated SKILL.md and agent parses and is valid
//   determinism   a second build is byte-identical
//   counts        the headline numbers match inventory
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { splitFrontmatter } from "../adapters/frontmatter.mjs";
import { ALLOWED_MENTIONS, BUILD_DELETED, BUILD_SKIP, GAPS, RENAMES } from "../adapters/rules.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const fail = (group, message) => failures.push(`${group}: ${message}`);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8"));
const inventory = JSON.parse(readFileSync(join(ROOT, "inventory", "upstream.json"), "utf8"));

// ------------------------------------------------------------------ parity
for (const skill of inventory.skills) {
  if (!existsSync(join(ROOT, "skills", skill, "SKILL.md"))) fail("parity", `skill missing: ${skill}`);
}
for (const playbook of inventory.playbooks) {
  if (!existsSync(join(ROOT, "skills", "poteto-mode", "playbooks", playbook + ".md")))
    fail("parity", `playbook missing: ${playbook}`);
}
for (const agent of inventory.agents) {
  if (!existsSync(join(ROOT, "agents", agent + ".md"))) fail("parity", `agent missing: ${agent}`);
}
for (const page of inventory.guide) {
  const out = page.replace(/^docs\//, "docs/");
  if (!existsSync(join(ROOT, out))) fail("parity", `guide page missing: ${page}`);
}
for (const benny of inventory.bennySkills) {
  if (!existsSync(join(ROOT, "automations", "benny", "skills", benny, "SKILL.md")))
    fail("parity", `benny skill missing: ${benny}`);
}
// Every upstream file must have an output, not just the five catalog kinds.
// This is what catches a dropped reference, template, or worker rules file.
for (const rel of Object.keys(inventory.files)) {
  if (BUILD_SKIP.some((re) => re.test(rel)) || BUILD_DELETED.has(rel)) continue;
  const outRel = RENAMES.get(rel) ?? rel;
  if (!existsSync(join(ROOT, outRel))) fail("parity", `upstream file missing: ${rel} -> ${outRel}`);
}

// -------------------------------------------------------------- frontmatter
const skillReports = walk(join(ROOT, "skills")).filter((p) => p.endsWith("SKILL.md"));
for (const path of skillReports) {
  const rel = relative(ROOT, path).split(sep).join("/");
  const { data } = splitFrontmatter(readFileSync(path, "utf8"));
  const dir = rel.split("/")[1];
  if (data.name !== dir) fail("frontmatter", `${rel}: name "${data.name}" != directory "${dir}"`);
  if (!data.description) fail("frontmatter", `${rel}: missing description`);
  for (const key of Object.keys(data)) {
    if (!["name", "description", "license", "compatibility", "metadata"].includes(key))
      fail("frontmatter", `${rel}: unsupported key "${key}"`);
  }
}
for (const agent of manifest.agents) {
  const { data } = splitFrontmatter(readFileSync(join(ROOT, agent.path), "utf8"));
  if (!data.description) fail("frontmatter", `${agent.path}: missing description`);
  if (data.mode !== "subagent") fail("frontmatter", `${agent.path}: mode must be subagent`);
  for (const key of Object.keys(data)) {
    if (["name", "model", "variant", "description", "mode", "hidden", "color", "steps", "options", "permission", "disable", "temperature", "top_p"].includes(key)) continue;
    fail("frontmatter", `${agent.path}: unsupported key "${key}"`);
  }
}

// -------------------------------------------------------------- cursorisms
const BANNED = [
  [/generalPurpose/, "generalPurpose"],
  [/AskQuestion/, "AskQuestion"],
  [/~\/\.cursor/, "~/.cursor"],
  [/\.cursor-plugin/, ".cursor-plugin"],
  [/\.cursor\/(skills|rules|projects|grid|worktrees|automations|settings|plugins)/, ".cursor/ path"],
  [/\bagent-transcripts\b/, "agent-transcripts"],
  [/\bcontrol-ui\b/, "control-ui"],
  [/\bcontrol-cli\b/, "control-cli"],
  [/api2\.cursor\.sh/, "api2.cursor.sh"],
  [/Cursor cloud agent/, "Cursor cloud agent"],
  [/option\+enter/, "option+enter"],
  [/\bBugbot\b/, "Bugbot"],
  [/\bclaude-opus-/, "claude-opus slug"],
  [/\bclaude-fable-/, "claude-fable slug"],
  [/\bgemini-4-/, "gemini-4 slug"],
  [/\bxhigh\b/, "xhigh effort"],
  [/\bTask\(/, "Task("],
  [/\bCursor Automations\b/, "Cursor Automations"],
  [/`\/deslop`/, "/deslop"],
  [/\bProject workers?\b/i, "Project worker"],
  [/\bcustom mode\b/i, "custom mode"],
];
const SKIP_SCAN = new Set(["docs/harness/claude-code.md", "docs/upstream-readme.md", "docs/harness/opencode.md"]);
const scan = [
  ...walk(join(ROOT, "skills")),
  ...walk(join(ROOT, "agents")),
  ...walk(join(ROOT, "docs")),
  ...walk(join(ROOT, "automations")),
  join(ROOT, "README.md"),
].filter((p) => /\.(md|txt)$/.test(p));

for (const path of scan) {
  const rel = relative(ROOT, path).split(sep).join("/");
  if (SKIP_SCAN.has(rel)) continue;
  const lines = readFileSync(path, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const [re, label] of BANNED) {
      if (!re.test(line)) continue;
      if (ALLOWED_MENTIONS.some((allowed) => allowed.test(line))) continue;
      fail("cursorisms", `${rel}:${i + 1}: ${label} -> ${line.trim().slice(0, 120)}`);
    }
  });
}

// -------------------------------------------------------------- determinism
function hashTree(dir, out = {}) {
  for (const path of walk(dir)) {
    const rel = relative(ROOT, path).split(sep).join("/");
    if (rel.startsWith("vendor/") || rel.startsWith("node_modules/") || rel.startsWith(".git/")) continue;
    out[rel] = createHash("sha256").update(readFileSync(path)).digest("hex");
  }
  return out;
}
const GEN = ["skills", "skills-auto", "agents", "docs", "automations", "commands", "manifest.json", "inventory/ported.json"];
function hashGenerated() {
  const out = {};
  for (const target of GEN) {
    const abs = join(ROOT, target);
    if (!existsSync(abs)) continue;
    if (statSync(abs).isDirectory()) Object.assign(out, hashTree(abs));
    else out[target] = createHash("sha256").update(readFileSync(abs)).digest("hex");
  }
  return out;
}
const before = hashGenerated();
execFileSync(process.execPath, [join(ROOT, "scripts", "build.mjs")], { stdio: "ignore" });
const after = hashGenerated();
for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
  if (before[key] !== after[key]) fail("determinism", `rebuild changed ${key}`);
}

// ------------------------------------------------------------------ counts
const expect = { skills: 60, principles: 24, playbooks: 22, agents: 2, guide: 11 };
for (const [key, value] of Object.entries(expect)) {
  if (manifest.counts[key] !== value) fail("counts", `${key}: ${manifest.counts[key]} != ${value}`);
}
if (inventory.bennySkills.length !== 3) fail("counts", "benny skills: expected 3");
if (manifest.skillsAuto.length !== manifest.counts.skills)
  fail("counts", `model-invocable skills changed: ${manifest.skillsAuto.join(",")}`);
if (manifest.gaps.length !== GAPS.length) fail("counts", "gap list drifted");

// ------------------------------------------------------------- fleet-dispatch
// The tool.execute.before hook must rewrite category-based dispatch (which omo
// forces to Sisyphus-Junior) to the inferred fleet role, and must keep fleet
// agents in the potetoAgentNames set (regression guard for issue #1). Both are
// load-bearing for the fleet dispatch contract; removing either fails the check.
const indexSrc = readFileSync(join(ROOT, "src", "index.js"), "utf8");
if (!indexSrc.includes("routeFleetRole") || !indexSrc.includes("delete args.category")) {
  fail("fleet-dispatch", "src/index.js missing the fleet dispatch router (routeFleetRole + delete args.category)");
}
if (!/potetoAgentNames[\s\S]{0,400}fleetAgents/.test(indexSrc)) {
  fail("fleet-dispatch", "src/index.js potetoAgentNames must include fleetAgents (regression guard for issue #1)");
}
// issue #130: the router must run before the allow-foreign short-circuit. omo
// forces subagent_type="sisyphus-junior" whenever `category` is set, so a
// category call that hits allow-foreign first never reaches a fleet role.
const routeIdx = indexSrc.indexOf("routeFleetRole(");
const foreignIdx = indexSrc.indexOf('guardAction: "allow-foreign"');
if (routeIdx === -1 || foreignIdx === -1 || routeIdx >= foreignIdx) {
  fail("fleet-dispatch", "src/index.js must call routeFleetRole( before the allow-foreign short-circuit (issue #130)");
}
// The Fleet role prompt must be injected into the task prompt, because
// oh-my-openagent's session.create omits `agent` from the body, so the subagent
// would otherwise run as opencode's default agent and lose the role persona
// (fleet-moke's SDD / de-AI craft included). Without this guard, fleet roles
// degrade or stall on large tasks and the regression returns unnoticed.
if (!/name\.startsWith\("fleet-"\)/.test(indexSrc) || !/fleetAgents\[name\]\?\.prompt/.test(indexSrc)) {
  fail("fleet-dispatch", "src/index.js must inject the Fleet role prompt into the task prompt (oh-my-openagent omits agent from session.create)");
}

// ------------------------------------------------------------- fleet-pr
// 鲁班开 PR 前必须解决冲突。merge-watch 只负责提醒 CONFLICTING PR，真正
// "不留冲突 PR" 的约束在鲁班 prompt 里（fleet/agents.js 的 ROLE_SKILLS.luban
// .context）。删掉这条指令，冲突 PR 会静默留在合并队列里等人；用 lint 守住，
// 回归即红。三个标记共同构成这条规则：指令本身 + mergeable 检查 + MERGEABLE 门。
const agentsSrc = readFileSync(join(ROOT, "fleet", "agents.js"), "utf8");
const LUBAN_PR_CONFLICT_MARKERS = [
  [/开 PR 前必须解决冲突/, "conflict-resolution instruction"],
  [/mergeable/, "mergeable check"],
  [/MERGEABLE/, "MERGEABLE gate"],
];
for (const [re, label] of LUBAN_PR_CONFLICT_MARKERS) {
  if (!re.test(agentsSrc))
    fail("fleet-pr", `fleet/agents.js missing ${label} (鲁班 must resolve conflicts before opening PR)`);
}

// ------------------------------------------------------- fleet-no-idle-wait
// 子代理遇权限拒绝必须「报告+跳过+继续」，不空等人类。NO_IDLE_WAIT_BLOCK 是这条
// 规则的注入载体，marker（【权限拒绝处置】）是幂等锚点；删掉注入，编队会在清理类
// 权限拒绝上空转等人。
if (!/export const NO_IDLE_WAIT_BLOCK/.test(agentsSrc)) {
  fail("fleet-no-idle-wait", "fleet/agents.js must export NO_IDLE_WAIT_BLOCK");
}
if (!/NO_IDLE_WAIT_BLOCK/.test(indexSrc) || !/【权限拒绝处置】/.test(indexSrc)) {
  fail("fleet-no-idle-wait", "src/index.js missing the no-idle-wait injection (NO_IDLE_WAIT_BLOCK + 权限拒绝处置 marker)");
}

// -------------------------------------------------------------- article-images
// 公众号 articles must be 图文并茂 and visually distinct: every article needs
// at least one inline body image, and no two articles may share a cover (by file
// or by "No.NN" cover number) or a body image. Guards against the "all drafts
// share one illustration" regression.
const ARTICLE_DIR = join(ROOT, "fleet", "docs", "公众号");
const articleFiles = existsSync(ARTICLE_DIR) ? walk(ARTICLE_DIR).filter((p) => p.endsWith(".md")) : [];
const coverFileSeen = new Map();
const coverNoSeen = new Map();
const bodyFileSeen = new Map();
const baseName = (p) => p.split("/").pop();
const isCoverImg = (im) => /（封面）\s*$/.test(im.alt.trim());
for (const path of articleFiles) {
  const rel = relative(ROOT, path).split(sep).join("/");
  const src = readFileSync(path, "utf8");
  const imgs = [...src.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)].map((m) => ({ alt: m[1], path: m[2] }));
  const cover = imgs.find(isCoverImg);
  const body = imgs.filter((im) => !isCoverImg(im));
  if (cover) {
    const file = baseName(cover.path);
    if (coverFileSeen.has(file)) fail("article-images", `${rel}: cover "${file}" already used by ${coverFileSeen.get(file)} (covers must be distinct)`);
    else coverFileSeen.set(file, rel);
    const no = cover.alt.match(/No\.(\d+)/i);
    if (no) {
      if (coverNoSeen.has(no[1])) fail("article-images", `${rel}: cover No.${no[1]} already used by ${coverNoSeen.get(no[1])} (cover numbers must be distinct)`);
      else coverNoSeen.set(no[1], rel);
    }
  }
  if (body.length === 0) fail("article-images", `${rel}: no body image (图文并茂 requires >=1 inline illustration)`);
  for (const im of body) {
    const file = baseName(im.path);
    if (!bodyFileSeen.has(file)) bodyFileSeen.set(file, []);
    bodyFileSeen.get(file).push(rel);
  }
}
for (const [file, rels] of bodyFileSeen) {
  if (rels.length > 1) fail("article-images", `body image "${file}" shared by ${rels.join(", ")} (illustrations must be distinct per article)`);
}

// ----------------------------------------------------------------- report
if (failures.length) {
  const byGroup = new Map();
  for (const f of failures) {
    const [group] = f.split(":");
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(f);
  }
  for (const [group, list] of byGroup) {
    console.error(`\n${group} (${list.length})`);
    for (const item of list) console.error(`  - ${item}`);
  }
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log(
  `check ok: ${manifest.counts.skills} skills, ${manifest.counts.playbooks} playbooks, ` +
    `${manifest.counts.agents} agents, ${manifest.counts.guide} guide pages, ` +
    `${manifest.counts.commands} commands, deterministic rebuild, zero unadapted cursor-isms`,
);
