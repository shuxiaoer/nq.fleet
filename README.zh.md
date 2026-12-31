# nq.fleet

[![CI](https://img.shields.io/badge/CI-pending-lightgrey)](https://github.com/shuxiaoer/nq.fleet/actions)
[![npm v0.2.0](https://img.shields.io/badge/npm-v0.2.0-blue)](https://www.npmjs.com/package/nq.fleet)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/shuxiaoer/nq.fleet?style=social)](https://github.com/shuxiaoer/nq.fleet/stargazers)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

> opencode 的 AI 舰队治理插件。11 个外星角色，60 个技能，22 本 playbook，一个调度器。

nq.fleet 是一个三合一插件。**pstack**（Lauren Tan 的工程严谨栈）提供技能和 playbook。**Fleet 层**增加 11 个带人设的角色，每个有权限边界、自主度上限和日预算。**Sisyphus**（oh-my-openagent 的调度器）读取 Fleet 派发表，按语义意图将任务派发给匹配的角色。本项目是独立开源移植，MIT 协议，与 Cursor 无关。

## 两个安装，三个能力

nq.fleet 一个仓里放三样东西。前两样分别安装；第三样是可选的高级功能。

| 能力 | 工具 | 安装 |
|---|---|---|
| AI 编队治理（opencode 插件） | `nq.fleet`（npm） | `opencode plugin nq.fleet` |
| 多仓工作区 CLI | `nq.fleetcli` | `node scripts/install-cli.mjs`（clone 后） |
| 运营看板（可选，高级） | `fleet/ontology.py`（Python） | clone 后；需要 ontoloom + Postgres |

插件保持纯 Node；CLI 是 Python+zsh 终端工具，不打包进 npm。三者共享同一套治理哲学——不可逆动作仍由人来按。详见 [CLI README](./tools/nq.fleetcli/README.md) 与分步 [教程](./tutorial/tutorial.md)。

**看板是可选的。** 没有它，舰队插件仍然完整：`opencode plugin nq.fleet` 给你全部 11 个角色、60 个技能、22 本 playbook、15 个工具、`/pstack-loop`、判官和预算引擎。看板是一个只读的运营观察面，它不运行舰队，舰队也不导入它。它需要 Python 3.11+、`ontoloom` 包和一个 Postgres `ontoloom` 库（默认 `127.0.0.1:6436`）；这些都不在 npm 安装里。详见 [fleet/docs/ontology/README.md](./fleet/docs/ontology/README.md)。只要舰队功能，就跳过 `python3 fleet/ontology.py` 和 `test:ontology`。

<a href="./assets/nq.fleet-poster.png"><img src="./assets/nq.fleet-poster.png" alt="nq.fleet 发布海报" width="520"></a>

## 为什么选 nq.fleet?

普通编码 agent 是一个没有固定职责、没有花费上限的通才。pstack 给这个通才纪律。nq.fleet 给它一张组织架构图：命名角色，每个有人类所有者、预算和不可逾越的红线。

| | 普通 LLM 会话 | 仅 pstack | nq.fleet（Fleet + pstack） |
| --- | --- | --- | --- |
| 谁做工作 | 一个通才 | `poteto-agent` + 每个模型角色一个 agent | 11 个 Fleet 人设 + pstack agent，各自有独立 prompt 和模型 |
| 工作如何路由 | 你每次重新解释任务 | 你选 skill 或 playbook | 调度器读派发表，按意图匹配角色 |
| 花费控制 | 无 | 无 | 每角色日上限 + 舰队总预算 + 预检 + 每日账本 |
| 权限边界 | 会话级 | 会话级 | 每角色独立。权限检查拒绝 merge/publish/写生产数据/改约束平面 |
| 验证 | 自报 | 通过 playbook 真实产物检查 | 同上 + 独立判官 + SHA 绑定回执 |
| 无人值守 | 漂移 | 有界 `/pstack-loop` | loop 背后有 run 账本、预算追踪和每日报告 |

## 三系统架构

```
+----------------------------------------------------------------------------+
| oh-my-openagent（框架层）                                                   |
| Sisyphus 调度器读取 Fleet 派发表，按语义意图匹配角色，用 task 工具派发          |
+-------------------------------------+--------------------------------------+
                                      | task(subagent_type="fleet-<roleId>")
+-------------------------------------v--------------------------------------+
| nq.fleet Fleet（治理层）                                                    |
| fleet.yaml 是唯一真源：11 角色、人设、自主度、权限、预算                      |
| registry → 权限检查 → 预算预检 → run 账本 → 判官回执 → 每日报告               |
+-------------------------------------+--------------------------------------+
                                      | 每个角色用 skill() 加载技能
+-------------------------------------v--------------------------------------+
| pstack（能力层）                                                            |
| 60 skills、22 playbooks、worker 规则、poteto-agent、模型角色 agent            |
+----------------------------------------------------------------------------+
```

<a href="./assets/nq.fleet-fusion-poster.png"><img src="./assets/nq.fleet-fusion-poster.png" alt="nq.fleet 三系统融合" width="520"></a>

三个关键设计让融合生效：

- **派发表是注入的，不是配置的。** 每轮对话，插件通过 opencode 的 `experimental.chat.system.transform` hook 将 `<fleet-delegation-table>` 块推入 system prompt。每个角色列出自己的领域和触发条件，为语义匹配而非关键词匹配而写。
- **每个角色同时也是一个普通 opencode agent。** `config` hook 为全部 11 个角色注册 `fleet-<roleId>`，你可以从任何会话按名字派发：`task(subagent_type="fleet-luban", prompt="...")`。
- **Fleet 角色和 oh-my-openagent 内置 agent 共享并行派发。** 派发表告诉 Sisyphus Fleet 角色和内置 agent（`oracle`/`librarian`/`explore`/`metis`/`momus`）可以并行派发。nq.fleet 不捆绑 oh-my-openagent；如需 Sisyphus 做路由，请单独安装。

## Fleet 角色（11 个外星人设）

每个角色是一个"人"，不是函数名。人设、人类所有者、自主度上限、预算和记分卡维度都在 [`fleet/fleet.yaml`](./fleet/fleet.yaml) 里。

| Agent | 人设 | 激活 | 自主度 | 模型 | $/天 | 专长 |
| --- | --- | --- | --- | --- | --- | --- |
| `fleet-xiaomantou` | 小馒头 | standing | L1 | `pangu/Pangu_505B_ultra` | 0.80 | 全栈交付：小功能、原型、MVP、端到端闭环 |
| `fleet-ningque` | 寕缺（CTO） | standing | L2 | `pangu/Pangu_505B_ultra` | 2.50 | 技术架构、技术选型、解耦、三系统融合 |
| `fleet-tingtingyuli` | 亭亭玉立 | standing | L1 | `pangu/Pangu_505B_ultra` | 0.80 | 前端设计：UI/UX、交互、页面布局 |
| `fleet-zhuomuniao` | 啄木鸟 | standing | L2 | `pangu/Pangu_505B_ultra` | 1.50 | 仓库治理：代码审查、质量评估、技术债、lint |
| `fleet-luban` | 鲁班 | rotating | L2 | `pangu/Pangu_505B_ultra` | 1.00 | 工程实现：编码、重构、模块拆分 |
| `fleet-moke` | 墨客 | rotating | L1 | `pangu/glm-5.4` | 0.80 | 规格驱动：OpenSpec 变更、PRD、技术文档 |
| `fleet-huashi` | 画师 | on-demand | L2 | `pangu/Pangu_505B_ultra` | 0.80 | React 开发：组件、页面、前端编码 |
| `fleet-suanpan` | 算盘 | on-demand | L1 | `pangu/deepseek-v4-pro` | 0.80 | 需求闸：积压检查、需求准入、优先级 |
| `fleet-maotouying` | 猫头鹰 | on-demand | L0 | `pangu/glm-5.4` | 0.30 | 工程洞察：代码审查、架构审视、风险发现（只读） |
| `fleet-panguan` | 判官 | judge | L0 | `pangu/glm-5.4` | 0.80 | 独立裁决：回执验证、账本校验（只读） |
| `fleet-yanzhe` | 燕子 | on-demand | L1 | `cannbot/glm-5.4` | 0.80 | 视觉分析：看图、图像理解、多模态、视觉一致性检查 |

激活方式决定角色何时存在。**Standing** 角色常驻，注册表上限 4 个。**Rotating** 和 **on-demand** 角色在任务匹配其领域时派发。**判官**永远 L0，不占常驻名额，不能开 PR，agent 注册时带 `edit: deny`。

每个角色的 prompt 由以下部分构建：`fleet.yaml` 中的人设和权限边界、pstack worker 规则、为该职能推荐的 pstack skill 列表、以及协作指南（洞察交给工程、架构交给工程、任何角色都可以交给判官验证）。

## 快速开始

**1. 安装。** 两条路径。包已发布到 npm，一条命令即可：

```bash
opencode plugin nq.fleet
```

从源码安装（想跑 checkout，或包发布前）则：clone 仓库、安装依赖，然后运行配置器，它会把入口文件写入 opencode：

```bash
git clone https://github.com/shuxiaoer/nq.fleet
cd nq.fleet && npm install
node scripts/install-plugin.mjs            # 当前项目的 opencode.json
node scripts/install-plugin.mjs --global   # 所有项目 (~/.config/opencode/opencode.json)
```

配置器写入绝对 `file://` 条目（opencode 加载器接受的格式），先备份 `opencode.json` 为 `.bak`，可重复运行。也可以手动添加：在 `opencode.json` 中加入 `"plugin": ["file:///absolute/path/to/nq.fleet/src/plugin.js"]`（读取 `plugins` 键的构建版本用 `plugins`）。修改后重启 opencode。

**2. 映射模型到角色（一次）。** 在 opencode TUI 中运行 `/setup-pstack`。它列出 `opencode models` 输出的模型，让你选预算，写入 `~/.config/opencode/pstack-models.json`。未配置的角色运行在父会话的模型上。

**3. 确认，然后派发。** 运行 `/pstack-doctor` 查看插件加载了什么，`/fleet-status` 打印角色表和验证错误。然后给调度器一个任务：

```text
设计认证模块。先写规格，然后实现。
```

加载 oh-my-openagent 后，Sisyphus 读取派发表，将规格发给 `fleet-moke`、架构决策发给 `fleet-ningque`、实现发给 `fleet-luban`。也可以直接点名派发：

```text
用 fleet-luban 把 src/client.js 中的重试逻辑提取为独立模块。开 PR，不要合并。
```

从 TUI 调用命令。`opencode run "/skill"` 发送的是纯文本而非命令，skill 不会那样加载。

## 注册了什么

加载插件后，无需其他配置即可获得：

- **109 个命令**：60 个 skill（其中 24 个 `/principle-*` 可在任务中点名）、22 本 `/pstack-*` playbook、15 个插件命令（9 个 `/pstack-*` + 6 个 `/fleet-*`）、12 个 Fleet 原生 skill（`/ambition`、`/diagram`、`/html-explain`、`/explainer-video`、`/search-optimize`、`/ste100`、`/wechat-publish`、`/free-first-model-config`、`/judge-rubric`、`/verification-boundary`、`/property-test`、`/browser-evidence`）。
- **12 个内置 agent**：10 个 Fleet 角色 + `poteto-agent`（代码）+ `comment-sicko`（评论审查）。每个配置的 pstack 模型角色再加一个 agent；列表角色按条目数加。
- **15 个工具**：5 个 pstack 工具（`pstack_history`、`pstack_models`、`pstack_doctor`、`pstack_decision_log`、`pstack_worktree_audit`）和 10 个 Fleet 工具（`fleet_registry`、`fleet_ledger`、`fleet_budget`、`fleet_demand`、`fleet_report`、`fleet_judge`、`fleet_queue`、`fleet_waves`、`fleet_precheck`、`fleet_checkpoint`）。
- **Sticky poteto mode** 和 **有界 loop**（`/pstack-loop`、`/pstack-loop-cancel`、`/pstack-off`）。

每个命令的附件和类型（skill/playbook/plugin）索引在 [`commands/README.md`](./commands/README.md)。

## HarmonyOS / ArkTS 能力

检测到 HarmonyOS 工程（根目录 `build-profile.json5` 含 `app` 段）时，插件自动注入官方 ArkTS 规则包、随包附带的 7 个 `deveco-*`/`hmos-*` skill、`deveco-mcp` 与 `harmonyos_developer_knowledge` 两个 MCP，以及说明如何编写与验证 `.ets` 的系统提示块。普通仓库不注入；用户自己的 MCP 配置始终优先。细节见 [`fleet/docs/harmonyos-capability.md`](./fleet/docs/harmonyos-capability.md)。

## 模型角色

opencode 的 `task` 工具不支持调用时指定模型，所以 pstack 的每角色映射变成每角色一个 agent。`/setup-pstack` 写 `pstack-models.json`；插件启动时读取并注册 agent。

| pstack 角色 | 派发的 agent |
| --- | --- |
| `feature, refactoring` | `poteto-agent` |
| `bug-fix` | `pstack-agent-bug-fix` |
| `perf-issue` | `pstack-agent-perf-issue` |
| `hillclimb` | `pstack-agent-hillclimb` |
| `judgment and prose` | `pstack-agent-judgment` |
| `swarm workers` | `pstack-agent-swarm-worker` |
| `arena runners`（列表） | `pstack-agent-arena-1`、`pstack-agent-arena-2`、… 每条目一个 |
| `arena cross-judge pool`（列表） | `pstack-agent-judge`、`pstack-agent-judge-2`、… |
| `interrogate reviewers`（列表） | `pstack-agent-interrogate-1`、`pstack-agent-interrogate-2`、… |

没有模型、或值为 `inherit-parent`/`auto` 的角色不获独立 agent；`poteto-agent` 运行在父会话模型上。面板角色的列表长度决定并发数。删除角色行则回退到父模型，更换 provider 后重跑 `/setup-pstack`。

## Fleet 治理

Fleet 层是 [`fleet/`](./fleet/) 下的一个小引擎。语义移植自 ontonexus 平台的 Python fleet 模块，下面的规则是有测试背书的函数，不是 prompt 里的一行字。

### 自主度等级

角色的 `autonomy_max` 是上限。`checkPermission` 拒绝任何请求更高等级的动作，且对所有角色拒绝 L3。

| 等级 | 名称 | 含义 |
| --- | --- | --- |
| L0 | Observe | 只读、审计、报告 |
| L1 | Recommend | 提议变更并开 PR |
| L2 | Act with approval | 在边界内端到端执行任务 |
| L3 | Act autonomously | 定义于 `fleet/scope.js`，不授予任何人；注册表拒绝申请 L3 的角色 |

名称来自 `fleet/scope.js`。角色能否开 PR 是 `fleet.yaml` 中的独立设置，单独验证。

### 权限

- 每个角色都可以开 PR。没有角色可以 merge、publish、写生产数据或编辑约束平面。`validateFleet` 会在角色设置任一标志时使注册表失败。
- 九个动作仅限人类，返回 `HUMAN_ONLY`：`merge_main`、`publish_external`、`deploy_prod`、`delete_data`、`migrate_data`、`rotate_secret`、`raise_budget`、`edit_guardlist`、`release`。
- 约束平面（包括 `fleet/fleet.yaml` 和 `opencode.jsonc`）对所有角色只读。

### 预算上限

| 上限 | 值 | 来源 |
| --- | --- | --- |
| 舰队每日 | $10.00 | `budget.fleet_daily_usd` |
| 常驻角色每日 | $6.00 | `budget.standing_daily_usd`（四个常驻角色合计 $5.60） |
| 验证占比 | ≥20% | `budget.verification_share_min` |
| 每角色每日 | $0.30–$2.50 | 每个角色的 `daily_budget_usd` |

`fleet/budget.js` 在 `.fleet/budget/` 维护每日账本，提供预检：超出剩余额度的估算在调用 provider 之前返回 `BUDGET_EXCEEDED`。连续三次失败将 agent 标记为 `DEGRADED_H3`（仍允许只读工作）。验证花费单独追踪，以便 20% 红线可度量。`/fleet-budget` 打印预算包络和每 agent 花费。

### 派发表注入

`fleet/metadata.js` 存每个角色的类别、成本等级、触发条件、`useWhen` 和 `avoidWhen`。插件将其渲染为 `<fleet-delegation-table>` 块，每轮推入 system prompt，使调度器能将"审查这个设计"路由到 `fleet-maotouying`、"写规格"路由到 `fleet-moke`，无需关键词表。`/fleet-report` 用人类队列、花费和验证占比、需求闸闭环。

## 使用场景

### 长任务，隔夜派发

你有一个重试退避客户端的规格，没时间盯着。Sisyphus 按领域拆分：`fleet-moke` 将规格转为 OpenSpec 变更，`fleet-ningque` 决定重试策略放哪里，`fleet-luban` 写代码，`fleet-zhuomuniao` 审查 diff。武装 loop 然后离开：

```text
/pstack-loop 按规格实现重试客户端。开 PR，不要合并。--max 20
```

Loop 在 session idle 时重新提示，直到回复携带完成短语，你的真实消息会停止它。每次记录的 run 在 `.fleet/runs/<run_id>/` 保留账本（`run.yaml`、`plan.md`、`actions.jsonl`、`verdict.json`、`cost.json`），`/fleet-ledger` 报告还缺哪些文件。早上 `/fleet-report` 告诉你哪些需要人类、花了多少、PR 积压是否超上限。

### Fleet 角色与 oh-my-openagent 内置 agent 并行

一个请求，两类 worker。问"重命名 `parseConfig` 会破坏什么？"，Sisyphus 可以派 `explore` 映射调用点，同时派 `fleet-maotouying` 审计设计、`fleet-zhuomuniao` 检查仓库规范。派发表将两类标记为并行安全，互不等待。

### 作者无法伪造的验证

`fleet-luban` 完成修复并说它工作正常。把这个声明交给 `fleet-panguan`。判官台拒绝给自己的作者打分（`JUDGE_IS_AUTHOR`）、拒绝无产物证据的裁决（`EVIDENCE_EMPTY`）、判官不可用或输出不可读时 fail-closed。每个裁决携带绑定 commit SHA 和输入摘要的回执，所以旧 commit 上的 PASS 会显示为过期。作者和判官来自同一模型家族会被标记 `degraded_independence`。用 `/fleet-ledger <run_id>` 读结果。

## 命令

在 opencode TUI 中输入斜杠命令。Playbook 是 `/pstack-<slug>`，原则 skill 是 `/principle-<name>`，Fleet 命令是 `/fleet-<name>`。

| 命令 | 作用 |
| --- | --- |
| `/poteto-mode <task>` | 为会话开启 sticky pstack 风格；`/pstack-off` 结束 |
| `/setup-pstack` | 为每个 pstack 角色选模型，写 `pstack-models.json` |
| `/pstack-doctor` | 报告插件注册了什么、哪些上游功能是缺口 |
| `/pstack-status` | 显示 sticky 模式、loop 状态、已解析的模型角色 |
| `/pstack-loop <goal> [--max N] [--until "PHRASE"]` | idle 时重新提示，直到回复包含完成短语（默认 20 轮） |
| `/pstack-loop-cancel` | 停止已武装的 loop |
| `/pstack-history`、`/pstack-decision-log`、`/pstack-worktree-audit` | 读会话记录、追加决策日志、分类 git worktree |
| `/pstack-bug-fix`、`/pstack-feature`、`/pstack-shipping` | 日常 playbook |
| `/pstack-autopilot-full`、`/pstack-investigation`、`/pstack-opening-a-pr` | 隔夜、调研、PR playbook |
| `/principle-prove-it-works`、`/principle-fix-root-causes`、… | 24 条可在任务中点名的原则 |
| `/fleet-status` | 打印角色表、常驻和判官计数、验证错误 |
| `/fleet-budget` | 剩余额度、验证占比、降级 agent |
| `/fleet-demand` | `writer_allowed`、`auto/*` PR 积压、陈旧 PR |
| `/fleet-ledger [run_id]` | 列出 run 或查看单个 run 的目标、证据、裁决、花费 |
| `/fleet-judge` | 跑独立判官裁决，作者≠判官、SHA 绑定、回执 |
| `/fleet-report` | 每日报告：人类队列、花费、需求状态 |

Cursor 到 opencode 移植的缺口清单（替代了 Cursor 独有的清理命令、定时自动化、云 agent 等）在 [`docs/harness/opencode.md`](./docs/harness/opencode.md)。

## 可选运营看板（高级）

看板是一个只读 HTML 页面，由 fleet 本体加载进 ontoloom、再通过 OLDK 查询生成。它是可选的：上面的插件舰队功能不依赖它。

- 运行：`python3 fleet/ontology.py --all`。本工作区的解释器是 `/Volumes/codebase/ontonexus/.venv/bin/python`；需要 `pyyaml`、`psycopg2`、`ontoloom`，以及 `127.0.0.1:6436` 上的 Postgres（库 `ontoloom`）。
- 产物：`.fleet/ontology/dashboard.html`、`queries.json`、`counts.json`；优化报告是 `fleet/docs/ops/ontology-optimization-2026-12-19.md`。
- 只读：不写 `.fleet/` 或 `fleet.yaml`，不在插件核心加服务，页面无 JavaScript。
- 只要舰队，就不需要这些。`npm run verify`（Node check + 测试 + smoke）不碰看板。

## 开发

需要 Node 20 或更高版本。

```bash
npm install
npm run build          # 重新生成 skills/、agents/、docs/、commands/、manifest.json
npm run check          # parity、残留 Cursor 构造、frontmatter、确定性、计数
npm test               # 单元测试（fake host，不需要 opencode）
npm run test:fleet     # 仅 Fleet 引擎测试
npm run smoke          # 真实 opencode server 跑 src/plugin.js
npm run verify         # check + tests + 两次 smoke
```

三棵树，三条规则。`vendor/pstack/` 是上游原版快照：绝不编辑。`adapters/` 存所有适配。`skills/`、`agents/`、`docs/`、`automations/`、`commands/`、`manifest.json` 是构建产物：绝不手改。生成文件出错时，改规则或 override 然后重建。见 [`AGENTS.md`](./AGENTS.md) 和 [`CONTRIBUTING.md`](./CONTRIBUTING.md)。

## 架构与社区

- [`fleet/docs/architecture.md`](./fleet/docs/architecture.md) — 三系统融合架构深度解析
- [`fleet/docs/software-factory.md`](./fleet/docs/software-factory.md) — 软件工厂升级分析：上游 pstack 实际有什么、采纳了什么、拒绝了什么
- [`fleet/docs/community-strategy.md`](./fleet/docs/community-strategy.md) — 社区影响力策略和 90 天执行计划

## 上游与出处

此移植在 [`UPSTREAM.json`](./UPSTREAM.json) 中锁定 pstack：上游 `cursor/plugins`，路径 `pstack`，commit `6806285baa693aa11896f68bdb1b9d12d54ff779`（2026-12-31），插件版本 `0.15.51`。新锁定内容与旧锁定逐字节相同，vendor 内容未变，只刷新了来源。`scripts/vendor.mjs` 重新拉取锁定的上游，`scripts/check.mjs` 在生成产物偏离构建或残留未适配 Cursor 构造时失败。

Fleet 层是 nq.fleet 自己的新增：`fleet.yaml` 角色注册表、`registry.js` 加载和权限检查、`agents.js` 人设 prompt 构建器、`metadata.js` 派发表、`tools.js` 治理工具、`budget.js`/`ledger.js`/`judge.js`/`demand.js`/`report.js`/`queue.js` 引擎。引擎语义移植自 ontonexus Python fleet 模块。

## 许可证

MIT。Copyright (c) 2026 Lauren Tan（pstack 上游）。Fleet 新增和 opencode 适配同为 MIT。见 [`LICENSE`](./LICENSE) 和 [`NOTICE`](./NOTICE)。
