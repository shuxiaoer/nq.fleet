# Judge And Receipts

> 回答：判官怎么工作？SHA 回执是什么？
> 署名: 墨客（fleet-moke）· 事实真源: fleet/judge.js / engine.js / receipt.js
> 同源组: S6
> 事实基线：本页机制可回溯 `fleet/judge.js`（判官闸序列）、`fleet/engine.js`（确定性引擎）、`fleet/receipt.js`（回执链）。源码改了本页跟着改。

## 一句话

判官（`fleet-panguan`）是独立裁决席：不写代码、不改文件、不合并，只判断"这次变更是否满足验收标准"。作者 ≠ 判官，没有证据的"完成"不算完成，判官不可用时一律 FAIL（fail-closed）。每份裁决带一张回执，绑定 commit SHA，离线可验。

## 判官的闸序列（judge.js）

`judge(req)` 按顺序过这些闸，任一不过即 FAIL：

| 序 | 闸 | 条件 | reason_code |
|---|---|---|---|
| 1 | 作者 ≠ 判官 | `author_id == judge_id` | `JUDGE_IS_AUTHOR` |
| 2 | 只认制品证据 | 证据为空或无 hash | `EVIDENCE_EMPTY` |
| 3 | 引擎可运行 | 引擎抛错 | `JUDGE_UNAVAILABLE: ...` |
| 4 | 输出可解析 | verdict 不是 PASS/FAIL | `JUDGE_INVALID_OUTPUT` |
| 5 | fail-closed | 以上任一 | 一律 FAIL，不是默认通过 |

家族独立：`author_family == judge_family` 时标 `degraded_independence=true`，该结果不得用于自动合并。

## 判官是关键词引擎，不是语义（engine.js）

这是必须诚实讲的边界。`fleet/engine.js` 默认用 `DeterministicEngine`：

- 把验收标准（criterion）分词（只保留 ≥3 字符的英文数字 token，去停用词），在证据文本里做子串匹配。
- 内置三条特殊判据：`constraint_plane_untouched`（查 diff 路径是否碰约束面）、`ci_green`（证据含 green/passed/ok/success 等）、`diff_is_small_and_justified`（diff ≤ 200 行且有证据）。
- `LLMEngine` 是一个 fail-closed 桩——调用它只返回 `{ verdict: "FAIL", reason_code: "LLM_UNAVAILABLE" }`。Fleet 自己从不调用模型做语义判断。

所以：判官能确定性核对"证据里有没有匹配标准的词"，但不能理解证据的意思。语义判断委托给 plugin 层 LLM（`fleet-panguan` 角色），两者之间无代码衔接。

## 回执链（receipt.js）

`ReceiptLedger.emit(...)` 生成回执：

- 字段：`id` / `ts` / `subject`（判官 id）/ `act_chain`（作者链）/ `action` / `resource`（run id）/ `decision`（PASS/FAIL）/ `reason_code` / `input_digest`（diff + 证据 hash + 验收标准的规范 JSON 的 sha256）/ `metadata`（含 `commit_sha`、作者/判官家族、`degraded_independence`）/ `prev_hash`。
- `hash` = 回执体的 sha256（排除 hash 和 sig 字段）；`prev_hash` 指向上一份回执，形成链。
- `verify(receipt)`：重算 hash 比对，离线可验。
- `chain_valid(receipts)`：校验整链的 prev_hash 链接 + 每份 hash。
- `isStale(receipt, currentSha)`（judge.js）：回执绑定的 commit 与当前 head 不一致 → 过期。

## 诚实边界（本页必须带，三端不得删）

- **判官是关键词引擎，不是语义**：`DeterministicEngine` 做子串匹配，`LLMEngine` 是 fail-closed 桩。不得写「判官理解语义 / 智能验证代码」。要写「确定性关键词引擎 + SHA 回执；语义判官委托 plugin 层 LLM（fleet-panguan），两者无代码衔接」。
- **回执 commit_sha 可空**：`isStale` 只在 `commit_sha` 非空时才判定过期；空 SHA 时永不返回 true。不得写「SHA 绑定强制」。
- **证据是调用方提供的自由文本**：`fleet_judge` 工具自己 hash 每条证据行，引擎从不看真实产物。不得写「判官核验了真实产物」。

## 为什么经得起推敲

"作者 ≠ 判官 + 只认制品 + fail-closed + SHA 回执"这四条，是把"完成"从自评变成可机器否定的最小结构。它不靠模型自觉，靠闸序列。诚实讲它的边界（关键词级、SHA 可空），比吹"AI 自我验证保证代码质量"更能建立信任——因为懂行的人一看就知道你没吹。

## 来源

- 判官闸序列：`fleet/judge.js`（`judge` / `judgeSwarm` / `isStale`）
- 确定性引擎：`fleet/engine.js`（`DeterministicEngine` / `LLMEngine`）
- 回执链：`fleet/receipt.js`（`ReceiptLedger` / `verify` / `chain_valid`）
