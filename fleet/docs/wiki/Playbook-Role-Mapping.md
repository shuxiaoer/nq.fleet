# Fleet × Pstack 融合架构

> 本文档记录 nq.fleet 如何将 pstack（Lauren Tan 的 AI 编程工作流）与 fleet 治理层、
> oh-my-opencode 编排层融合，以及如何保证上游 pstack 升级时 fleet 不破裂。

## 三层架构

```
┌──────────────────────────────────────────────────────┐
│  oh-my-opencode (编排层)                              │
│  Sisyphus 读取 fleet/metadata.js 的 delegation table  │
│  按语义匹配任务 → task(subagent_type="fleet-<role>")  │
├──────────────────────────────────────────────────────┤
│  Fleet (治理层)                                       │
│  fleet/fleet.yaml: 10 角色 + 预算 + 权限 + 自治等级   │
│  fleet/agents.js: role prompt 构建器                  │
│  fleet/metadata.js: delegation triggers               │
│  fleet/registry.js: YAML 解析 + 校验                  │
├──────────────────────────────────────────────────────┤
│  Pstack (方法论层)                                    │
│  vendor/pstack/: 上游源码（永不修改）                 │
│  adapters/: Cursor→opencode 适配层                    │
│  skills/: 构建生成（60 skills + 22 playbooks）        │
│  skills/poteto-mode/SKILL.md: 总控 skill              │
│  skills/poteto-mode/worker.md: worker 规则            │
├──────────────────────────────────────────────────────┤
│  Fleet 扩展层 (nq.fleet 自有)                         │
│  fleet/skills/ambition/SKILL.md: 野心框架 skill       │
│  fleet/skills/{diagram,html-explain,...}: 其他原生    │
└──────────────────────────────────────────────────────┘
```

## 长任务执行流程

```
1. 用户提交长任务
2. Sisyphus 读取 fleet/metadata.js，按语义匹配触发词
3. Sisyphus 派发 task(subagent_type="fleet-<roleId>", prompt="...")
 4. Fleet 角色收到 prompt，prompt 结构：
    a. Fleet 角色定义（persona + 权限 + 预算）
    b. 决策权（autonomy_max + permissions + escalate）
    c. pstack worker 规则（worker.md）
    d. pstack 使用方法 ← 关键：指示第一步加载 poteto-mode + ambition skill
    e. 野心框架（Altitude/Depth/Range + pstack 映射）
    f. 本角色推荐 skill（fleet 元数据，非 pstack 内容）
    g. 本角色推荐 playbook（fleet 元数据，非 pstack 内容）
    h. Fleet 角色协作指南
    i. 约束
 5. Fleet 角色第一步：skill(name="poteto-mode") 加载 pstack 方法论
 6. Fleet 角色第二步：skill(name="ambition") 加载野心框架（Altitude/Depth/Range 透镜）
 7. poteto-mode skill 提供完整方法论：
    - Non-negotiables（不可协商规则）
    - Principles（22 条工程原则）
    - Playbooks（22 个 playbook 的选择逻辑）
    - Autonomy（自主决策边界）
 8. ambition skill 提供野心透镜：
    - Altitude：目标之上的目标（三级阶梯：理解→决策→重设计）
    - Depth：像领域专家那样工作（四问改写）
    - Range：调多个领域（组队检查）
    - 每个野心类型映射到具体 pstack principle/skill
 9. Fleet 角色用野心透镜分析任务，选择 playbook，打开 skills/poteto-mode/playbooks/<title>.md
 10. 复制 playbook 步骤到 todowrite，按步骤执行
 11. 执行时用野心原则指导（Altitude→build the lever, Depth→expert tools + external judge, Range→request crew）
 12. 完成后 unslop 清理回复，在真实 surface 验证
 13. 需要组队时在输出中请求，由编排器派发其他 fleet 角色
```

## 上游同步机制

pstack 上游升级时，fleet 不破裂的原因：

1. **vendor/pstack/ 永不修改** — 上游源码由 `UPSTREAM.json` 固定版本
2. **skills/ 由构建生成** — `node scripts/build.mjs` 从 vendor + adapters 重新生成
3. **fleet prompt 不含 pstack 内容** — prompt 只说"加载 poteto-mode"，不硬编码 skill/playbook 列表
4. **poteto-mode skill 动态加载** — 角色运行时通过 `skill` 工具加载，内容始终是最新的
5. **fleet.yaml playbooks 字段是元数据** — 记录每个角色推荐用哪些 playbook，不是 pstack 内容枚举
6. **ROLE_SKILLS.playbooks 是 fleet 元数据** — 同上，告诉角色优先用哪些 playbook，但实际发现通过 poteto-mode

上游升级流程：
```bash
node scripts/vendor.mjs --commit <sha> --version <version> --date <iso>
node scripts/check.mjs
# 如果有新的 cursor-isms，在 adapters/rules.mjs 加规则
# fleet/ 目录无需修改 — prompt 结构不变，poteto-mode 自动包含新内容
```

## 角色绑定矩阵

| 角色 | 激活 | 自治 | scorecard | 推荐 Skill | 推荐 Playbooks |
|---|---|---|---|---|---|
| 寕缺 ningque | standing | L2 | tdd | architect, blast-radius, refactor, arena, tdd, interrogate, correct, automate-me | investigation, refactoring, multi-phase-plan, prototype, hillclimb |
| 鲁班 luban | standing | L2 | harness | programming, refactor, git-master, blast-radius, review-work, swarm, tdd, no-comments, interrogate | bug-fix, feature, refactoring, shipping, opening-a-pr, autonomous-run, babysit, session-pickup, pause-safely, autopilot-full, autopilot-stack |
| 猫头鹰 maotouying | on-demand | L0 | loop | review-work, remove-ai-slops, blast-radius, interrogate, teach | interrogate, investigation, runtime-forensics, trace-forensics |
| 啄木鸟 zhuomuniao | standing | L2 | repo_mgmt | git-master, remove-ai-slops, correct, no-comments, reflect | refactoring, worktree-cleanup, pause-safely |
| 墨客 moke | rotating | L1 | sdd | ulw-plan, ulw-execute, unslop, ste100, reflect, automate-me, teach | authoring-a-skill, eval, multi-phase-plan, investigation |
| 画师 huashi | on-demand | L2 | react | programming, refactor, architect | feature, visual-parity, prototype |
| 亭亭玉立 tingtingyuli | on-demand | L1 | multi_party | architect, refactor | prototype, visual-parity, feature |
| 小馒头 xiaomantou | standing | L1 | loop | programming, git-master, blast-radius, tdd | feature, bug-fix, shipping, opening-a-pr |
| 算盘 suanpan | on-demand | L1 | null | ulw-plan, arena | investigation, multi-phase-plan, eval |
| 判官 panguan | judge | L0 | null | review-work, interrogate | eval, shipping, babysit, interrogate |

> 推荐 Skill/Playbook 是 fleet 元数据（告诉角色优先用什么），
> 实际 skill/playbook 发现通过加载 poteto-mode 完成。

## 野心框架 × Pstack 映射

野心框架（Altitude/Depth/Range）不是独立的——每个野心类型都映射到具体的 pstack principle 和 skill。

### Altitude（目标之上的目标）

| 阶梯 | 问题 | Pstack 工具 |
|---|---|---|
| **1. 理解** | 发生了什么？ | `investigation` playbook, `how` skill, `principle-experience-first`, `principle-model-the-domain` |
| **2. 决策** | 关键决策是什么？ | `arena` skill（多方案竞争）, `interrogate` skill（对抗式审查）, `architect` skill（形状设计） |
| **3. 重设计** | 更好的机制？ | `principle-redesign-from-first-principles`, `principle-build-the-lever`, `principle-encode-lessons-in-structure`, `principle-subtract-before-you-add` |

### Depth（像领域专家那样工作）

| 四问 | Pstack 工具 |
|---|---|
| 第一名会做什么？ | `principle-experience-first`, `principle-model-the-domain` |
| 最原始的材料？ | `principle-guard-the-context-window`, `how` skill |
| 具体方法和工具？ | `principle-prove-it-works`, `benchmark-checklist` skill, `blast-radius` skill |
| 除了我还有什么能证明？ | `interrogate` skill, `fleet-panguan`, `principle-fix-root-causes` |

### Range（调多个领域）

| 需求 | Pstack/Fleet 工具 |
|---|---|
| 并行独立工作 | `swarm` skill |
| 多方案竞争 | `arena` skill |
| 对抗式审查 | `interrogate` skill |
| 跨领域组队 | Fleet roles（请求组队，编排器派发） |
| 只读调查 | `explore` subagent / `investigation` playbook |

### 前置条件

| 要求 | Pstack 工具 |
|---|---|
| 能安装软件 | Autonomy: "Just do it. Use any MCP tool." |
| 能访问数据 | `principle-guard-the-context-window` |

## 野心框架 Skill

`fleet/skills/ambition/SKILL.md` 是完整的野心框架 skill，可通过 `skill(name="ambition")` 加载。
内容包含：Altitude/Depth/Range/Prerequisite 完整框架、pstack 映射表、检查清单、反模式。

Fleet role prompt 包含速查版野心框架（含 pstack 映射），并指示角色加载 ambition skill 获取完整框架。

## 文件清单

| 文件 | 角色 | 修改频率 |
|---|---|---|
| `vendor/pstack/` | 上游源码 | 上游升级时替换 |
| `adapters/rules.mjs` | Cursor→opencode 适配规则 | 上游新增 cursor-isms 时 |
| `adapters/overrides/` | 文件级适配 | 需要重写段落时 |
| `skills/` | 构建生成 | 每次 build 自动生成 |
| `fleet/fleet.yaml` | 角色注册表 | 新增角色/调整预算时 |
| `fleet/agents.js` | Role prompt 构建器 | 角色 prompt 结构变化时 |
| `fleet/metadata.js` | Delegation triggers | 角色触发词调整时 |
| `fleet/registry.js` | YAML 解析 + 校验 | 新增字段时 |
| `fleet/skills/ambition/SKILL.md` | 野心框架 skill | 野心框架调整时 |
| `fleet/skills/*/SKILL.md` | 其他原生 skill | 新增原生 skill 时 |
| `fleet/docs/wiki/Playbook-Role-Mapping.md` | 本文档 | 架构变化时 |

## 验证

```bash
# 测试 fleet prompt 结构
node --test test/plugin.test.mjs

# 测试 fleet registry
node --test test/fleet/core.test.mjs

# 端口契约（60 skills, 22 playbooks, 2 agents, 11 guide pages, 97 commands）
node scripts/check.mjs

# 全量测试
npm run verify
```
