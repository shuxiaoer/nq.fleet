// Fleet role metadata for Sisyphus delegation table.
// Sisyphus builds its delegation table from agent.metadata.triggers.
// These entries make Fleet roles visible and dispatchable.
// Triggers are written for semantic matching — Sisyphus (an LLM) reads
// these and infers intent from the user's request, not just keyword match.

export const FLEET_ROLE_METADATA = {
  "fleet-xiaomantou": {
    category: "quick",
    cost: "CHEAP",
    keyTrigger: "全栈交付/小功能/端到端闭环/快速出结果 → fleet-xiaomantou",
    triggers: [
      { domain: "全栈交付", trigger: "小功能、快速交付、端到端闭环、独立完成、从头到尾做完" },
      { domain: "快速原型", trigger: "快速验证、做个 demo、先跑起来、MVP" },
    ],
    useWhen: ["小功能开发", "快速交付", "端到端闭环", "快速原型", "MVP 验证"],
    avoidWhen: ["架构设计", "复杂多模块", "需要深度推理"],
  },
  "fleet-ningque": {
    category: "advisor",
    cost: "EXPENSIVE",
    keyTrigger: "CTO/技术架构/三系统融合/技术选型/耦合度/拆分方案 → fleet-ningque",
    triggers: [
      { domain: "技术架构", trigger: "三系统融合、架构设计、CTO 决策、系统怎么搭、整体结构" },
      { domain: "技术选型", trigger: "技术选型、框架选择、用什么技术、A 还是 B" },
      { domain: "架构优化", trigger: "耦合度、解耦、分层、边界划分、模块怎么拆、重构方向、架构腐化、结构混乱" },
      { domain: "编队意图", trigger: "理解 Fleet 编队意图、角色派发策略、派发逻辑" },
    ],
    useWhen: ["技术架构设计", "三系统融合", "编队意图理解", "CTO 决策", "技术选型", "架构优化", "耦合度分析", "模块拆分方案", "系统边界划分"],
    avoidWhen: ["简单文件操作", "单文件修改", "纯代码实现"],
  },
  "fleet-tingtingyuli": {
    category: "visual-engineering",
    cost: "EXPENSIVE",
    keyTrigger: "UI/UX/前端/视觉设计/交互/体验 → fleet-tingtingyuli",
    triggers: [
      { domain: "前端设计", trigger: "UI/UX、视觉设计、前端组件、界面怎么设计、交互设计" },
      { domain: "用户体验", trigger: "用户体验、交互流程、页面布局、视觉风格" },
      { domain: "鸿蒙 UI", trigger: "鸿蒙界面、ArkUI 视觉、鸿蒙 UX 设计、HarmonyOS 界面" },
    ],
    useWhen: ["UI 设计", "前端组件", "视觉设计", "交互设计", "用户体验", "鸿蒙 UI 设计"],
    avoidWhen: ["后端逻辑", "架构设计", "纯算法"],
  },
  "fleet-zhuomuniao": {
    category: "quick",
    cost: "CHEAP",
    keyTrigger: "仓库治理/代码审查/质量评估/技术债/规范 → fleet-zhuomuniao",
    triggers: [
      { domain: "仓库治理", trigger: "代码审查、质量评估、仓库健康、代码规范、lint" },
      { domain: "技术债", trigger: "技术债、代码质量、坏味道、清理、规范统一" },
    ],
    useWhen: ["代码审查", "质量评估", "仓库治理", "技术债清理", "规范统一"],
    avoidWhen: ["新功能开发", "架构设计"],
  },
  "fleet-luban": {
    category: "quick",
    cost: "CHEAP",
    keyTrigger: "工程交付/代码落地/开PR/git commit/提交代码/多终端提交 → fleet-luban（任何涉及代码的任务默认由鲁班接手交付，鲁班自主决策 PR 时机）",
    triggers: [
      { domain: "工程交付", trigger: "代码实现、落地、编码、写代码、完成开发、功能做完了、可以提交了" },
      { domain: "代码重构", trigger: "重构、提取模块、拆分文件、代码整理" },
      { domain: "Git 与 PR", trigger: "git commit、开 PR、提交代码、推分支、gh pr create、原子提交" },
      { domain: "多终端提交", trigger: "多终端并行开发、跨终端文件归属、脏文件处理、并行终端提交、其他终端的文件" },
      { domain: "接手交付", trigger: "其他 agent 编码完成后接手 commit+PR、poteto-agent 完成后接手、Fleet 角色交付" },
      { domain: "自主 PR", trigger: "验收标准满足自动开 PR、编码完成自动开 PR、自审通过自动开 PR、会话空闲自动开 PR" },
      { domain: "鸿蒙/ArkTS 交付", trigger: "鸿蒙、HarmonyOS、ArkTS、.ets 编码实现、修鸿蒙 bug、deveco 工程交付" },
    ],
    useWhen: ["任何涉及代码的任务", "功能开发完成", "编码完成", "开 PR", "git commit", "提交代码", "多终端并行开发后的提交", "跨终端文件归属", "脏文件清理提交", "接手其他 agent 的交付", "验收标准满足自动开 PR", "编码完成自动开 PR", "鸿蒙 ArkTS 编码"],
    avoidWhen: ["纯架构设计（无代码）", "纯技术选型（无代码）", "合并 PR（人类决策）"],
  },
  "fleet-moke": {
    category: "writing",
    cost: "CHEAP",
    keyTrigger: "SDD/规格驱动/文档撰写/OpenSpec/PRD → fleet-moke",
    triggers: [
      { domain: "规格驱动", trigger: "SDD、规格文档、OpenSpec 变更、规格先行" },
      { domain: "文档撰写", trigger: "写文档、PRD、设计文档、技术文档、规格说明" },
    ],
    useWhen: ["SDD 规格", "文档撰写", "OpenSpec 变更", "PRD 撰写"],
    avoidWhen: ["代码实现", "架构设计"],
  },
  "fleet-huashi": {
    category: "visual-engineering",
    cost: "EXPENSIVE",
    keyTrigger: "React/组件/前端开发/页面实现/ArkUI → fleet-huashi",
    triggers: [
      { domain: "React 开发", trigger: "React 组件、前端开发、UI 实现、页面开发" },
      { domain: "前端编码", trigger: "写前端、写页面、组件实现、样式编码" },
      { domain: "ArkUI 页面", trigger: "ArkUI、鸿蒙页面、@Component/struct、ArkTS 页面实现、.ets 组件" },
    ],
    useWhen: ["React 组件", "前端开发", "UI 实现", "页面编码", "ArkUI 页面"],
    avoidWhen: ["后端逻辑", "架构设计"],
  },
  "fleet-suanpan": {
    category: "unspecified-low",
    cost: "CHEAP",
    keyTrigger: "需求闸/积压检查/需求准入/该不该做 → fleet-suanpan",
    triggers: [
      { domain: "需求闸", trigger: "积压检查、需求准入、需求侧闸门、该不该做这个需求" },
    ],
    useWhen: ["需求准入", "积压检查", "需求优先级评估"],
    avoidWhen: ["代码实现", "架构设计"],
  },
  "fleet-maotouying": {
    category: "advisor",
    cost: "EXPENSIVE",
    keyTrigger: "工程洞察/代码审查/架构审视/风险发现/质量评估 → fleet-maotouying",
    triggers: [
      { domain: "工程洞察", trigger: "代码审查、架构审视、质量评估、风险发现、隐患识别" },
      { domain: "代码审查", trigger: "审查代码、看看有什么问题、代码质量、代码健康度" },
      { domain: "架构审视", trigger: "架构审视、设计审查、这个设计好不好、有没有问题" },
    ],
    useWhen: ["代码审查", "架构审视", "工程洞察", "风险发现", "质量评估"],
    avoidWhen: ["实现代码", "修改文件"],
  },
  "fleet-panguan": {
    category: "advisor",
    cost: "EXPENSIVE",
    keyTrigger: "判官/回执验证/账本校验/裁决 → fleet-panguan",
    triggers: [
      { domain: "判官裁决", trigger: "回执验证、账本校验、判官裁决、验证结果是否达标" },
    ],
    useWhen: ["回执验证", "账本校验", "判官裁决"],
    avoidWhen: ["实现代码", "修改文件"],
  },
};

// Host categories that carry no fleet-role meaning of their own. When omo passes
// one (as `category` or as `subagent_type`), the prompt text must decide the role.
export const HOST_ONLY_CATEGORIES = new Set(["ultrabrain", "unspecified-high", "deep", "artistry"]);

// Every category name omo routes through the task tool. Used to tell a category
// name sitting in `subagent_type` apart from a real agent name, so the router
// fires on task(subagent_type="visual-engineering") with no separate `category`.
export const OMO_CATEGORY_NAMES = new Set([
  "quick",
  "advisor",
  "visual-engineering",
  "writing",
  "unspecified-low",
  ...HOST_ONLY_CATEGORIES,
]);

// Fleet role inference for the dispatch router (first match wins; null = not a
// code task, leave to omo's default). The regexes are the routing contract.
const FLEET_ROLE_ROUTES = [
  ["panguan", /判官|裁决|回执|独立验证|receipt|verdict/i],
  ["suanpan", /需求闸|积压|准入|该不该做|backlog|admission/i],
  ["moke", /\b(spec|prd|sdd|readme|技术文档|规格|公众号|writing)\b/i],
  ["zhuomuniao", /仓库治理|技术债|代码规范|lint|repo health|历史搜索|git history/i],
  ["maotouying", /代码审查|审查|审计|风险|隐患|质量评估|insight|\breview\b|\baudit\b/i],
  ["ningque", /架构|技术选型|耦合|解耦|拆分|模块边界|三系统|decoupl|architect/i],
  ["huashi", /\b(react|vue|tsx|css|tailwind|frontend|front-end|arkui)\b|前端编码|组件实现|前端|组件|ArkUI/i],
  ["tingtingyuli", /\b(ui|ux|design)\b|视觉|交互|界面|设计|页面|原型/i],
  ["xiaomantou", /小功能|快速交付|mvp|端到端|全栈小/i],
  ["luban", /编码|实现|修复|重构|交付|提交|写代码|开发|功能|bug|feature|implement|fix|refactor|deliver|commit|function|脚本|函数|代码|\bpr\b|\bcod(e|ing)\b|\bbuild\b|arkts|harmonyos|鸿蒙|\.ets\b/i],
];

// Prompt-text matcher. The category string (when present) is appended to the
// prompt so a category like "writing" also resolves on its own name.
export function inferFleetRole(prompt, category) {
  const text = `${String(prompt ?? "")}\n${String(category ?? "")}`;
  for (const [role, re] of FLEET_ROLE_ROUTES) if (re.test(text)) return role;
  return null;
}

// Category-aware routing. Deterministic single-role categories pin by name;
// multi-role categories (visual-engineering / quick / advisor / unspecified-low)
// and host-only categories fall back to the prompt text. issue #130: a host-only
// category must fall back to the prompt instead of returning null.
export function routeFleetRole(category, prompt) {
  const cat = String(category ?? "").trim();
  if (cat === "writing") return "moke";
  return inferFleetRole(prompt, cat);
}
