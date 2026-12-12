# Why Governance

> 回答：为什么 AI 编队需要权限/预算/判官？
> 署名: 墨客（fleet-moke）· 事实真源: fleet/registry.js / budget.js / judge.js
> 同源组: S2
> 事实基线：本页数字/机制可回溯 `fleet/registry.js`、`fleet/budget.js`、`fleet/judge.js`、`fleet/receipt.js`、`fleet/scope.js`。源码改了本页跟着改。

## 一句话

一个会调 LLM 的 Agent 有两个结构性风险：它可能越权（merge、发布、写生产数据、改自己的规则），它可能烧钱（无上限调用 provider）。nq.fleet 的治理层把这两件事从"靠自觉"变成"有函数、有测试、有账本"——作者 ≠ 判官，没有证据的"完成"不算完成。

## 风险一：越权

一个普通会话的 Agent 拥有会话的全部权限。它想 merge 就能 merge，想改约束就能改约束。AI 编队里多个角色并行时，这个风险被放大：任何一个角色越界，整条链的产出都不可信。

nq.fleet 的处理（`fleet/registry.js` + `fleet/scope.js`）：

- **自治上限 L0–L3**：`autonomy_max` 是天花板。`checkPermission` 拒绝任何要求更高等级的动作，且对所有角色拒绝 L3。
  - L0 Observe：读、审计、报告
  - L1 Recommend：提方案、开 PR
  - L2 Act with approval：边界内端到端执行
  - L3 Act autonomously：定义在 `fleet/scope.js`，不授予任何角色；注册表拒绝申请 L3 的角色
- **五个权限位**：`can_open_pr` / `can_merge` / `can_publish` / `can_write_prod_data` / `can_edit_constraint_plane`。`validateFleet` 在角色设了后四个任一时让注册表失效。
- **九个人类专属动作**：`merge_main` / `publish_external` / `deploy_prod` / `delete_data` / `migrate_data` / `rotate_secret` / `raise_budget` / `edit_guardlist` / `release`，一律返回 `HUMAN_ONLY`。
- **约束面只读**：`fleet/fleet.yaml` 和 `opencode.jsonc` 对每个角色只读。

## 风险二：烧钱

一个无上限的 Agent 可以在一夜之间烧光预算，而产出可能一文不值。

nq.fleet 的处理（`fleet/budget.js`）：

| 天花板 | 值 | 来源 |
|---|---|---|
| 舰队每日 | $10.00 | `budget.fleet_daily_usd` |
| 常驻角色每日 | $6.00 | `budget.standing_daily_usd`（四个常驻合计 $5.80） |
| 验证占比 | ≥ 20% | `budget.verification_share_min` |
| 每角色每日 | $0.30 – $2.50 | 每角色 `daily_budget_usd` |

`fleet/budget.js` 在 `.fleet/budget/` 记每日账本，并提供预检：估算超出剩余额度时，在调用 provider 之前返回 `BUDGET_EXCEEDED`。连续三次失败把 agent 标 `DEGRADED_H3`（仍允许只读工作）。验证花费单独追踪，让 20% 线可度量。

## 风险三：作者自审

最危险的不是 Agent 越权，是"完成"不可信。一个 Agent 说"我做完了"，你凭什么信？如果验证者就是作者本人，回执再漂亮也没用。

nq.fleet 的处理（`fleet/judge.js` + `fleet/receipt.js`）：

- **作者 ≠ 判官**：`author_id == judge_id` → 直接 FAIL，`reason_code=JUDGE_IS_AUTHOR`。
- **家族独立**：判官模型家族 ≠ 作者家族；单家族时标 `degraded_independence`，结果不得用于自动合并。
- **只认制品**：输入是 diff / 证据 / 验收标准；作者的总结不算证据。证据为空 → FAIL，`reason_code=EVIDENCE_EMPTY`。
- **SHA 绑定**：只对 `commit_sha` 对应的 diff 负责；head 变了 → FAIL，`reason_code=STALE_RECEIPT`。
- **fail-closed**：判官不可用、超时、输出无法解析 → 一律 FAIL，不是"默认通过"。
- **回执链**：`prev_hash` 链接、离线可验（`fleet/receipt.js`）。

## 诚实边界（本页必须带，三端不得删）

治理层是真引擎、有测试，但**运行时执行边界比 prompt 文本窄**：

- **运行时只强制判官 `edit: deny`**：opencode 在运行时强制执行的只有这一条。其余边界（权限位、预算上限、人类专属动作）以 prompt 文本形式到达角色，`src/` 里没有运行时调用者去调 `checkPermission()` / `preflight()` / `record()`。不得写「治理已在运行时生效」。
- **判官是关键词引擎**：`fleet/judge.js` 默认走确定性关键词匹配（`fleet/engine.js`），不是语义理解。语义判官委托给 plugin 层 LLM（`fleet-panguan`），两者之间无代码衔接。不得写「判官能理解语义」。
- **20% 验证线定义两次且不强制**：`report.js` 的 `VERIFICATION_TARGET=0.2` 常量 ≠ `fleet.yaml` 的 `verification_share_min`；判官上限仅占 envelope 8%。不得写「验证占比已强制」。

## 为什么这是信任锚点

竞品（普通会话、AutoGen/CrewAI、纯 pstack）都没有把"越权 / 烧钱 / 自审"这三件事做成有函数、有测试、有账本的治理层。这是 nq.fleet 自己的、别人抄不走的资产。但它的价值建立在"运行时真的执行"之上——当前运行时只强制判官 `edit: deny`，所以叙事必须诚实：**引擎已实现、有测试，运行时边界在收窄中**。把这句讲清楚，比吹"治理运行时生效"更能建立信任。

## 来源

- 权限/自治：`fleet/registry.js`、`fleet/scope.js`
- 预算：`fleet/budget.js`
- 判官/回执：`fleet/judge.js`、`fleet/receipt.js`、`fleet/engine.js`
- 运行时边界：`fleet/docs/architecture.md` §7
