# nq.fleet 运营优化分析（基于 ontoloom 本体 / OLDK 查询）

- 生成：2026-12-19 14:46 UTC
- 数据源：fleet/ontology_extract.py → ontoloom.instance → fleet/ontology_query.py（OLDK）
- 范围：只读；不改 nq.fleet 插件核心定位。

## 结论

共 13 项可执行优化，按 P1/P2/P3 排序。P1 三项都是“数据没有落盘/没有闭环”，它们让 dashboard 只能显示策略值而非真实运营值；P2 是治理与模型调优；P3 是结构清理。

## 清单

| # | 优先级 | 发现 | 证据（真实数据/代码） | 建议 |
|---|---|---|---|---|
| F1 | P1 | Budget ledger is never written; spend and verification share are invisible | fleet/fleet.yaml sets verification_share_min=0.2 and fleet_daily_tokens=3e9, but .fleet/budget/ has no <day>.json files. BudgetLedger.record/preflight/recordFailure have zero production callers (fleet/budget.js; only tests call them). fleet_budget therefore reports $0.00 forever. | Wire BudgetLedger.record into the judge/run completion path and persist per-day ledgers; then the dashboard can show real verification share. |
| F2 | P1 | Run ledgers are incomplete: no cost.json / actions.jsonl / evidence in production | .fleet/runs/ambition-injection-20261210/ has run.yaml, verdict.json, receipt.json, plan.md, verification.md but no cost.json. ledger.js REQUIRED_FILES requires run.yaml, plan.md, actions.jsonl, verdict.json, cost.json; only verdict.json is written by the production judge path (fleet/judge.js -> writeVerdict). | Record cost and evidence at run completion; make fleet_ledger's completeness gate a real precondition for a PASS verdict. |
| F3 | P1 | Dispatch ledger has no outcome; cannot measure judge PASS per dispatch | 378/378 rows in ~/.local/state/nq.fleet/dispatches.jsonl carry only ts, sessionID, category, subagent_type, guardAction, promptPreview. There is no outcome/verdict field, so the dashboard records every row as 'unknown'. | Add an outcome field (verdict/receipt hash) to the dispatch row when the child session completes; join to verdict.json by run_id. |
| F4 | P2 | Judge independence is degraded and only advisory | ambition-injection-20261210/verdict.json has degraded_independence=true: author_family (pangu) == judge_family (pangu); the separate fleet-panguan judge subagent stalled 8m29s and was cancelled. All 10 roles run on the same provider family. | Make degraded_independence a hard gate in the merge path (reject a degraded verdict), and record the judge family in the receipt. |
| F5 | P2 | Verification share is 0% against a 20% policy floor | fleet.yaml verification_share_min=20%; no .fleet/budget/<day>.json exists, so verification_usd/verification_tokens are 0. The dashboard shows the policy but cannot show actual verification spend. | Track verification-tagged spend separately in the budget ledger and expose it in fleet_report; gate merges on the 20% line. |
| F6 | P2 | Model lanes are concentrated and some have high tool-error rates | Top lanes by tokens_out: pangu/Pangu_505B_ultra (35543146 tok, 6.51%), H/Pangu_505B_ultra (7220154 tok, 3.53%), opencode-go-01/qwen3.8-flash (5176435 tok, 0.0%). Lanes above 5% tool errors: H/glm-5.3-flash 50.0%, pangu/Pangu_505B_ultra 6.51%. Source: opencode.db session/part aggregate (fleet/monitor.py semantics). | Apply monitor.py recommendations: drop-to-fallback for paid lanes with a free twin; upshift or investigate lanes above 5% errors. |
| F13 | P2 | Go Plus billing is measurable; watch allowance, not just the dollar estimate | Go Plus lanes: opencode-go-ningque/deepseek-v4.1-flash $34.90 (17.5% of $200), opencode-go-ningque/glm-5.3-flash $10.54 (5.9% of $180), opencode-go-ningque/deepseek-v4-pro $7.94 (13.2% of $60); estimated total $54.20. Prices are opencode Go list prices per 1M tokens (input/output/cache read); usage is real opencode.db tokens. Source: https://opencode.ai/console/go. | Alert when a lane crosses 80% of its monthly allowance; compare the $40/mo Go Plus plan against pay-as-you-go at this usage. |
| F7 | P3 | The overnight queue and wave engine are defined but unused | fleet/queue.js and fleet/waves.js implement a full queue + wave state machine, but .fleet/queue/ has no overnight-queue.yaml or waves.yaml; fleet_queue only supports list/set_status and fleet_waves only reads. addTask/addWave have no production callers. | Either wire the queue into the loop (fleet_queue add / wave gates) or mark it experimental in the dashboard so the empty state is not mistaken for a bug. |
| F8 | P2 | Most registered roles have no recorded run | Roles with zero runs in .fleet/runs: xiaomantou, tingtingyuli, zhuomuniao, luban, moke, huashi, suanpan, maotouying, panguan. Only the ambition-injection run has a complete verdict; the other two dirs are probe reports. | Record a run for every dispatched role (even failed ones) so the role table is not mostly empty; otherwise the registry overstates active capacity. |
| F9 | P2 | The receipt hash chain is per-call and not durable | fleet/judge.js constructs a new ReceiptLedger() per judge() call, so prev_hash is always empty and chain_valid is trivially true. Receipts survive only embedded in verdict.json; there is no durable receipt ledger across runs. | Persist a receipt ledger (hash chain) across runs and expose it in the dashboard; make fleet_judge verify the chain. |
| F10 | P2 | HITL detection misses reason codes with suffixes | fleet/report.js collectHitl uses an exact-match Set HITL_REASONS; fleet/judge.js emits 'JUDGE_UNAVAILABLE: <msg>' and budget codes TOKEN_BUDGET_EXCEEDED / DEGRADED_H3 that are not in the set, so those runs never reach the human queue. | Match reason codes by prefix and add the missing codes; add a regression test with a suffixed reason. |
| F11 | P3 | Module defaults and tool wiring resolve different data roots | ledger.js/budget.js/queue.js/waves.js/report.js default to fleet/<runs|budget|queue|daily> (the package dir), while fleet/tools.js overrides to <worktree>/.fleet/. The header comments say .fleet/. On disk .fleet/budget and .fleet/queue are absent. | Make fleetDataDir() the single root and delete the package-dir defaults; add a check that resolves the same path in both call paths. |
| F12 | P2 | Role prompts have no content hash and compaction has no re-projection | fleet/agents.js builds role prompts as static strings at init; src/index.js has an experimental.session.compacting hook but only re-injects sticky/loop context. There is no promptHash(role) and no goal/decision re-projection after compaction. | Add promptHash(role) and extend the compacting hook to re-read goal + decision log; this is the cheapest anti-drift/anti-rework win. |

## 详细说明

### F1 · Budget ledger is never written; spend and verification share are invisible（P1）
- 证据：fleet/fleet.yaml sets verification_share_min=0.2 and fleet_daily_tokens=3e9, but .fleet/budget/ has no <day>.json files. BudgetLedger.record/preflight/recordFailure have zero production callers (fleet/budget.js; only tests call them). fleet_budget therefore reports $0.00 forever.
- 建议：Wire BudgetLedger.record into the judge/run completion path and persist per-day ledgers; then the dashboard can show real verification share.

### F2 · Run ledgers are incomplete: no cost.json / actions.jsonl / evidence in production（P1）
- 证据：.fleet/runs/ambition-injection-20261210/ has run.yaml, verdict.json, receipt.json, plan.md, verification.md but no cost.json. ledger.js REQUIRED_FILES requires run.yaml, plan.md, actions.jsonl, verdict.json, cost.json; only verdict.json is written by the production judge path (fleet/judge.js -> writeVerdict).
- 建议：Record cost and evidence at run completion; make fleet_ledger's completeness gate a real precondition for a PASS verdict.

### F3 · Dispatch ledger has no outcome; cannot measure judge PASS per dispatch（P1）
- 证据：378/378 rows in ~/.local/state/nq.fleet/dispatches.jsonl carry only ts, sessionID, category, subagent_type, guardAction, promptPreview. There is no outcome/verdict field, so the dashboard records every row as 'unknown'.
- 建议：Add an outcome field (verdict/receipt hash) to the dispatch row when the child session completes; join to verdict.json by run_id.

### F4 · Judge independence is degraded and only advisory（P2）
- 证据：ambition-injection-20261210/verdict.json has degraded_independence=true: author_family (pangu) == judge_family (pangu); the separate fleet-panguan judge subagent stalled 8m29s and was cancelled. All 10 roles run on the same provider family.
- 建议：Make degraded_independence a hard gate in the merge path (reject a degraded verdict), and record the judge family in the receipt.

### F5 · Verification share is 0% against a 20% policy floor（P2）
- 证据：fleet.yaml verification_share_min=20%; no .fleet/budget/<day>.json exists, so verification_usd/verification_tokens are 0. The dashboard shows the policy but cannot show actual verification spend.
- 建议：Track verification-tagged spend separately in the budget ledger and expose it in fleet_report; gate merges on the 20% line.

### F6 · Model lanes are concentrated and some have high tool-error rates（P2）
- 证据：Top lanes by tokens_out: pangu/Pangu_505B_ultra (35543146 tok, 6.51%), H/Pangu_505B_ultra (7220154 tok, 3.53%), opencode-go-01/qwen3.8-flash (5176435 tok, 0.0%). Lanes above 5% tool errors: H/glm-5.3-flash 50.0%, pangu/Pangu_505B_ultra 6.51%. Source: opencode.db session/part aggregate (fleet/monitor.py semantics).
- 建议：Apply monitor.py recommendations: drop-to-fallback for paid lanes with a free twin; upshift or investigate lanes above 5% errors.

### F13 · Go Plus billing is measurable; watch allowance, not just the dollar estimate（P2）
- 证据：Go Plus lanes: opencode-go-ningque/deepseek-v4.1-flash $34.90 (17.5% of $200), opencode-go-ningque/glm-5.3-flash $10.54 (5.9% of $180), opencode-go-ningque/deepseek-v4-pro $7.94 (13.2% of $60); estimated total $54.20. Prices are opencode Go list prices per 1M tokens (input/output/cache read); usage is real opencode.db tokens. Source: https://opencode.ai/console/go.
- 建议：Alert when a lane crosses 80% of its monthly allowance; compare the $40/mo Go Plus plan against pay-as-you-go at this usage.

### F7 · The overnight queue and wave engine are defined but unused（P3）
- 证据：fleet/queue.js and fleet/waves.js implement a full queue + wave state machine, but .fleet/queue/ has no overnight-queue.yaml or waves.yaml; fleet_queue only supports list/set_status and fleet_waves only reads. addTask/addWave have no production callers.
- 建议：Either wire the queue into the loop (fleet_queue add / wave gates) or mark it experimental in the dashboard so the empty state is not mistaken for a bug.

### F8 · Most registered roles have no recorded run（P2）
- 证据：Roles with zero runs in .fleet/runs: xiaomantou, tingtingyuli, zhuomuniao, luban, moke, huashi, suanpan, maotouying, panguan. Only the ambition-injection run has a complete verdict; the other two dirs are probe reports.
- 建议：Record a run for every dispatched role (even failed ones) so the role table is not mostly empty; otherwise the registry overstates active capacity.

### F9 · The receipt hash chain is per-call and not durable（P2）
- 证据：fleet/judge.js constructs a new ReceiptLedger() per judge() call, so prev_hash is always empty and chain_valid is trivially true. Receipts survive only embedded in verdict.json; there is no durable receipt ledger across runs.
- 建议：Persist a receipt ledger (hash chain) across runs and expose it in the dashboard; make fleet_judge verify the chain.

### F10 · HITL detection misses reason codes with suffixes（P2）
- 证据：fleet/report.js collectHitl uses an exact-match Set HITL_REASONS; fleet/judge.js emits 'JUDGE_UNAVAILABLE: <msg>' and budget codes TOKEN_BUDGET_EXCEEDED / DEGRADED_H3 that are not in the set, so those runs never reach the human queue.
- 建议：Match reason codes by prefix and add the missing codes; add a regression test with a suffixed reason.

### F11 · Module defaults and tool wiring resolve different data roots（P3）
- 证据：ledger.js/budget.js/queue.js/waves.js/report.js default to fleet/<runs|budget|queue|daily> (the package dir), while fleet/tools.js overrides to <worktree>/.fleet/. The header comments say .fleet/. On disk .fleet/budget and .fleet/queue are absent.
- 建议：Make fleetDataDir() the single root and delete the package-dir defaults; add a check that resolves the same path in both call paths.

### F12 · Role prompts have no content hash and compaction has no re-projection（P2）
- 证据：fleet/agents.js builds role prompts as static strings at init; src/index.js has an experimental.session.compacting hook but only re-injects sticky/loop context. There is no promptHash(role) and no goal/decision re-projection after compaction.
- 建议：Add promptHash(role) and extend the compacting hook to re-read goal + decision log; this is the cheapest anti-drift/anti-rework win.

## 与 dashboard 的关系

dashboard 的 KPI 与表格直接消费本文件的证据：预算策略行、runs 的 has_cost、dispatches 的 outcome=unknown、degraded_independence、模型 err%、queue/waves 空态。
本文件是 committed 文档；dashboard 与 queries.json 在 .fleet/ontology/（gitignored）。
