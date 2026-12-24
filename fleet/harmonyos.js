// HarmonyOS / ArkTS capability layer.
//
// LLM training data on ArkTS (Huawei's customized, statically-typed TypeScript)
// is thin, so HarmonyOS apps need the official rule pack + the LSP-backed
// `deveco-mcp` + the official hmos skills to stop the model from writing
// TypeScript that ArkTS rejects. This module detects a HarmonyOS project and
// turns those into the same config surfaces nq.fleet already wires: skills
// paths, instructions, MCP servers, and a system-prompt block.
//
// Detection gates everything: a general (non-HarmonyOS) repo gets none of it.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const HARMONYOS_MCP_SERVER = "deveco-mcp";
export const HARMONYOS_KNOWLEDGE_MCP = "harmonyos_developer_knowledge";
export const HARMONYOS_KNOWLEDGE_URL =
  "https://connect-api.cloud.huawei.com/api/developerknowledge/mcp";

const SKIP_DIRS = new Set(["node_modules", "oh_modules", "build", "dist"]);

export function harmonySkillsPath(root) {
  return join(root, "fleet", "harmonyos", "skills");
}

export function harmonyRulesPaths(root) {
  return [
    join(root, "fleet", "harmonyos", "rules", "ArkTS_Rules.md"),
    join(root, "fleet", "harmonyos", "rules", "arkts-codegen-rules.md"),
  ];
}

// A project-level build-profile.json5 declares an `app` block; a module-level
// one (entry/build-profile.json5) declares apiType/buildOption instead. Checking
// for `app` keeps the walk from stopping on a module directory.
function isHarmonyProjectRoot(dir) {
  const profile = join(dir, "build-profile.json5");
  if (!existsSync(profile)) return false;
  try {
    const text = readFileSync(profile, "utf8");
    return /(?:^|[\s{,])app\s*:/.test(text) || /"app"\s*:/.test(text);
  } catch {
    return false;
  }
}

// Walk up from `startDir` to the nearest HarmonyOS project root.
export function detectHarmonyProject(startDir) {
  if (!startDir) return null;
  let dir = resolve(String(startDir));
  for (;;) {
    if (isHarmonyProjectRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function childHarmonyProjects(dir) {
  const out = [];
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    const child = join(dir, entry.name);
    if (isHarmonyProjectRoot(child)) {
      out.push(child);
      continue;
    }
    // One more level: workspace roots nest projects (watchface/niuma-box,
    // finance/ipo-pulse).
    let grandchildren = [];
    try {
      grandchildren = readdirSync(child, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const g of grandchildren) {
      if (!g.isDirectory() || g.name.startsWith(".") || SKIP_DIRS.has(g.name)) continue;
      const grand = join(child, g.name);
      if (isHarmonyProjectRoot(grand)) out.push(grand);
    }
  }
  return out;
}

// What the current directory means for HarmonyOS:
//   null                     → not a HarmonyOS workspace/project (general repo)
//   { kind: "project", ... } → one HarmonyOS project root
//   { kind: "workspace", ... } → several HarmonyOS projects under this directory
export function detectHarmonyContext(startDir) {
  const direct = detectHarmonyProject(startDir);
  if (direct) return { kind: "project", projectRoot: direct, projects: [direct] };
  if (!startDir) return null;
  const projects = childHarmonyProjects(resolve(String(startDir)));
  if (projects.length === 0) return null;
  if (projects.length === 1) return { kind: "project", projectRoot: projects[0], projects };
  return { kind: "workspace", projectRoot: null, projects };
}

export function harmonyMcpConfig(projectRoot) {
  return {
    [HARMONYOS_MCP_SERVER]: {
      type: "local",
      command: ["devecocli", "serve", "mcp"],
      environment: { PROJECT_PATH: projectRoot },
      enabled: true,
    },
    [HARMONYOS_KNOWLEDGE_MCP]: {
      type: "remote",
      url: HARMONYOS_KNOWLEDGE_URL,
      enabled: true,
    },
  };
}

// Mutate the opencode config in place. Returns the detected context (or null)
// so the caller can reuse it for the system-prompt block.
export function applyHarmonyConfig(cfg, root, context) {
  if (!context) return null;

  cfg.skills = cfg.skills ?? {};
  const paths = new Set(cfg.skills.paths ?? []);
  paths.add(harmonySkillsPath(root));
  cfg.skills.paths = [...paths];

  const instructions = Array.isArray(cfg.instructions)
    ? [...cfg.instructions]
    : cfg.instructions
      ? [cfg.instructions]
      : [];
  for (const rulePath of harmonyRulesPaths(root)) {
    if (!instructions.includes(rulePath)) instructions.push(rulePath);
  }
  cfg.instructions = instructions;

  // The MCP is per-project (PROJECT_PATH must be the project root the ArkTS
  // language server indexes). In a multi-project workspace there is no single
  // root, so only rules + skills are injected there.
  if (context.kind === "project") {
    cfg.mcp = cfg.mcp ?? {};
    for (const [name, server] of Object.entries(harmonyMcpConfig(context.projectRoot))) {
      if (!(name in cfg.mcp)) cfg.mcp[name] = server; // the user's own server wins
    }
  }
  return context;
}

// System-prompt block: ArkTS intent + tool usage + fleet dispatch hints. Only
// pushed when a HarmonyOS project/workspace is detected.
export function harmonyBlock(context, root) {
  if (!context) return "";
  const rules = harmonyRulesPaths(root)
    .map((p) => `\`${p}\``)
    .join("、");
  const where =
    context.kind === "project"
      ? `当前是 HarmonyOS ArkTS 工程（根：${context.projectRoot}）。`
      : `当前工作区有多个 HarmonyOS ArkTS 工程：${context.projects.join("、")}。`;
  return [
    "<harmonyos-arkts>",
    where,
    "ArkTS 是华为定制的静态类型 TypeScript 方言，LLM 语料少，凭记忆写会错。写/改 .ets 前按下面做：",
    `- 规则：${rules}（已作为 instructions 注入；冲突时以规则为准）。`,
    "- 验证：MCP `deveco-mcp` 的 `check` 工具（ArkTS/C++ 静态诊断），或 `devecocli check arkts`（改完一轮再跑）、`devecocli check lint`（Code Linter）、`devecocli build`。",
    "- 查文档：MCP `harmonyos_developer_knowledge`（`searchDocuments` / `getDocumentsById`）。",
    "- Skills：写 .ets 前读 `hmos-arkui-develop-skill`；语法/构建用 `hmos-arkts-syntax-checker`；废弃 API 用 `hmos-arkts-deprecated-interface-checker`；ArkTS 语言规则检索用 `hmos-arkts-knowledge-retriever`；lint 用 `deveco-studio-codelinter`；自动修 bug 用 `deveco-autobugfix`；CLI 用法用 `deveco-cli`。",
    "- 派发：ArkTS 编码/修 bug/交付 → fleet-luban；ArkUI 页面/组件/视觉 → fleet-huashi 或 fleet-tingtingyuli；文档/规格 → fleet-moke；代码审查 → fleet-maotouying 或 fleet-zhuomuniao。",
    "</harmonyos-arkts>",
  ].join("\n");
}
