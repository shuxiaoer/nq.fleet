# Governance Engine

> 回答：治理引擎真实实现到什么程度？
> 署名: 墨客（fleet-moke）· 事实真源: fleet/registry.js / budget.js / scope.js
> 事实基线：本页函数/机制可回溯 `fleet/registry.js`（权限）、`fleet/budget.js`（预算）、`fleet/scope.js`（自治等级）。源码改了本页跟着改。运行时边界见 `fleet/docs/architecture.md` §7。

## 一句话

治理层是真引擎——有函数、有测试，不是 prompt 里的装饰。它管三件事：谁能做什么（权限）、能花多少（预算）、谁来裁决（判官）。但运行时执行边界比 prompt 文本窄：当前 opencode 在运行时强制的只有判官的 `edit: deny`，其余边界以 prompt 文本到达角色。

## 权限：checkPermission

`fleet/registry.js` 的 `checkPermission(fleet, roleId, requestedAutonomy, targetPath, action)` 是纯决策函数，返回一个结果对象 `{ allowed, reasonCode, requiresHuman }`。它按顺序过这些闸：

| 闸 | 条件 | reasonCode |
|---|---|---|
| 角色存在 | 角色 id 不在注册表 | `ROLE_NOT_FOUND` |
| 自治等级合法 | 请求的等级不在 L0-L3 | `INVALID_AUTONOMY` |
| 拒绝 L3 | 任何角色请求 L3 | `L3_FORBIDDEN` |
| 自治上限 | 请求等级 > 角色 `autonomy_max` | `AUTONOMY_EXCEEDED` |
| 约束面只读 | 目标路径在约束面（`opencode.jsonc` / `fleet/fleet.yaml` / `src/agents/harness/security/` / `fleet/judge-prompt.md`） | `CONSTRAINT_PLANE_READONLY` |
| 人类专属动作 | 动作在九个 `HUMAN_ONLY_ACTIONS` 里 | `HUMAN_ONLY` |
| 拒绝 merge | 动作 = merge | `MERGE_FORBIDDEN` |
| 拒绝 publish | 动作 = publish | `PUBLISH_FORBIDDEN` |
| 拒绝生产写 | 动作 = write_prod_data | `PROD_DATA_FORBIDDEN` |
| 拒绝改约束面 | 动作 = edit_constraint_plane | `CONSTRAINT_PLANE_READONLY` |

九个人类专属动作（`HUMAN_ONLY_ACTIONS`）：`merge_main` / `publish_external` / `deploy_prod` / `delete_data` / `migrate_data` / `rotate_secret` / `raise_budget` / `edit_guardlist` / `release`。

注册表校验（`validateFleet`）另外强制：任何角色 `can_merge` / `can_publish` / `can_write_prod_data` / `can_edit_constraint_plane` 为真 → 注册表失效；常驻 > 4 → `STANDING_LIMIT`；判官不是 L0 → `JUDGE_NOT_L0`；判官开 PR → `JUDGE_CAN_OPEN_PR`。

## 预算：BudgetLedger

`fleet/budget.js` 的 `BudgetLedger` 在 `.fleet/budget/<day>.json` 记每日账本（零新服务，文件系统 + advisory lock）。关键方法：

- **preflight(agent, estimatedUsd)**：在调用 provider **之前**决策。估算超出剩余额度 → `{ allowed: false, reasonCode: "BUDGET_EXCEEDED" }`。剩余额度 = min(舰队剩余额度, 该角色剩余额度)。
- **record(agent, actualUsd)**：实际花费入账。`verification=true` 时单独记入 `verification_usd`，让 20% 验证线可度量。
- **recordFailure(agent)**：连续失败计数。达到阈值（默认 3）→ 下次 preflight 返回 `DEGRADED_H3`（仍允许只读工作）。
- **verificationShare()**：验证花费 / 总花费。

预算上限来自 `fleet.yaml`：舰队每日 $10.00，常驻每日 $6.00（四个常驻合计 $5.80），验证占比 ≥ 20%，每角色 $0.30–$2.50。

成本模型：`fleet.yaml` 的 `cost_model="pangu-free"`——USD 成本恒为 0，真实约束是 token 配额（`fleet_daily_tokens` 3B/日）。所以预算分析以 token 为主、USD 仅作参考。

## 诚实边界（本页必须带，三端不得删）

- **治理引擎有实现、有测试，运行时只强制判官 `edit: deny`**：`src/` 里没有代码在运行时调用 `checkPermission()` / `preflight()` / `record()`；`fleet_budget` 工具只读快照。运行时 opencode 强制执行的只有判官的 `edit: deny`，其余边界（权限位、预算上限、人类专属动作）以 prompt 文本形式到达角色。不得写「治理已在运行时生效」。
- **20% 验证线定义两次且不强制**：`report.js` 的 `VERIFICATION_TARGET=0.2` 常量 ≠ `fleet.yaml` 的 `verification_share_min`；判官预算上限仅占 envelope 8%。不得写「验证占比已强制」。

## 为什么这是信任锚点

竞品（普通会话、AutoGen/CrewAI、纯 pstack）都没有把"越权 / 烧钱 / 自审"做成有函数、有测试、有账本的治理层。这是 nq.fleet 自己的、别人抄不走的资产。但它的价值建立在"运行时真的执行"之上——当前运行时只强制判官 `edit: deny`，所以叙事必须诚实：**引擎已实现、有测试，运行时边界在收窄中**。把这句讲清楚，比吹"治理运行时生效"更能建立信任。

## 来源

- 权限：`fleet/registry.js`（`checkPermission` / `validateFleet` / `HUMAN_ONLY_ACTIONS` / `isConstraintPlane`）
- 自治等级：`fleet/scope.js`
- 预算：`fleet/budget.js`（`BudgetLedger` / `preflight` / `record` / `verificationShare`）
- 运行时边界：`fleet/docs/architecture.md` §7
