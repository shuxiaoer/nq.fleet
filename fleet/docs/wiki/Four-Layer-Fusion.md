# 四层融合架构设计：oh-my-opencode × 野心 × Fleet × Pstack

> 本文档深度解析 nq.fleet 的四层架构——oh-my-opencode（编排）、Fleet（治理）、
> 野心框架（思考）、Pstack（方法论）——如何各自设计，又如何深度融合。
> 含具体实例、设计决策、权衡分析。
>
> 撰写视角：墨客（结构与叙事）+ 寕缺（架构决策与权衡）+ 鲁班（实现细节与验证）。

---

## 1. 架构概览

### 1.1 四层架构图

```
┌─────────────────────────────────────────────────────────────┐
│  第 1 层：oh-my-opencode（编排层）                            │
│  Sisyphus 读取 fleet/metadata.js 的 delegation table         │
│  按语义匹配任务 → task(subagent_type="fleet-<roleId>")       │
│  派发前注入 fleet-dispatch guard、spin guard、worker rules   │
├─────────────────────────────────────────────────────────────┤
│  第 2 层：Fleet（治理层）                                     │
│  fleet/fleet.yaml：10 角色 + 预算 + 权限 + 自治等级           │
│  fleet/agents.js：role prompt 构建器                         │
│  fleet/metadata.js：delegation triggers                      │
│  fleet/registry.js：YAML 解析 + 校验 + 权限检查              │
│  fleet/skills/ambition/：野心框架 skill                      │
├─────────────────────────────────────────────────────────────┤
│  第 3 层：野心框架（思考层）                                  │
│  Altitude（目标之上的目标）→ Depth（像专家那样）→ Range（组队）│
│  每个野心类型映射到具体 pstack principle/skill               │
│  通过 skill(name="ambition") 动态加载                        │
├─────────────────────────────────────────────────────────────┤
│  第 4 层：Pstack（方法论层）                                  │
│  vendor/pstack/：上游源码（永不修改）                         │
│  adapters/：Cursor→opencode 适配层                           │
│  skills/：构建生成（60 skills + 22 playbooks + 22 principles）│
│  skills/poteto-mode/SKILL.md：总控 skill                     │
│  skills/poteto-mode/worker.md：worker 规则                   │
│  通过 skill(name="poteto-mode") 动态加载                     │
└─────────────────────────────────────────────────────────────┘
```

### 1.2 每层职责

| 层 | 职责 | 核心问题 |
|---|---|---|
| oh-my-opencode | 派发 | 这个任务应该交给谁？ |
| Fleet | 治理 | 这个角色能做什么？能花多少？能自主到什么程度？ |
| 野心 | 思考 | 这个目标对不对？这个方法对不对？这个组队对不对？ |
| Pstack | 方法论 | 这个任务类型的工作流程是什么？有哪些工程原则？怎么验证？ |

### 1.3 设计哲学

**核心原则：每层只做一件事，层与层之间通过动态加载连接，不硬编码。**

- oh-my-opencode 不理解任务内容，只做语义匹配和派发
- Fleet 不硬编码 pstack 内容，只说"加载 poteto-mode"
- 野心框架不替代 pstack 方法论，只提供思考透镜，每个野心类型映射到 pstack 工具
- Pstack 不感知 fleet 治理，只提供方法论
- 上游 pstack 升级时，vendor/ 替换 → skills/ 重新生成 → poteto-mode 自动更新 → fleet 角色加载的就是最新的

---

## 2. oh-my-opencode（编排层）

### 2.1 Sisyphus 的角色

Sisyphus 是 opencode 的编排器。它不执行任务，只做两件事：

1. **读取 delegation table**：从 `fleet/metadata.js` 的 `FLEET_ROLE_METADATA` 读取所有 fleet 角色的触发词
2. **派发**：`task(subagent_type="fleet-<roleId>", prompt="...")`

### 2.2 Delegation Table 设计

`fleet/metadata.js` 定义每个角色的语义触发词：

```javascript
"fleet-luban": {
  category: "quick",
  cost: "CHEAP",
  keyTrigger: "工程交付/代码落地/开PR/git commit/提交代码/多终端提交 → fleet-luban",
  triggers: [
    { domain: "工程交付", trigger: "代码实现、落地、编码、写代码、完成开发、功能做完了、可以提交了" },
    { domain: "代码重构", trigger: "重构、提取模块、拆分文件、代码整理" },
    { domain: "Git 与 PR", trigger: "git commit、开 PR、提交代码、推分支、gh pr create、原子提交" },
    { domain: "多终端提交", trigger: "多终端并行开发、跨终端文件归属、脏文件处理、并行终端提交" },
  ],
  useWhen: ["任何涉及代码的任务", "功能开发完成", "编码完成", "开 PR", "git commit"],
  avoidWhen: ["纯架构设计（无代码）", "纯技术选型（无代码）", "合并 PR（人类决策）"],
}
```

**设计决策**：触发词写成语义描述（"代码实现、落地、编码"），不是关键词（"写代码"）。Sisyphus 是 LLM，能从语义推断意图。`useWhen`/`avoidWhen` 帮助 Sisyphus 做边界判断。

### 2.3 派发注入机制

派发时，`src/index.js` 的 `tool.execute.before` 钩子注入：

1. **Fleet-dispatch guard**：如果用 `category=` 派发（而非 `subagent_type=fleet-*`），注入纠正提示
2. **Spin guard**：检测重复工具调用，超过 3 次抛出错误
3. **Worker rules**：`skills/poteto-mode/worker.md` 的内容
4. **Role prompt**：`buildFleetAgents` 构建的完整角色 prompt

### 2.4 为什么编排层不理解任务内容

Sisyphus 只做语义匹配，不解析任务细节。任务内容的理解由 fleet 角色完成（加载 poteto-mode 后获得方法论）。这样做的目的：

- 编排层保持简单，不引入任务解析逻辑
- 任务理解由最了解该任务类型的角色负责
- 上游 pstack 升级时，编排层无需变化

---

## 3. Fleet（治理层）

### 3.1 10 个角色

| 角色 | 激活 | 自治 | 预算/日 | scorecard | 绑定 playbooks |
|---|---|---|---|---|---|
| 小馒头 xiaomantou | standing | L1 | $0.8 | loop | feature, bug-fix, shipping, opening-a-pr |
| 寕缺 ningque | standing | L2 | $2.5 | tdd | investigation, refactoring, multi-phase-plan, prototype, hillclimb |
| 亭亭玉立 tingtingyuli | on-demand | L1 | $0.8 | multi_party | prototype, visual-parity, feature |
| 啄木鸟 zhuomuniao | standing | L2 | $1.5 | repo_mgmt | refactoring, worktree-cleanup, pause-safely |
| 鲁班 luban | standing | L2 | $1.0 | harness | bug-fix, feature, refactoring, shipping, opening-a-pr, autonomous-run, babysit, session-pickup, pause-safely, autopilot-full, autopilot-stack |
| 墨客 moke | rotating | L1 | $0.8 | sdd | authoring-a-skill, eval, multi-phase-plan, investigation |
| 画师 huashi | on-demand | L2 | $0.8 | react | feature, visual-parity, prototype |
| 算盘 suanpan | on-demand | L1 | $0.8 | null | investigation, multi-phase-plan, eval |
| 猫头鹰 maotouying | on-demand | L0 | $0.3 | loop | interrogate, investigation, runtime-forensics, trace-forensics |
| 判官 panguan | judge | L0 | $0.8 | null | eval, shipping, babysit, interrogate |

**设计决策**：

- **standing ≤ 4**：常驻角色最多 4 个（小馒头、寕缺、啄木鸟、鲁班），控制日常预算
- **judge 不占常驻名额**：判官按需激活，不占 standing 名额
- **autonomy_max ≤ L2**：所有角色自治上限 L2，L3（全自动）禁止
- **judge = L0**：判官只读，`edit: "deny"`，永不修改代码
- **can_merge = false**：所有角色，合并永远是人类决策

### 3.2 权限系统

每个角色有 5 个权限标志：

| 权限 | 含义 | 所有角色 |
|---|---|---|
| can_open_pr | 可以开 PR | 除判官外全部 true |
| can_merge | 可以合并 | 全部 false（人类决策） |
| can_publish | 可以对外发布 | 全部 false |
| can_write_prod_data | 可以写生产数据 | 全部 false |
| can_edit_constraint_plane | 可以编辑约束平面 | 全部 false |

### 3.3 自治等级

| 等级 | 名称 | 含义 |
|---|---|---|
| L0 | Observe | 只读，不修改 |
| L1 | Recommend | 可以提出变更方案，需人类批准 |
| L2 | Act-with-approval | 可以在边界内端到端执行，需人类批准 |
| L3 | Act-autonomous | 全自动（禁止） |

### 3.4 为什么 fleet 角色不派发子 agent

opencode 默认关闭 subagent 的 `task` 工具（`nestedTasks` 为 false）。Fleet 角色在输出中**请求组队**（列出需要的 fleet 角色），由编排器（Sisyphus）派发。

**设计决策**：

- 避免角色无限递归派发
- 编排器统一管理派发，保证预算和权限可控
- 角色间协作通过编排器中转，不直接通信

---

## 4. 野心框架（思考层）

### 4.1 核心概念

来源：Felix Rieseberg（Anthropic 工程主管），"How to be more ambitious"。

三种野心，按顺序自检：Altitude → Depth → Range。目标错了，方法和组队都无意义。

| 野心 | 回答的问题 | 触发条件 |
|---|---|---|
| Altitude | 目标本身对不对？ | 任务是症状，照做后人类还得重复同类工作 |
| Depth | 方法对不对？ | 正要用朴素工具（猜、printf、自评） |
| Range | 组队对不对？ | 任务需要你不拥有的领域，或验证会自评 |
| Prerequisite | 前提条件 | 野心的前提：能安装软件、能访问数据 |

### 4.2 Altitude 三级阶梯

| 阶梯 | 问题 | Pstack 工具 |
|---|---|---|
| **1. 理解** | 发生了什么？ | `investigation` playbook, `how` skill, `principle-experience-first`, `principle-model-the-domain` |
| **2. 决策** | 关键决策是什么？ | `arena` skill, `interrogate` skill, `architect` skill |
| **3. 重设计** | 更好的机制？ | `principle-redesign-from-first-principles`, `principle-build-the-lever`, `principle-encode-lessons-in-structure` |

**实例**：修一个 bug
- 表面：修复这个 bug
- Altitude：这个 bug 属于哪一类？能不能让这一类 bug 不可能再发生？
- 第 1 级（理解）：用 `investigation` playbook 调查代码，找到根因
- 第 2 级（决策）：用 `arena` skill 生成 3 个预防方案，用 `interrogate` 对抗式审查
- 第 3 级（重设计）：用 `principle-build-the-lever` 构建自动化检查工具，用 `principle-encode-lessons-in-structure` 把规则编码为 lint

### 4.3 Depth 四问改写

| # | 问题 | Pstack 工具 |
|---|---|---|
| 1 | 第一名会做什么我没要求的？ | `principle-experience-first`, `principle-model-the-domain` |
| 2 | 最原始的材料？ | `principle-guard-the-context-window`, `how` skill |
| 3 | 具体方法和工具？ | `principle-prove-it-works`, `benchmark-checklist`, `blast-radius` |
| 4 | 除了我还有什么能证明？ | `interrogate` skill, `fleet-panguan`, `principle-fix-root-causes` |

**改写**：回答完四问，把"我会做 X"改写成"我用工具 T 在原始材料 M 上产出证据 E，交外部判官 J 验证"。

### 4.4 Range 组队映射

| 需求 | Pstack/Fleet 工具 |
|---|---|
| 并行独立工作 | `swarm` skill |
| 多方案竞争 | `arena` skill |
| 对抗式审查 | `interrogate` skill |
| 跨领域组队 | Fleet roles（请求组队，编排器派发） |
| 只读调查 | `explore` subagent / `investigation` playbook |

### 4.5 为什么野心框架在 Fleet 层不在 Pstack 层

| 扩展位置 | 适合 | 不适合 |
|---|---|---|
| **Fleet 层**（`fleet/skills/ambition/`） | Fleet 特有的治理概念（野心、角色权限、预算） | pstack 通用方法论 |
| **Pstack 层**（`adapters/`） | Cursor→opencode 适配（语法转换） | Fleet 特有功能（野心不是 cursor 构造） |

野心框架是 nq.fleet 的治理层概念，不是 pstack 上游的一部分。放在 fleet 层：上游 pstack 升级时，`vendor/pstack/` 替换 → `skills/` 重新生成 → `poteto-mode` 自动更新 → fleet 角色加载的就是最新的。野心框架 skill 不受影响。

---

## 5. Pstack（方法论层）

### 5.1 构成

| 类别 | 数量 | 示例 |
|---|---|---|
| Skills | 60 | architect, arena, swarm, interrogate, tdd, blast-radius, unslop, no-comments, teach, reflect, correct, automate-me |
| Playbooks | 22 | investigation, bug-fix, feature, refactoring, shipping, opening-a-pr, autonomous-run |
| Principles | 22 | laziness-protocol, foundational-thinking, prove-it-works, fix-root-causes, build-the-lever |
| Agents | 2 | poteto-agent, comment-sicko |

### 5.2 Non-negotiables（不可协商规则）

poteto-mode SKILL.md 的核心规则：

1. **First message → restate the user's goal**：复述用户目标和最小变更
2. **Name each principle**：命名每个塑造决策的原则
3. **Code → name the data shape first**：先定义数据结构，跨函数边界用 architect
4. **Prose → unslop**：所有回复过 unslop
5. **Before commit → unslop + no-comments**：提交前清理 AI 痕迹
6. **A number you measured → benchmark-checklist**：测量数据先过基准检查
7. **PR status → Babysit playbook**：PR 状态管理用 Babysit
8. **Long or unattended work → show-me-your-work**：长任务留决策日志

### 5.3 Worker 规则（worker.md）

```
You are working for the operator...
- If you start an agent, the first line of its kickoff is `Read <path>/worker.md before anything else.`
- The bar in your kickoff is the whole bar. Add no check, gate, sign-off above it.
- Hold or block only for a failing run at this head or a bug a user would hit.
- Never call a tool that shows a person a question.
- Open every PR ready for review, never as a draft.
- PR title: `type(scope): subject`.
- PR body: 40 lines at most, with Why/What changed/Scope/Tradeoffs/Blast Radius/Verification.
```

### 5.4 为什么薄 prompt + 动态加载

原方案：role prompt 包含 46 行静态 playbook 表 + 27 行 skill 列表（12,177 字符）。

问题：
- 角色拿到的是"菜单"不是"方法论"——不知道怎么用
- 静态内容阻塞上游升级
- 侵蚀上下文窗口

现方案：role prompt 只说"加载 poteto-mode + ambition"（9,228 字符，减少 24%）。

角色运行时：
1. `skill(name="poteto-mode")` → 加载完整方法论（Non-negotiables + Principles + Playbooks + Autonomy）
2. `skill(name="ambition")` → 加载野心框架（Altitude/Depth/Range + pstack 映射）
3. 用野心透镜分析任务
4. 选择 playbook，打开步骤文件
5. 执行

**关键洞察**：prompt 只告诉角色"怎么加载方法论"，方法论本身通过 skill 工具动态获得。上游升级时，prompt 结构不变，poteto-mode 自动包含新内容。

---

## 6. 深度融合机制

### 6.1 Role Prompt 结构

Fleet 角色收到的 prompt（9,228 字符）：

```
## Fleet 角色定义          ← 治理层：persona + 权限 + 预算
## 决策权（Decision Rights） ← 治理层：autonomy + permissions + escalate
## pstack worker 规则       ← 方法论层：worker.md
## pstack 使用方法          ← 融合层：7 步执行流程（加载 poteto-mode + ambition）
## 野心框架（Ambition）     ← 思考层：Altitude/Depth/Range + pstack 映射
### 本角色推荐 skill        ← 治理层：fleet 元数据
### 本角色推荐 playbook     ← 治理层：fleet 元数据
## Fleet 角色协作          ← 治理层：组队规则
## 约束                    ← 治理层：权限边界
```

### 6.2 pstack 使用方法（融合层的 7 步）

```
1. skill(name="poteto-mode") 加载 pstack 方法论
2. skill(name="ambition") 加载野心框架
3. 用野心透镜分析任务：Altitude/Depth/Range
4. 根据任务类型匹配 playbook，打开 skills/poteto-mode/playbooks/<title>.md
5. 复制步骤到 todowrite，执行时用野心原则指导
6. 遵守 worker.md 规则 + 本角色决策权边界
7. 完成后 unslop 清理，在真实 surface 验证
```

### 6.3 野心 × Pstack 映射表

| 野心 | 阶梯/问题 | Pstack 工具 |
|---|---|---|
| **Altitude** | 理解 | `investigation` playbook, `how` skill, `principle-experience-first`, `principle-model-the-domain` |
| | 决策 | `arena` skill, `interrogate` skill, `architect` skill |
| | 重设计 | `principle-redesign-from-first-principles`, `principle-build-the-lever`, `principle-encode-lessons-in-structure` |
| **Depth** | 第一名会做什么 | `principle-experience-first`, `principle-model-the-domain` |
| | 最原始的材料 | `principle-guard-the-context-window`, `how` skill |
| | 具体方法和工具 | `principle-prove-it-works`, `benchmark-checklist`, `blast-radius` |
| | 除了我还有什么能证明 | `interrogate` skill, `fleet-panguan`, `principle-fix-root-causes` |
| **Range** | 并行分工 | `swarm` skill |
| | 多方案竞争 | `arena` skill |
| | 对抗式审查 | `interrogate` skill |
| | 跨领域组队 | Fleet roles（请求组队） |
| **Prerequisite** | 能安装软件/访问数据 | Autonomy: "Just do it. Use any MCP tool." + `principle-guard-the-context-window` |

### 6.4 上游同步机制

pstack 上游升级时，fleet 不破裂的原因：

1. **vendor/pstack/ 永不修改** — 上游源码由 `UPSTREAM.json` 固定版本
2. **skills/ 由构建生成** — `node scripts/build.mjs` 从 vendor + adapters 重新生成
3. **fleet prompt 不含 pstack 内容** — prompt 只说"加载 poteto-mode"，不硬编码 skill/playbook 列表
4. **poteto-mode skill 动态加载** — 角色运行时通过 `skill` 工具加载，内容始终是最新的
5. **野心框架在 fleet 层** — `fleet/skills/ambition/` 不在 pstack 构建链里，不受上游影响

上游升级流程：
```bash
node scripts/vendor.mjs --commit <sha> --version <version> --date <iso>
node scripts/check.mjs
# 如果有新的 cursor-isms，在 adapters/rules.mjs 加规则
# fleet/ 目录无需修改 — prompt 结构不变，poteto-mode 自动包含新内容
```

---

## 7. 实例：一个长任务的完整执行流程

### 7.1 任务描述

用户提交："修复角色死亡后游戏无法重新开始的问题。先稳定复现，找到根因，修复后验证连续多次重开。"

### 7.2 执行流程

**Step 1 — Sisyphus 派发**
- Sisyphus 读取 `fleet/metadata.js`，匹配到 Bug Fix 触发词（"修复"、"复现"、"根因"）
- Sisyphus 派发 `task(subagent_type="fleet-luban", prompt="修复角色死亡后游戏无法重新开始的问题...")`

**Step 2 — 鲁班接收 prompt**
- Prompt 包含：角色定义（鲁班，L2，$1.0/日）+ 决策权 + worker 规则 + pstack 使用方法 + 野心框架
- 鲁班第一步：`skill(name="poteto-mode")` 加载 pstack 方法论
- 鲁班第二步：`skill(name="ambition")` 加载野心框架

**Step 3 — 野心透镜分析**
- **Altitude**：这是症状还是更深的问题？"游戏无法重新开始"属于哪一类？能不能让这一类 bug 不可能再发生？
  - 第 1 级（理解）：用 `investigation` playbook 调查游戏状态管理代码
  - 第 2 级（决策）：用 `arena` skill 生成 3 个状态重置方案
  - 第 3 级（重设计）：用 `principle-build-the-lever` 构建自动化状态重置测试工具
- **Depth**：我要用朴素工具还是专家工具？
  - 四问改写：① 第一名会做什么？（property test 验证状态机）② 最原始的材料？（游戏状态机的实际运行日志）③ 具体工具？（调试器 + 状态机可视化 + property test）④ 除了我还有什么能证明？（`interrogate` 对抗式审查 + `fleet-panguan` 验证）
- **Range**：需要其他领域吗？
  - 需要前端渲染专家（画师）检查 UI 状态重置 → 请求组队
  - 需要判官验证修复 → 请求 `fleet-panguan`

**Step 4 — 选择 playbook**
- 根据 poteto-mode 的 Playbooks 节，Bug Fix 任务匹配 `bug-fix` playbook
- 打开 `skills/poteto-mode/playbooks/bug-fix.md` 读步骤

**Step 5 — 执行 playbook**
- bug-fix playbook 步骤：复现 → 二分定位 → 修复 → 验证 → 开 PR
- 执行时用野心原则指导：
  - Altitude：修复后加一个测试，让这一类 bug 不可能再发生（`principle-build-the-lever`）
  - Depth：用调试器 + property test，不是 printf（`principle-prove-it-works`）
  - Range：请求画师检查 UI 状态重置，请求判官验证

**Step 6 — 验证 + unslop**
- 在真实游戏 surface 验证：角色死亡 → 重新开始 → 连续多次重开 → 全部通过
- unslop 清理回复
- 开 PR（鲁班自主决策，can_open_pr=true）

**Step 7 — 组队协作**
- 鲁班在输出中请求：需要 `fleet-huashi` 检查 UI 状态重置 + `fleet-panguan` 验证修复
- Sisyphus 派发 `fleet-huashi` 和 `fleet-panguan`
- 画师加载 poteto-mode + ambition，用 visual-parity playbook 检查 UI
- 判官加载 review-work，用 SHA 绑定回执验证

### 7.3 每层贡献

| 层 | 贡献 |
|---|---|
| oh-my-opencode | Sisyphus 语义匹配"修复/复现/根因" → 派发鲁班；后续派发画师和判官 |
| Fleet | 鲁班 L2 自治（可以端到端执行）；can_open_pr=true（自主开 PR）；can_merge=false（合并需人类） |
| 野心 | Altitude：让这一类 bug 不可能再发生（加测试）；Depth：用调试器 + property test；Range：请求画师 + 判官 |
| Pstack | bug-fix playbook（复现→二分→修复→验证→PR）；principle-build-the-lever（构建测试工具）；principle-prove-it-works（真实 surface 验证） |

---

## 8. 设计决策与权衡

### 8.1 为什么薄 prompt + 动态加载

| 方案 | 优点 | 缺点 |
|---|---|---|
| 厚 prompt（原方案） | 角色一次性拿到所有信息 | 12,177 字符；静态内容阻塞上游升级；角色拿到"菜单"不是"方法论" |
| 薄 prompt + 动态加载（现方案） | 9,228 字符；上游升级自动同步；角色加载完整方法论 | 角色需要多一次 skill 加载；依赖 skill 工具可用 |

**决策**：薄 prompt + 动态加载。省出的上下文给实际任务，上游升级不破裂。

### 8.2 为什么野心框架在 Fleet 层不在 Pstack 层

| 方案 | 优点 | 缺点 |
|---|---|---|
| Pstack 层（adapters/） | 与 pstack 方法论紧密集成 | 野心不是 cursor 构造；上游升级时可能被覆盖 |
| Fleet 层（fleet/skills/ambition/） | 不受上游影响；fleet 自有治理概念 | 与 pstack 方法论有间接层（通过映射表） |

**决策**：Fleet 层。野心是治理层概念，不是方法论层内容。映射表保证连接。

### 8.3 为什么 fleet 角色不派发子 agent

| 方案 | 优点 | 缺点 |
|---|---|---|
| 角色直接派发 | 角色自主组队 | 无限递归；预算不可控；权限不可控 |
| 编排器统一派发（现方案） | 预算可控；权限可控；无递归 | 角色需要等待编排器；多一跳延迟 |

**决策**：编排器统一派发。角色在输出中请求组队，Sisyphus 派发。保证预算和权限可控。

### 8.4 为什么 judge 是 L0

| 方案 | 优点 | 缺点 |
|---|---|---|
| judge L1+ | 判官可以自主验证 | 判官可能修改代码；作者≠判官原则被破坏 |
| judge L0（现方案） | 判官只读；作者≠判官；SHA 绑定回执 | 判官不能自主修复发现的问题 |

**决策**：L0。判官只读，保证作者≠判官原则。发现的问题由工程师角色修复。

### 8.5 为什么 standing ≤ 4

| 方案 | 优点 | 缺点 |
|---|---|---|
| standing 无限制 | 更多常驻角色 | 日常预算失控；24/7 运行成本高 |
| standing ≤ 4（现方案） | 预算可控；日常成本固定 | 常驻角色有限；复杂任务需要 on-demand 角色 |

**决策**：standing ≤ 4。常驻角色控制日常预算，复杂任务按需激活 on-demand 角色。

---

## 9. 验证

```bash
# 测试 fleet prompt 结构（poteto-mode + ambition 加载指令）
node --test test/plugin.test.mjs

# 测试 fleet registry（10 角色 + 校验）
node --test test/fleet/core.test.mjs

# 测试 fleet skills（ambition 注册）
node --test test/fleet-skills.test.mjs

# 端口契约（60 skills, 22 playbooks, 2 agents, 11 guide pages, 97 commands）
node scripts/check.mjs

# 全量测试
npm run verify
```

**当前状态**：157 tests pass, check.mjs ok, 10 roles all carry poteto-mode + ambition loading instructions.
