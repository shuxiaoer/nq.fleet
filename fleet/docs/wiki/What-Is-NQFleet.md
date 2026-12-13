# What Is nq.fleet

> 回答：这项目是什么？和普通 AI 编程差在哪？
> 署名: 墨客（fleet-moke）· 事实真源: fleet.yaml / README.md
> 同源组: S1
> 事实基线：本页数字/机制可回溯 `fleet/` 源码与 `README.md`。源码改了本页跟着改。

## 一句话

nq.fleet 是 opencode 的 AI 舰队治理插件：10 个角色（中文人设）、60 个技能、22 本 playbook、一个调度器（Sisyphus）。三系统合一——pstack（能力层）+ Fleet（治理层，自研）+ oh-my-openagent/Sisyphus（框架层，不打包）。MIT，独立开源，非 Cursor 官方。

仓库：github.com/shuxiaoer/nq.fleet。当前版本 v0.1.0，已发布到 npm（`nq.fleet@0.1.0`），可一条命令安装。

## 和普通 AI 编程差在哪

普通 AI 编程会话是一个通才：没有固定职责，没有花费上限，你每次都得重新解释任务。nq.fleet 给这个通才配了一张组织架构图。

| | 普通 LLM 会话 | nq.fleet |
|---|---|---|
| 谁干活 | 一个通才 | 10 个角色，各有 prompt、各有职责 |
| 怎么派活 | 你每次重讲 | 编排器读派发表，按语义意图匹配角色 |
| 花费控制 | 无 | 每角色日上限 + 舰队总闸 + 预检 |
| 权限边界 | 会话级 | 每角色：拒绝 merge / publish / 生产数据写 / 约束面改 |
| 完成可信度 | 自报 | 独立判官 + SHA 回执（作者 ≠ 判官） |
| 无人值守 | 漂移 | run 账本 + 预算追踪 + 日报 |

## 三系统怎么合起来

三个各自独立的系统，由恰好三个 opencode 钩子融合成一个插件。每层只拥有一个关注点，互不依赖。

```
+------------------------------------------------------------------+
| oh-my-openagent (框架层)                                          |
|   Sisyphus 编排器：读派发表，按语义意图匹配角色，task() 派发        |
+-------------------------------------+----------------------------+
                                      | task(subagent_type="fleet-<roleId>")
+-------------------------------------v----------------------------+
| nq.fleet Fleet (治理层，自研)                                     |
|   fleet.yaml 唯一真源 → registry → 权限检查 → 预算预检 → run 账本  |
|   → 判官回执 → 日报                                               |
+-------------------------------------+----------------------------+
                                      | 每角色用 skill() 加载技能
+-------------------------------------v----------------------------+
| pstack (能力层，Lauren Tan 上游快照)                              |
|   60 skills / 22 playbooks / worker rules / poteto-agent         |
+------------------------------------------------------------------+
```

三个钩子（`src/index.js`）：

1. **config 钩子**：注册 10 个 `fleet-<roleId>` agent，外加 `poteto-agent` 和 `comment-sicko`。
2. **system.transform 钩子**：每轮把 `<fleet-delegation-table>` 注入系统提示，编排器据此语义匹配。
3. **tool.execute.before 钩子**：把 worker rule 和决策权块追加到角色 prompt。

## 10 个角色

每个角色是一个"人"，不是函数名。人设、人类负责人、自治上限、预算、记分卡维度都写在 `fleet/fleet.yaml`（唯一真源）。

| 角色 | 人设 | 激活 | 自治 | 模型 | $/天 | 专责 |
|---|---|---|---|---|---|---|
| `fleet-xiaomantou` | 小馒头 | standing | L1 | pangu/Pangu_505B_ultra | 0.80 | 全栈交付：小功能/原型/MVP/端到端 |
| `fleet-ningque` | 寕缺（CTO） | standing | L2 | pangu/Pangu_505B_ultra | 2.50 | 架构/选型/解耦/三系统融合 |
| `fleet-tingtingyuli` | 亭亭玉立 | on-demand | L1 | pangu/Pangu_505B_ultra | 0.80 | UI/UX：视觉/交互/布局 |
| `fleet-zhuomuniao` | 啄木鸟 | standing | L2 | pangu/Pangu_505B_ultra | 1.50 | 仓库治理：审查/质量/技术债/lint |
| `fleet-luban` | 鲁班 | standing | L2 | pangu/Pangu_505B_ultra | 1.00 | 工程：实现/重构/模块拆分 |
| `fleet-moke` | 墨客 | rotating | L1 | pangu/glm-5.4 | 0.80 | SDD：OpenSpec 变更/PRD/技术文档 |
| `fleet-huashi` | 画师 | on-demand | L2 | pangu/Pangu_505B_ultra | 0.80 | React：组件/页面/前端 |
| `fleet-suanpan` | 算盘 | on-demand | L1 | pangu/deepseek-v4-pro | 0.80 | 需求闸：积压检查/准入/优先级 |
| `fleet-maotouying` | 猫头鹰 | on-demand | L0 | pangu/glm-5.4 | 0.30 | 工程洞察：审查/审计/风险发现 |
| `fleet-panguan` | 判官 | judge | L0 | pangu/glm-5.4 | 0.80 | 独立裁决：回执验证/账本检查 |

激活决定角色何时存在：**standing** 常驻（注册表上限 4），**rotating** / **on-demand** 按任务匹配 spawn，**judge** 永远 L0、不占常驻名额、不能开 PR、agent 注册带 `edit: deny`。

## 装上就能用什么

加载插件后，无需其它配置即得到：

- **97 个命令**：60 skills（24 个 `/principle-*`）、22 本 `/pstack-*` playbook、15 个插件命令（9 `/pstack-*` + 6 `/fleet-*`）。
- **12 个 agent**：10 Fleet 角色 + `poteto-agent` + `comment-sicko`；每个配置的 pstack model role 再加一个。
- **15 个工具**：5 pstack（`pstack_history`/`pstack_models`/`pstack_doctor`/`pstack_decision_log`/`pstack_worktree_audit`）+ 10 Fleet（`fleet_registry`/`fleet_ledger`/`fleet_budget`/`fleet_demand`/`fleet_report`/`fleet_judge`/`fleet_queue`/`fleet_waves`/`fleet_precheck`/`fleet_checkpoint`）。
- **sticky poteto mode** 和 **有界 loop**（`/pstack-loop`、`/pstack-loop-cancel`、`/pstack-off`）。

## 怎么装（当前事实）

包已发布到 npm，一条命令安装：

```bash
opencode plugin nq.fleet
```

想跑源码则从 git 安装：

```bash
git clone https://github.com/shuxiaoer/nq.fleet
cd nq.fleet && npm install
node scripts/install-plugin.mjs            # 本项目 opencode.json
node scripts/install-plugin.mjs --global   # 所有项目 (~/.config/opencode/opencode.json)
```

装完重启 opencode。首次映射模型：在 opencode TUI 跑 `/setup-pstack`，它列出 `opencode models` 的模型、问预算、写 `~/.config/opencode/pstack-models.json`。没配的角色跑在父会话的模型上。

## 诚实边界（本页必须带，三端不得删）

- **npm 已发布（v0.2.0）**：可一条命令安装（`opencode plugin nq.fleet`），也可从 git 安装。registry 还留占位版本 `0.0.0-stage`，待 deprecate。
- **CI 部分建**：已加 npm 发布流水线（`.github/workflows/publish.yml`）；测试 CI 仍待建（`ci-workflow.yml.example`）。不得写「成熟/稳定」。
- **判官是关键词引擎**：`fleet/judge.js` 默认确定性关键词匹配；语义判官委托 plugin 层 LLM（`fleet-panguan`），两者无代码衔接。不得写「判官理解语义」。
- **治理引擎有实现、有测试，运行时只强制判官 `edit: deny`**：权限/预算函数在 `fleet/registry.js`/`fleet/budget.js`，`src/` 无运行时调用者。不得写「治理运行时生效」。
- **意图路由依赖 oh-my-openagent**：不打包编排器；不装则无自动派发。不得写「AI 自动按意图派发」不带前提。
- **全部角色钉死 pangu provider**：无 pangu provider 的用户要先把 `fleet.yaml` 的 model 改成自己能用的。

## 来源

- 角色注册表真源：`fleet/fleet.yaml`
- 三系统架构：`fleet/docs/architecture.md`
- 命令索引：`commands/README.md`
- 上游出处：`UPSTREAM.json`（pstack 锁定 commit `bcb1b6a7`，plugin 0.15.51）
