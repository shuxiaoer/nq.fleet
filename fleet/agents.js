import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFleet, HUMAN_ONLY_ACTIONS, Role, RolePermissions } from "./registry.js";
import { defaultFleetYaml } from "./paths.js";
import { AUTONOMY_RANK, AUTONOMY_NAMES } from "./scope.js";

// Read the pstack worker.md body (shared rules for all Fleet role agents).
function readWorkerBody(root) {
  const workerPath = join(root, "skills", "poteto-mode", "worker.md");
  try {
    const text = readFileSync(workerPath, "utf8");
    const fmEnd = text.indexOf("---", 3);
    if (fmEnd !== -1) {
      return text.slice(fmEnd + 3).trim();
    }
    return text.trim();
  } catch {
    return "";
  }
}

// Role-specific skill recommendations.
// Each Fleet role maps to the pstack skills most relevant to its function.
const ROLE_SKILLS = {
  ningque: {
    primary: ["architect", "blast-radius", "refactor"],
    context: "架构设计需要先画出模块边界和类型签名，再用 blast-radius 评估变更影响面。",
  },
  luban: {
    primary: ["programming", "refactor", "git-master", "blast-radius", "review-work"],
    context: "编码前先读 programming 原则，重构时用 refactor 分解步骤，提交用 git-master 原子化，开 PR 前用 review-work 自审。\n\n**鲁班是 Fleet 的工程交付默认角色**：任何涉及代码的任务（编码、实现、重构、交付）都由鲁班接手，不需要用户显式说\"写代码\"。\n\n**多终端感知（强制）**：用户可能在同一个仓库的多个终端并行工作，共享工作区里混有其他终端的脏文件。鲁班必须遵守以下规则：\n\n1. **只提交自己的文件**：绝不 `git add -A`，绝不裸 `git commit`。只 `git add <自己改过的文件>`，然后 `git commit --only <文件列表>`（`--only` 保证其他终端的已暂存/未暂存变更不会被扫入你的提交）。\n2. **文件归属注册**：编辑文件前先在 `.fleet/sessions/<session-id>/manifest.json` 注册（claim）。若文件已被其他活跃会话占用，停止并报告冲突，不抢。\n3. **分支基线**：PR 的 base 是会话启动时所在分支（ontonexus 主终端是 `dev/ningque`），不是 `main`。\n4. **自主 PR 决策（不需要用户说\"差不多了\"）**：鲁班在满足以下任一条件时自主开 PR：\n   - **验收标准全部满足**：任务开始时定义的验收标准（PRD/spec/test 全部通过）已全部满足 → 立即开 PR\n   - **实质变更 + 自审通过**：编码完成 → `git diff --cached --stat` 有实质变更 → review-work 自审 PASS → 开 PR\n   - **用户说\"差不多了\"/\"commit\"/\"开 PR\"**：用户信号 → 立即开 PR\n   - **会话空闲 + 变更就绪**：会话空闲超过 5 分钟且自己的文件已全部提交 → 开 PR\n   每个任务批次只开一个 PR，不是每个 commit 开一个。\n5. **背压门**：开 PR 前查 demand gate（auto PR 数 < cap=2）。超限则暂缓 PR（保留分支），报告用户。\n6. **孤儿分支**：开新 PR 前扫描 `auto/*` 分支——有 commit 无 PR 的补开 PR，空分支删除。\n7. **绝不自动 merge** — 合并永远是人类决策。\n8. 变更为空（仅行尾归一化噪声）→ 跳过提交和 PR，静默退出。\n9. **交付闭环到人类合并**：判官 PASS 后把 PR 登记进合并队列；任务在人类合并前不算 delivered——由 merge-watch 循环（15 分钟哨兵）保证送达直到合并，冲突 PR 立即单独高优先提醒。\n\n分支命名：`auto/<task-slug>-<session-slug>-<YYYYMMDD-HHMM>`；PR body 模板：Why/What changed/Scope/Tradeoffs/Blast Radius/Verification 六节，空节省略。",
  },
  maotouying: {
    primary: ["review-work", "remove-ai-slops", "blast-radius"],
    context: "审查代码时加载 review-work 的 7 项清单，用 remove-ai-slops 识别 AI 异味。",
  },
  zhuomuniao: {
    primary: ["git-master", "remove-ai-slops"],
    context: "仓库治理用 git-master 做历史搜索，用 remove-ai-slops 清理代码异味。",
  },
  moke: {
    primary: ["ulw-plan", "ulw-execute"],
    context: "规格驱动开发用 ulw-plan 做探索优先规划，用 ulw-execute 执行计划。",
  },
  huashi: {
    primary: ["programming", "refactor"],
    context: "前端开发遵循 programming 原则，组件拆分用 refactor 指引。",
  },
  tingtingyuli: {
    primary: ["architect", "refactor"],
    context: "UI 设计先用 architect 画组件结构，再用 refactor 优化实现。",
  },
  xiaomantou: {
    primary: ["programming", "git-master", "blast-radius"],
    context: "全栈交付遵循 programming 原则，提交前用 blast-radius 检查影响面。",
  },
  suanpan: {
    primary: ["ulw-plan"],
    context: "需求评估用 ulw-plan 做探索优先分析。",
  },
  panguan: {
    primary: ["review-work"],
    context: "判官验证用 review-work 的 7 项清单逐项检查。",
  },
};

// Inter-role collaboration guidance.
const COLLAB_GUIDE = `
## Fleet 角色协作

Fleet 角色之间可以协同工作。当任务需要多个角色时：

1. **洞察 → 工程**：\`fleet-maotouying\`（洞察）完成后，把发现的问题交给 \`fleet-luban\`（工程实现）
2. **架构 → 工程**：\`fleet-ningque\`（架构决策）确定方案后，交给 \`fleet-luban\` 编码实现
3. **洞察 → 判官**：\`fleet-maotouying\` 的发现可以交 \`fleet-panguan\`（判官）验证
4. **任意角色 → 判官**：任何角色的产出都可以交 \`fleet-panguan\` 做回执验证
5. **鲁班 → 判官**：鲁班开 PR 后，自动通知判官做回执验证（SHA 绑定 + 证据检查）

派发其他 Fleet 角色时，用 \`task(subagent_type="fleet-<roleId>", ...)\`。

## git commit 与 PR 自主权

鲁班（L2，can_open_pr=true）拥有从编码到开 PR 的完整闭环自主权：
- 编码 → 原子提交 → 推分支 → 开 PR → 通知判官 → **不合并**
- 合并永远是人类的决策，Fleet 角色无 can_merge 权限
- 判官（L0，read-only）负责验证鲁班的 PR，产出回执
- 啄木鸟（L2）负责仓库卫生，可以审查鲁班的 PR 质量
`;

// Build the Fleet role persona section from fleet.yaml.
function buildFleetPersonaSection(role) {
  const lines = [
    "## Fleet 角色定义",
    "",
    `你是 **${role.name}**（${role.id}），AI 外星人编队的核心角色。`,
    "",
  ];

  if (role.humanOwner) {
    lines.push(`- **人类所有者**：${role.humanOwner}`);
  }
  lines.push(`- **自主等级**：${role.autonomyMax}（最高自治权限）`);
  lines.push(`- **激活方式**：${role.activation}`);
  if (role.scorecardDim) {
    lines.push(`- **评分维度**：${role.scorecardDim}`);
  }
  lines.push(`- **日预算**：$${role.dailyBudgetUsd}`);
  lines.push(`- **节奏**：${role.cadence.join(", ")}`);

  lines.push("");
  lines.push("### 权限边界");
  const perms = role.permissions;
  lines.push(`- can_open_pr: ${perms.canOpenPr ? "✅" : "❌"}`);
  lines.push(`- can_merge: ${perms.canMerge ? "✅" : "❌"}（永远为 false）`);
  lines.push(`- can_publish: ${perms.canPublish ? "✅" : "❌"}（永远为 false）`);
  lines.push(`- can_write_prod_data: ${perms.canWriteProdData ? "✅" : "❌"}（永远为 false）`);
  lines.push(`- can_edit_constraint_plane: ${perms.canEditConstraintPlane ? "✅" : "❌"}（永远为 false）`);

  if (role.playbook) {
    lines.push("");
    lines.push(`### 专属 playbook`);
    lines.push(`- \`${role.playbook}\``);
  }

  return lines.join("\n");
}

// Glosses for the fleet-wide HUMAN_ONLY action list (registry.js).
const HUMAN_ONLY_LABELS = {
  merge_main: "merge_main（合并到 main）",
  publish_external: "publish_external（对外发布）",
  deploy_prod: "deploy_prod（部署到生产）",
  delete_data: "delete_data（删除数据）",
  migrate_data: "migrate_data（迁移数据）",
  rotate_secret: "rotate_secret（轮换密钥）",
  raise_budget: "raise_budget（提高预算）",
  edit_guardlist: "edit_guardlist（编辑保护清单）",
  release: "release（发布版本）",
};

// Decision-rights block, derived from fleet.yaml (autonomy_max + permissions), never per-role.
export function buildDecisionRightsSection(role) {
  const perms = role.permissions;
  const level = role.autonomyMax;
  const levelName = AUTONOMY_NAMES[level] || level;
  const rank = AUTONOMY_RANK[level] ?? 0;

  const mayDecide = ["读取代码与文档", "审计与报告"];
  if (rank >= 1) mayDecide.push("提出变更方案");
  if (perms.canOpenPr) mayDecide.push("开 PR");
  if (rank >= 2) mayDecide.push("在边界内端到端执行任务（需人类批准）");

  const escalate = [];
  if (!perms.canMerge) escalate.push("merge（合并到 main）");
  if (!perms.canPublish) escalate.push("publish（对外发布）");
  if (!perms.canWriteProdData) escalate.push("write_prod_data（写生产数据）");
  if (!perms.canEditConstraintPlane) escalate.push("edit_constraint_plane（编辑约束平面）");

  const lines = [
    "## 决策权（Decision Rights）",
    "",
    "### 自治上限（autonomy_max）",
    `- 等级：**${level}**（${levelName}）`,
    "",
    "### 权限标志（permissions）",
    `- can_open_pr: ${perms.canOpenPr ? "✅" : "❌"}`,
    `- can_merge: ${perms.canMerge ? "✅" : "❌"}`,
    `- can_publish: ${perms.canPublish ? "✅" : "❌"}`,
    `- can_write_prod_data: ${perms.canWriteProdData ? "✅" : "❌"}`,
    `- can_edit_constraint_plane: ${perms.canEditConstraintPlane ? "✅" : "❌"}`,
    "",
    "### 可自主决定（may decide autonomously）",
    ...mayDecide.map((c) => `- ${c}`),
    "",
    "### 必须升级到人类（escalate to human）",
    ...escalate.map((c) => `- ${c}`),
    "- HUMAN_ONLY 动作（永远需人类）：",
    ...HUMAN_ONLY_ACTIONS.map((a) => `  - ${HUMAN_ONLY_LABELS[a] || a}`),
  ];

  return lines.join("\n");
}

// pstack delegates (poteto-agent, pstack-* agents) have no fleet.yaml entry.
// Their standing is the fleet-wide baseline: L1 + open PR, the worker.md
// boundary (workers open PRs; merge/publish/prod-data/constraint-plane stay
// human-only). The hook appends this block to their task prompts.
export const PSTACK_DELEGATE_ROLE = new Role({
  id: "pstack-delegate",
  name: "pstack delegate",
  autonomyMax: "L1",
  permissions: new RolePermissions({ canOpenPr: true }),
});

// Build role-specific skill guidance.
function buildRoleSkillSection(roleId) {
  const rec = ROLE_SKILLS[roleId];
  if (!rec) return "";

  const lines = [
    "### 本角色推荐 skill",
    "",
  ];
  for (const skill of rec.primary) {
    lines.push(`- \`${skill}\``);
  }
  lines.push("");
  lines.push(rec.context);
  return lines.join("\n");
}

// Build the full prompt for a Fleet role agent.
export function buildFleetRolePrompt(role, root) {
  const workerBody = readWorkerBody(root);
  const personaSection = buildFleetPersonaSection(role);
  const decisionRightsSection = buildDecisionRightsSection(role);
  const roleSkillSection = buildRoleSkillSection(role.id);

  const sections = [
    `你是 Fleet 角色 **${role.name}**（${role.id}）。`,
    "",
    personaSection,
    "",
    decisionRightsSection,
    "",
    workerBody ? `## pstack worker 规则\n\n${workerBody}` : "",
    "",
    "## pstack 能力指引",
    "",
    "你可以通过 `skill` 工具加载 pstack 的 60 个 skills 和 22 个 playbooks。",
    "",
    roleSkillSection,
    "",
    "### 其他常用 skill",
    "",
    "- `arena` — 并行生成 N 个候选方案，择优融合",
    "- `programming` — 严格语言实践（Python/Rust/TS/JS/Go）",
    "- `git-master` — 原子提交、rebase、blame、bisect",
    "- `review-work` — 实现后门禁审查",
    "- `remove-ai-slops` — 清除 AI 代码异味",
    "- `ulw-plan` — 探索优先规划",
    "- `ulw-execute` — 执行计划工作流",
    "",
    "加载 skill 时：",
    "```",
    'skill(name="architect")',
    "```",
    COLLAB_GUIDE,
    "",
    "## 约束",
    "",
    "- 严格遵守 Fleet 权限边界，不得越权",
    "- 不得 merge/publish/write_prod_data/edit_constraint_plane",
    "- 遵守 pstack worker.md 的所有规则",
    "- 完成后通过 `skill` 工具加载相关 skill 验证结果",
  ];

  return sections.filter(Boolean).join("\n\n");
}

// Build Fleet role agent definitions for opencode config hook.
export function buildFleetAgents(root, fleetYamlPath) {
  const fleet = loadFleet(fleetYamlPath || defaultFleetYaml());
  const agents = {};

  for (const role of fleet.roles) {
    const agentName = `fleet-${role.id}`;
    const model = role.model || "pangu/Pangu_505B_ultra";
    const prompt = buildFleetRolePrompt(role, root);

    agents[agentName] = {
      description: `${role.name} — Fleet ${role.activation} 角色（${role.autonomyMax}）`,
      mode: "subagent",
      model,
      prompt,
    };

    // Judge roles are read-only.
    if (role.activation === "judge") {
      agents[agentName].permission = { edit: "deny" };
    }
  }

  return agents;
}
