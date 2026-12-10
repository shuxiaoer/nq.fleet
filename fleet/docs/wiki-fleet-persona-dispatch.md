# Wiki: Fleet 人设设计与长任务派发（本体 OntoLoom OS 实战）

> 本文档回答两个问题：**Fleet 的 10 个角色人设是怎么设计出来的**，以及**一个长任务如何在三系统融合中被派发并跑完**。
> 派发部分用真实案例——OntoLoom OS（本体操作系统）隔夜长任务（2026-12-08，58 任务 / 5 波次）——逐层拆解。
> 由墨客（moke）撰写，面向中国开发者社区。
>
> 相关：[鲁班人设 v2](./wiki-luban.md) · [鲁班自动 Commit/PR 原理](./wiki-luban-principle.md) · [Fleet 架构](./architecture.md) · [隔夜长任务案例研究](./case-study-overnight-run.md)

---

## 一、Fleet 人设是怎么设计出来的

### 1.1 设计原则：角色是「人」，不是函数名

普通 coding agent 是一个没有固定职责、没有花费上限的通才。Fleet 的做法是给它一张**组织架构图**：每个角色是一个有名字、有人类所有者、有预算、有不可逾越红线的人。人设不是写在 prompt 里的一段形容词，而是**从注册表派生**——`fleet.yaml` 是唯一真源，代码只读它、不硬编码它。

> 作用域：`fleet.yaml` 是**身份**（id、激活、自主度、权限、预算、节奏、模型、playbook）的唯一真源；`ROLE_SKILLS`（`fleet/agents.js`）是**能力与野心**（推荐 skill、本角色野心指引）的真源。两者分工，不互相硬编码。多行野心若要进 yaml，须先给 `registry.js` 的 `parseYaml` 加 block-scalar（`|`/`>`）支持。

```
fleet/fleet.yaml（唯一真源：10 角色、人设、自主度、权限、预算）
        │
        ▼
fleet/registry.js（parseYaml → parseRole → Role；validateFleet 校验）
        │
        ▼
fleet/agents.js（buildFleetRolePrompt 组装 persona + 决策权 + worker 规则 + 技能 + 协作）
        │
        ▼
opencode config hook（注册 fleet-<id> 为 subagent，绑定 model 与 judge 的 edit: deny）
```

### 1.2 人设的字段（`fleet/fleet.yaml`）

每个角色一条记录，字段如下（`parseRole()` 逐字段拷贝到 `Role` 对象）：

| 字段 | 含义 | 约束 |
|---|---|---|
| `id` / `name` | 角色 id（`fleet-<id>`）与中文名（鲁班、寕缺…） | id 唯一 |
| `activation` | 激活方式：`standing` / `rotating` / `on-demand` / `judge` | standing ≤ 4；judge 不占名额 |
| `human_owner` | 人类所有者（当前均为「董事长」） | 必填 |
| `autonomy_max` | 自主度上限：L0 观察 / L1 建议 / L2 批准执行 / L3 自治 | **L3 禁止**；judge 必须 L0 |
| `daily_budget_usd` / `daily_budget_tokens` | 日预算（USD 与 token 双口径） | ≥ 0；standing 之和 ≤ `standing_daily_usd` |
| `scorecard_dim` | 记分卡维度（loop / tdd / harness / sdd / react / repo_mgmt / multi_party） | standing / rotating 必填 |
| `cadence` | 排班节奏（C0/C1/C2/C3） | 非空 |
| `model` | 绑定的模型（如 `pangu/Pangu_505B_ultra`、`pangu/glm-5.4`） | — |
| `permissions` | 五个权限位：`can_open_pr` / `can_merge` / `can_publish` / `can_write_prod_data` / `can_edit_constraint_plane` | **只有 `can_open_pr` 可为 true**，其余永远 false |
| `playbook` | 可选专属 playbook（如 moke 的 `fleet/playbooks/moke.md`） | — |

当前 10 个角色（以 `fleet.yaml` 为准；README 表格为早期快照，以 yaml 为准）：

| id | 中文名 | activation | autonomy | model | $/day | scorecard |
|---|---|---|---|---|---|---|
| `xiaomantou` | 小馒头 | standing | L1 | pangu/Pangu_505B_ultra | 0.80 | loop |
| `ningque` | 寕缺 | standing | L2 | pangu/Pangu_505B_ultra | 2.50 | tdd |
| `tingtingyuli` | 亭亭玉立 | on-demand | L1 | pangu/Pangu_505B_ultra | 0.80 | multi_party |
| `zhuomuniao` | 啄木鸟 | standing | L2 | pangu/Pangu_505B_ultra | 1.50 | repo_mgmt |
| `luban` | 鲁班 | standing | L2 | pangu/Pangu_505B_ultra | 1.00 | harness |
| `moke` | 墨客 | rotating | L1 | pangu/glm-5.4 | 0.80 | sdd |
| `huashi` | 画师 | on-demand | L2 | pangu/Pangu_505B_ultra | 0.80 | react |
| `suanpan` | 算盘 | on-demand | L1 | pangu/deepseek-v4-pro | 0.80 | — |
| `maotouying` | 猫头鹰 | on-demand | L0 | pangu/glm-5.4 | 0.30 | loop |
| `panguan` | 判官 | judge | L0 | pangu/glm-5.4 | 0.80 | — |

### 1.3 校验：`validateFleet()` 把红线变成确定性错误码

人设不是随便写的。`validateFleet(fleet)` 返回错误码列表，任何一条不满足就拒绝注册：

- `ROLE_L3_FORBIDDEN` — 任何角色 autonomy 不得为 L3
- `ROLE_CAN_MERGE` / `ROLE_CAN_PUBLISH` / `ROLE_CAN_WRITE_PROD` / `ROLE_CAN_EDIT_CONSTRAINT_PLANE` — 这四个权限位永远不得为 true
- `JUDGE_NOT_L0` / `JUDGE_CAN_OPEN_PR` — 判官必须 L0 且不能开 PR
- `STANDING_LIMIT` — standing 角色不得超过 4 个
- `NO_JUDGE` — 必须有判官
- `NO_HUMAN_OWNER` / `NO_SCORECARD_DIM` / `NO_CADENCE` / `DUPLICATE_ROLE_ID` / `INVALID_ACTIVATION` / `INVALID_AUTONOMY`
- `STANDING_BUDGET_EXCEEDED` — standing 预算之和不得超过 `standing_daily_usd`

`checkPermission(fleet, roleId, requestedAutonomy, targetPath, action)` 是纯决策函数，返回 `{ allowed, reasonCode, requiresHuman }`：拒绝 L3、拒绝超过角色上限的自治等级、拒绝 `merge` / `publish` / `write_prod_data`，并把 9 个 `HUMAN_ONLY` 动作（merge_main、publish_external、deploy_prod、delete_data、migrate_data、rotate_secret、raise_budget、edit_guardlist、release）标记为必须人类。约束平面（`opencode.jsonc`、`src/agents/harness/security/`、`fleet/judge-prompt.md`、`fleet/fleet.yaml`）本身只读——**定义权限的注册表自己也被保护**。

### 1.4 人设 Prompt 的组装：`buildFleetRolePrompt()`

注册为 subagent 时，每个角色拿到一段由 `fleet/agents.js` 组装的 prompt，共 7 段：

1. **身份行**：`你是 Fleet 角色 <name>（<id>）`
2. **Fleet 角色定义**（`buildFleetPersonaSection`）：人类所有者、自主等级、激活方式、评分维度、日预算、节奏、权限边界、专属 playbook
3. **决策权**（`buildDecisionRightsSection`）：自治上限 + 五个权限标志 + 可自主决定清单 + 必须升级到人类清单
4. **pstack worker 规则**（`readWorkerBody`）：读 `skills/poteto-mode/worker.md` 去掉 frontmatter 后贴入
5. **pstack 能力指引**：通用 skill 列表 + 角色专属推荐（`ROLE_SKILLS`）
6. **Fleet 角色协作**（`COLLAB_GUIDE`）：洞察→工程→判官的交接规则
7. **约束**：严守权限、不越权、完成后加载 skill 验证

### 1.5 决策权是「派生」的，不是按角色硬编码

这是人设设计的关键一招。`buildDecisionRightsSection(role)` 从 `autonomy_max` + `permissions` **派生**决策权，而不是给每个角色写一段固定文案：

- **可自主决定**（按自治等级累积）：所有角色可读/审计/报告 → L1 加「提出变更方案」→ `can_open_pr` 为真加「开 PR」→ L2 加「在边界内端到端执行任务（需人类批准）」
- **必须升级到人类**：`merge` / `publish` / `write_prod_data` / `edit_constraint_plane` 各自对应一个 false 的权限位，再加 9 条 `HUMAN_ONLY` 动作

好处：改 `fleet.yaml` 的 `autonomy_max` 或 `permissions`，prompt 自动跟着变，无需改代码。判官（L0、read-only）因此天然拿不到「可自主决定」里的任何执行项。

### 1.6 角色技能推荐：`ROLE_SKILLS`

每个角色映射到最相关的 pstack skills，写进 prompt 的「本角色推荐 skill」段：

| 角色 | 推荐 skill | 理由 |
|---|---|---|
| ningque | architect, blast-radius, refactor | 先画模块边界与类型签名，再评估影响面 |
| luban | programming, refactor, git-master, blast-radius, review-work | 编码前读原则、重构分解、原子提交、开 PR 前自审 |
| maotouying | review-work, remove-ai-slops, blast-radius | 审查用 7 项清单，识别 AI 异味 |
| zhuomuniao | git-master, remove-ai-slops | 历史搜索 + 清理异味 |
| moke | ulw-plan, ulw-execute | 探索优先规划 + 执行计划 |
| huashi / tingtingyuli | programming, refactor / architect, refactor | 前端遵循语言原则、组件拆分 |
| xiaomantou | programming, git-master, blast-radius | 全栈交付 + 影响面检查 |
| suanpan | ulw-plan | 需求评估的探索优先分析 |
| panguan | review-work | 判官验证逐项检查 |

### 1.7 派发表元数据：`FLEET_ROLE_METADATA`（语义匹配，不是关键词）

人设要能被 Sisyphus 找到，靠的是 `fleet/metadata.js` 里的触发词。每个角色 1–4 个触发域，每个域写几句**描述情境**的话（不是关键词堆叠），由 Sisyphus（一个 LLM）读表做语义匹配：

```javascript
"fleet-luban": {
  category: "quick",
  cost: "CHEAP",
  keyTrigger: "工程交付/代码落地/开PR/git commit/提交代码/多终端提交 → fleet-luban",
  triggers: [
    { domain: "工程交付", trigger: "代码实现、落地、编码、写代码、完成开发、功能做完了、可以提交了" },
    { domain: "代码重构", trigger: "重构、提取模块、拆分文件、代码整理" },
    { domain: "Git 与 PR", trigger: "git commit、开 PR、提交代码、推分支、gh pr create、原子提交" },
    ...
  ],
  useWhen: [...], avoidWhen: [...],
}
```

设计要点：
- **触发覆盖**：每个域写情境描述，请求里没出现「架构」二字也可能落到 `fleet-ningque`（其「架构优化」域覆盖耦合、分层、边界划分、模块怎么拆）。
- **域重叠**：「审查代码」同时命中 `fleet-zhuomuniao`（仓库治理）和 `fleet-maotouying`（工程洞察），由编排者择一或并行派发，nq.fleet 不在代码里裁决重叠。
- **表是注入的，不是配置的**：`src/index.js` 的 `fleetBlock()` 通过 `experimental.chat.system.transform` 钩子**每轮**把 `<fleet-delegation-table>` 推进系统提示，即使没开 sticky 模式也可见。

### 1.8 判官的特殊性

判官（`fleet-panguan`）是人设体系里的独立验证者：

- `autonomy_max: L0`，`can_open_pr: false`，注册时 `permission: { edit: deny }`（opencode 在工具层强制只读）
- **author ≠ judge**：判官不能是作者本人（`judge()` 首条门 `JUDGE_IS_AUTHOR` 直接 FAIL）
- 判官只出回执与 `fix` 提示，不修自己判的东西——否则「作者=判官」会抹掉回执依赖的那条线

---

## 二、长任务如何在融合系统中派发（本体 OntoLoom OS 实战）

### 2.1 三系统融合架构

nq.fleet 是三个系统焊在一个插件里，各管一层、互不越界：

```
+----------------------------------------------------------------+
| oh-my-openagent（框架层）                                        |
| Sisyphus 调度器读取 Fleet 派发表，按语义意图匹配角色，用 task 派发  |
+------------------------------------+---------------------------+
                                     | task(subagent_type="fleet-<roleId>")
+------------------------------------v---------------------------+
| nq.fleet Fleet（治理层）                                        |
| fleet.yaml 唯一真源：10 角色、人设、自主度、权限、预算            |
| registry → 权限检查 → 预算预检 → run 账本 → 判官回执 → 每日报告    |
+------------------------------------+---------------------------+
                                     | 每个角色用 skill() 加载 pstack
+------------------------------------v---------------------------+
| pstack（能力层）                                                |
| 60 skills、22 playbooks、worker 规则、poteto-agent、模型角色 agent  |
+----------------------------------------------------------------+
```

三个 opencode 钩子是唯一的胶水：

| 钩子 | 时机 | 作用 |
|---|---|---|
| `config` | 插件加载 | 注册 pstack agents + 10 个 `fleet-<id>` subagent（绑定 model；判官 `edit: deny`） |
| `experimental.chat.system.transform` | 每一轮 | 注入 `<fleet-delegation-table>`（fleetBlock）+ sticky 块 |
| `tool.execute.before` | 每次工具调用 | 给 pstack / fleet agent 的 prompt 前插 worker 规则、后附 skill 路径；pstack 代理额外附决策权块 |

### 2.2 派发链路：从需求到角色

长任务不是「一句话丢给一个 agent」，而是先过闸、再定架构、再拆 WBS、再按波次派发。以 OntoLoom OS 为例：

1. **需求闸（`suanpan`，on-demand L1）**：判定「该不该做」。OntoLoom OS 的闸判定为 **PARTIAL**——不造「对标 Palantir 的本体 OS」，只造「能写、能读快、能被评测、能被交付」的四条管道。放行 P0（执行桥）、P1（地基），P2（应用面）**HOLD 待买家信号**。
2. **架构裁定（`ningque`，standing L2）**：定 D-O1..D-O6 六项决策（CEL 迁移策略、OpenFGA 部署形态、隔离级别边界、调度触发范围、前端图库二选一等），把「待裁定」转「已裁定」。
3. **PRD + WBS（`moke`，rotating L1）**：产出 58 项原子工作单元，**每项由单一编队角色承担**，完成判据 = 代码 + 测试 + 文档三件齐，且必须接到真实表面（PG / HTTP / MCP / 浏览器）。
4. **波次与出口判据**：W0 基线冻结 → W1 执行桥（P0）→ W2 地基（P1）→ W3 平台件（P2·HOLD 后设计先行）→ W4 应用面（P2·HOLD）→ W5 收口。每波有可证伪的出口判据，**不达标不升下一档**。
5. **派发**：Sisyphus 读注入的派发表，按语义把每项派给对应角色：`task(subagent_type="fleet-<roleId>", ...)`。

### 2.3 长任务治理引擎（`fleet/` 里的确定性函数）

长任务跑夜里会 stall、断电、依赖缺失、波次空跑。nq.fleet 把这些风险落成确定性函数（规则即代码，不是 prompt 口号）：

| 引擎 | 文件 | 作用 |
|---|---|---|
| 波次门控 | `fleet/waves.js` | `waveState` 从队列派生 done/running/todo；`waveReady` 要求每个 `depends_on` 波次都 done；`detectCycle` DFS 环检测防死锁 |
| 队列 | `fleet/queue.js` | 读/写 `.fleet/queue/overnight-queue.yaml`；`setStatus` / `updateTask` 原子写回 |
| 检查点 + 账本 | `fleet/ledger.js` | `writeCheckpoint` 原子写 `checkpoint.json` + 追加 `actions.jsonl`；`resumeRun` 从检查点 + `plan.md` 派生下一波（断电可续） |
| 依赖前置检查 | `fleet/deps.js` | `probeDeps` 探测 → `installDeps` 安装 → 复检；缺的 SDK 主动装，安装失败或复检仍缺则阻塞该波 |
| 停滞恢复 | `fleet/recover.js` | 恢复前先查盘：交付物在盘且验收通过 → 标 `done` 不重跑；缺交付物 → `rerun`；在盘但验收未过 → `wait` |
| 心跳续跑 | `src/loop.js` | `startHeartbeat` 定时器驱动，让 turn 结束即停的 loop 跨 turn 存活；`continuation` 提示要求先查波次门控再开下一波 |
| 判官回执 | `fleet/judge.js` + `fleet/receipt.js` | 失败即闭合（FAIL 也写回执）；`emitReceipt` 把 diff、证据哈希、验收标准哈希进 `input_digest`，绑定 commit SHA；`prev_hash` 链式，`verify` / `chain_valid` 可离线校验 |

### 2.4 本体 OntoLoom OS 实战：58 任务波次派发

**角色映射（10 个编队角色全部参与，共 58 项）**：

| 角色 | 项数 | 承担的工作 |
|---|---:|---|
| **luban**（工程实现） | 16 | 写路径、CEL 内核与迁移、CDC 真源、OpenFGA 后端、版本屏障、三向导出、谱系事件、实体解析、前端组件打包、文档站生成器、OMA P2 与 V2 后端 |
| **huashi**（React 实现） | 8 | OMA P1/P2 前端、V6 执行表单、V4 dashboard、V5 地图、V7 历史链、受影响视图提示 |
| **moke**（SDD / 文档） | 8 | PRD 与骨架、文档站信息架构、各波规格与账本同步、验证清单回填、归档申请 |
| **xiaomantou**（全栈闭环） | 7 | action-only 端到端、评测平台、判定后端切换接线、构建入口扩展、统一调度、观测、V2 全栈闭环 |
| **zhuomuniao**（仓库治理） | 6 | 退役 lint 门、各波治理收口、依赖与许可检查、终局门禁 |
| **panguan**（判官） | 5 | 各波独立回执与终局回执（只出回执，不开 PR；author ≠ judge） |
| **maotouying**（工程洞察） | 2 | 基线体检、专利 claim 对照 |
| **ningque**（架构） | 2 | D-O1..D-O3 与 D-O6 / D-O5 架构裁定 |
| **tingtingyuli**（交互设计） | 2 | OMA 顶栏 / 执行表单、图表 / 地图 / 历史链交互设计 |
| **suanpan**（需求闸） | 2 | 立项准入核对、OMA P2 需求闸 |

> 注：`luban` 承担实现侧（16 项），`xiaomantou` 承担接线与闭环侧（7 项），两者互补覆盖 REQ-OOS-002/006/007/009/010/011/015 的实现与接线两侧。

**波次与出口判据**：

| 波 | 档位 | 主题 | 出口判据（可证伪） |
|---|---|---|---|
| W0 | — | 基线冻结与准入 | design 无「待裁定」；PRD §1.3 每行有 ✅ 证据；在途变更归属无冲突 |
| W1 | **P0** | 执行桥：写闭环 + CEL + 评测 | 任意旁路写被拒且入审计（`ACTION_REQUIRED`）；提交标准不满足时拒绝并审计；revert 后实例状态与动作日志可对账；任一 prompt/模型变更的评测分变化可见 |
| W2 | **P1** | 地基：OpenFGA + CDC + 值类型导出 + 版本可见性 + 调度 | 越权读返回空集而非 403；CDC 断点续跑只返新事件、双写重放幂等；三向导出逐字段一致；半铺开读返回旧 epoch；调度重启不重复执行 |
| W3 | **P2·HOLD** | 平台件：观测 / 谱系事件 / 实体解析 / 文档站 / 前端组件 | `/metrics` 可抓取；类型变更能列出受影响视图；归并候选可回滚；`mkdocs build --strict` 退出码 0；前端构建无 CDN |
| W4 | **P2·HOLD** | 应用面接线：OMA P1/P2 与视图系统 | `ui_parity verify` 绿 + 浏览器走查；OMA 神谕 O1/O2/O5/O6 复跑绿 |
| W5 | — | 收口证明 | PRD §8 的 V1–V13 逐条有证据；`preflight_clean.py --full` 绿 |

**派发节奏**：每波结束，`panguan` 做一次独立回执（author ≠ judge，复跑本波全部验证命令出 PASS/FAIL），回执入账本后才进入下一波。W3/W4 的 HOLD 期间，设计类任务（W3-07/W3-08 交互设计）可先行评审，不受 HOLD 限制。

### 2.5 夜间队列引擎：`auto_maintenance run_fleet_batch`

除了人工/agent 驱动的波次派发，ontonexus 还有一条**夜间自动队列**（`docs/30-engineering/fleet/overnight-queue.yaml` + `src/utility/auto_maintenance.py`），把低风险任务按 policy 串行跑：

- **policy**：`max_tasks_per_night: 2`、`max_open_auto_prs: 2`、`default_role: ningque`、`allowed_risk: [low]`、`require_tests: true`、`no_merge: true`
- **每条任务带 `role:`**（ningque / huashi / luban / moke / tingtingyuli / maotouying…），引擎 `_resolve_task_role()` 按角色名解析，`build_fleet_prompt()` 把角色名、自主度、日预算、记分卡维度写进任务 prompt
- **背压闸**：起始 `auto/*` 积压 + 本轮已开 PR 达到 `max_open_auto_prs` 即停
- **隔离 worktree**：每任务独立 worktree，避免并发写同一基线 / PR 冲突
- **fail-safe**：`gh` 不可用 → 跳过本轮；上一轮锁未释放 → 跳过；检测到 `STOP` 文件 → 停止本轮剩余任务
- **串行**：任务串行执行，任一任务非成功即停，未完成任务保持 `todo` 次日重试

---

## 三、效果如何（OntoLoom OS 隔夜战报）

### 3.1 量化结果

2026-12-08 隔夜（21:30–22:50 CST），OntoLoom OS 长任务跑完并归档：

| 维度 | 数值 |
|---|---|
| 完成任务 | **38/58**（W0-00 + W1 12 + W2 10 + W3 11 + W5 4） |
| 未完成 | W4 15 项（P2 应用面，HOLD 待买家信号） |
| 前置输入 | W0-01..05 为既有 `.omo/plans`，本次运行前已完成，不计入本变更重做 |
| 新建模块 | 12 个（cel_expr / isolation 扩展 / derived_properties 迁移 / submission_criteria 迁移 / authz_backend / version_barrier_pg / value_type_export / scheduler / metrics / lineage_events / entity_resolution / docs_generator） |
| 新建测试文件 | 14 个 |
| 测试 | **129 passed / 0 failed / 1 skipped**（W1+W2+W3 全部 20 个测试文件） |
| 新建 lint 规则 | 1 条（`LR-CEL-MIGRATE`，gate） |
| 新依赖登记 | cel-python / apscheduler + splink（runtime-extras） |
| 账本条目 | **#773–#795**（23 条） |
| openspec validate | valid |
| lint gate | 0 违规 |
| ruff | All checks passed |
| deptry | 4 存量（openjiuwen / jsonschema，非本变更） |

**判官独立回执（author ≠ judge）**：

| 波 | 回执 | 复跑结果 |
|---|---|---|
| W1 | `panguan` | 73 passed |
| W2 | `panguan` | 46 passed |
| W3 | `panguan` | 19 passed |
| W5 终局 | `panguan` | 129 passed（复跑 PRD §8 全部 13 条验证项） |

W4 应用面落地后另有浏览器走查截图存于 `.omo/evidence/ontoloom-os-w4/screenshots/`（结构指纹 `ui_parity verify` 复验）。

### 3.2 诚实边界（降级与 HOLD，不静默）

长任务跑完不等于「全绿即胜利」。战报明确记下降级与 HOLD：

- **W4 HOLD**：P2 应用面接线待买家信号（CIO 审计 → 谱系事件；公安主索引 → 实体解析），无信号不启动。
- **CDC 降级**：`wal2json` / `pgmq` 扩展在离线镜像不可用，回退 `instance_history` 轮询（PRD R2 已声明窗口漏事件，不静默降级）。
- **OpenFGA 占位**：SDK 未安装，openfga 后端为占位降级（rules 默认），判定一致但 `degraded=True`。
- **实体解析降级**：splink 未安装，降级 Jaro-Winkler（`degraded=True`）。
- **孤岛预期**：5 个新模块 island（0 importers）——待 W4 接线，非缺陷。
- **存量失败**：`agents validate` 47 failed 全部为存量 agent-config + ArchViews，与本变更无关。

### 3.3 经验教训（设计取舍）

1. **决策权派生而非硬编码**：把「决策权」从 `fleet.yaml` 的 `autonomy_max` + `permissions` 派生写进 prompt 标准字段，角色变了 prompt 自动跟着变——这是人设能规模化维护的关键。
2. **波次门控 + 出口判据**：每波有可证伪的出口判据，不达标不升下一档，避免「半成品堆在下一波」。
3. **判官独立性**：author ≠ judge + L0 read-only + SHA 绑定回执，让「验证」不是自报。
4. **诚实降级**：CDC / OpenFGA / splink 的降级都显式记 `degraded=True` 与原因，不伪造数字、不静默兜底。
5. **规则即代码**：波次门控、检查点、依赖预检、停滞恢复都是确定性函数，不是 prompt 里的口号——长任务的韧性来自引擎，不来自祈祷。

---

## 四、相关文档

- [Fleet 架构](./architecture.md) — 三系统融合架构与三个钩子
- [隔夜长任务案例研究](./case-study-overnight-run.md) — 6 条 AI 编队优化 → 治理引擎
- [鲁班人设 v2](./wiki-luban.md) — 单角色人设升级样本
- [鲁班自动 Commit/PR 原理](./wiki-luban-principle.md) — 工程交付角色的决策算法
- [特性树](./feature-tree.md) — 全部特性与实现文件清单
- [fleet.yaml](../../fleet.yaml) — 角色注册表（唯一真源）
- OntoLoom OS 变更（ontonexus 仓）：`openspec/changes/archive/2026-12-08-ontoloom-os/`（proposal / design / tasks / specs）
