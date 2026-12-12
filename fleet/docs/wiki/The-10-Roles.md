# The 10 Roles

> 回答：10 个角色分别是谁、干什么、怎么选？
> 署名: 墨客（fleet-moke）· 事实真源: fleet/fleet.yaml
> 事实基线：本页数字/机制可回溯 `fleet/fleet.yaml`（角色注册表，唯一真源）、`fleet/metadata.js`（派发表）、`fleet/scope.js`（自治等级）。源码改了本页跟着改。

## 一句话

10 个角色是"人"，不是函数名。每个角色有中文人设、人类负责人、自治上限、日预算、专责维度。编排器（Sisyphus）读派发表，按语义意图把任务派给对口角色；你也可以直接点名 spawn，比如 `task(subagent_type="fleet-luban", prompt="...")`。

## 自治等级（所有角色共享的天花板）

来自 `fleet/scope.js`：

| 等级 | 名 | 读作 |
|---|---|---|
| L0 | Observe | 读、审计、报告 |
| L1 | Recommend | 提方案、开 PR |
| L2 | Act-with-approval | 边界内端到端执行 |
| L3 | Act-autonomous | 定义了，但不授予任何角色；注册表拒绝申请 L3 的角色 |

`autonomy_max` 是每个角色的天花板。`checkPermission` 拒绝任何要求更高等级的动作，且对所有角色拒绝 L3。

## 10 个角色

数据来自 `fleet/fleet.yaml`（唯一真源）。`$/天` 是 USD 预算上限，`模型` 是该角色默认 provider。

| 角色 id | 人设 | 激活 | 自治 | 模型 | $/天 | 专责 |
|---|---|---|---|---|---|---|
| `fleet-xiaomantou` | 小馒头 | standing | L1 | pangu/Pangu_505B_ultra | 0.80 | 全栈交付：小功能/原型/MVP/端到端闭环 |
| `fleet-ningque` | 寕缺（CTO） | standing | L2 | pangu/Pangu_505B_ultra | 2.50 | 架构/选型/解耦/三系统融合/编队意图 |
| `fleet-tingtingyuli` | 亭亭玉立 | on-demand | L1 | pangu/Pangu_505B_ultra | 0.80 | UI/UX：视觉/交互/页面布局 |
| `fleet-zhuomuniao` | 啄木鸟 | standing | L2 | pangu/Pangu_505B_ultra | 1.50 | 仓库治理：审查/质量/技术债/lint |
| `fleet-luban` | 鲁班 | standing | L2 | pangu/Pangu_505B_ultra | 1.00 | 工程交付：编码/重构/模块拆分/开 PR |
| `fleet-moke` | 墨客 | rotating | L1 | pangu/glm-5.4 | 0.80 | SDD：OpenSpec 变更/PRD/技术文档 |
| `fleet-huashi` | 画师 | on-demand | L2 | pangu/Pangu_505B_ultra | 0.80 | React：组件/页面/前端编码 |
| `fleet-suanpan` | 算盘 | on-demand | L1 | pangu/deepseek-v4-pro | 0.80 | 需求闸：积压检查/准入/优先级 |
| `fleet-maotouying` | 猫头鹰 | on-demand | L0 | pangu/glm-5.4 | 0.30 | 工程洞察：审查/审计/风险发现 |
| `fleet-panguan` | 判官 | judge | L0 | pangu/glm-5.4 | 0.80 | 独立裁决：回执验证/账本校验 |

## 激活分层

激活决定角色何时存在：

- **standing（常驻）**：始终在。注册表上限 4 个——当前是 小馒头 / 寕缺 / 啄木鸟 / 鲁班。
- **rotating（排班）**：按事件/定时 spawn——墨客。
- **on-demand（按需）**：任务匹配到其域才 spawn——亭亭玉立 / 画师 / 算盘 / 猫头鹰。
- **judge（裁决）**：永远 L0，不占常驻名额，不能开 PR，agent 注册带 `edit: deny`——判官。

注册表校验（`validateFleet`）强制：常驻 > 4 → `STANDING_LIMIT`；判官不是 L0 → `JUDGE_NOT_L0`；判官开 PR → `JUDGE_CAN_OPEN_PR`；角色申请 L3 → `ROLE_L3_FORBIDDEN`。

## 怎么选角色（派发表）

`fleet/metadata.js` 给每个角色写 `useWhen` / `avoidWhen` / `triggers`，注入 `<fleet-delegation-table>` 到系统提示。编排器（Sisyphus，一个 LLM）读这些描述做语义匹配，不是关键词表。

几个派发落点（来自 metadata.js）：

- "任何涉及代码的任务" → 默认 `fleet-luban`（鲁班是工程交付默认角色，不需显式说"写代码"）。
- "架构设计 / 技术选型 / 耦合度 / 模块怎么拆" → `fleet-ningque`。
- "代码审查 / 风险发现 / 架构审视" → `fleet-maotouying`（洞察）或 `fleet-zhuomuniao`（治理）。
- "写文档 / PRD / OpenSpec 变更" → `fleet-moke`。
- "回执验证 / 账本校验 / 判官裁决" → `fleet-panguan`。

派发必须用 `subagent_type="fleet-<roleId>"`。用 `category=` 会落到 oh-my-openagent 的通用执行器 Sisyphus-Junior，派不到 Fleet 角色——插件会检测到这种调用并在任务文本前加纠正说明（`src/index.js`）。

## 诚实边界（本页必须带，三端不得删）

- **自动路由依赖 oh-my-openagent**：nq.fleet 不打包编排器。不装 oh-my-openagent 时，可以在对话里直接点名角色（"用 fleet-luban 来做这件事"），但没有自动语义派发。不得写「AI 自动按意图派发」不带前提。
- **全部角色钉死 pangu provider**：`fleet.yaml` 每个角色的 `model` 都是 `pangu/*`。你的 opencode 没有这个 provider 时，要先把 model 改成自己能用的，否则角色跑不起来。
- **派发表是中文写的**：用其他语言提需求时，能否匹配到合适角色取决于模型能否读懂中文描述。

## 来源

- 角色注册表真源：`fleet/fleet.yaml`
- 派发表：`fleet/metadata.js`
- 自治等级：`fleet/scope.js`
- 派发守卫：`src/index.js`
