# nq.fleet Fleet Ontology

> **Status: optional advanced feature.** The nq.fleet opencode plugin runs
> fully without this dashboard — 10 roles, 60 skills, 22 playbooks, 15 tools,
> `/pstack-loop`, the judge, and the budget engine. The dashboard is a read-only
> inspection surface; the fleet does not import it. Only run it if you want the
> operational view, and only where `ontoloom` + Postgres are available.

只读运营 dashboard 的本体设计。12 个 `Fleet*` ObjectType 注册到 ontoloom，
真实 nq.fleet 状态写入 Postgres `ontoloom.instance`，dashboard 通过 OLDK
（`FleetTransport` over `Registry`）读取。

## 为什么是 `Fleet*` 前缀

`ontoloom.instance` 与 TOGAF `ONTOLOGY_REGISTRY` 已有 `Role`（21 行）和
`Task`（1 行）。直接用这两个名字会覆盖共享定义、把 fleet 行混进现有数据。
因此注册键一律 `Fleet*`，展示名仍可用 Role/Run/Task。

## 类与关系

| 键 | 展示名 | 关键属性 | 出边 |
|---|---|---|---|
| `Fleet` | Fleet | name, version, cost_model, fleet_daily_usd/tokens, verification_share_min | has_role/has_run/has_task/has_session/has_token_usage/has_budget/has_model/has_wave/has_queue_item/has_issue/has_dispatch |
| `FleetRole` | Role | name, activation, human_owner, autonomy_max, daily_budget_usd/tokens, model_id, permissions, cadence, playbooks, plan, billing_unit, estimated_cost_usd | has_run, has_dispatch, uses_model, has_token_usage, has_budget, has_task |
| `FleetRun` | Run | name=run_id, role_id, trigger, base/head, commit_sha, verdict, reason_code, degraded_independence, has_cost, criteria_passed/total | by_role, has_issue, has_token_usage, uses_model |
| `FleetTask` | Task | name=title, role_id, status, acceptance, priority, source | by_role, in_wave, has_issue |
| `FleetSession` | Session | name=session_id, agent, model_id, provider, tokens_input/output/cache_read, cost, time_created/updated, avg_duration_s, reverts | by_role, uses_model, has_token_usage |
| `FleetTokenUsage` | TokenUsage | name=tu:provider:model:all, model_id, provider, window_start/end, session_count, tokens_*, cost_usd, avg_session_s, reverts, tool_errors, tool_calls, err_pct, plan, billing_unit, input_price, output_price, cache_read_price, monthly_limit_usd, estimated_cost_usd, allowance_pct, pricing_source | by_model, by_role |
| `FleetBudget` | Budget | name=day 或 policy, fleet_usd, verification_usd, fleet_tokens, verification_tokens, verification_share, agents | by_role |
| `FleetModel` | Model | name=provider/model, provider, paid, sessions, tokens_*, cost_usd, err_pct, recommendation, plan, billing_unit, input_price, output_price, cache_read_price, monthly_limit_usd, estimated_cost_usd, allowance_pct, pricing_source | used_by_role, has_token_usage, has_session |
| `FleetWave` | Wave | name=wave id, title, status, tasks, depends_on | has_task, depends_on |
| `FleetQueueItem` | QueueItem | name=title, role_id, status, acceptance, priority | by_role, in_wave |
| `FleetIssue` | Issue | name=run:criterion, run_id, criterion, severity, finding, evidence, fix, source | from_run |
| `FleetDispatch` | Dispatch | name=ts:session:index, ts, session_id, category, subagent_type, guard_action, prompt_preview, outcome=unknown | by_role, in_session |

```mermaid
classDiagram
    class Fleet
    class FleetRole
    class FleetRun
    class FleetTask
    class FleetSession
    class FleetTokenUsage
    class FleetBudget
    class FleetModel
    class FleetWave
    class FleetQueueItem
    class FleetIssue
    class FleetDispatch
    Fleet --> FleetRole : has_role
    Fleet --> FleetRun : has_run
    Fleet --> FleetSession : has_session
    Fleet --> FleetTokenUsage : has_token_usage
    Fleet --> FleetBudget : has_budget
    Fleet --> FleetModel : has_model
    FleetRole --> FleetRun : has_run
    FleetRole --> FleetModel : uses_model
    FleetRun --> FleetIssue : has_issue
    FleetRun --> FleetRole : by_role
    FleetSession --> FleetModel : uses_model
    FleetSession --> FleetTokenUsage : has_token_usage
    FleetTokenUsage --> FleetModel : by_model
    FleetModel --> FleetRole : used_by_role
    FleetBudget --> FleetRole : by_role
    FleetWave --> FleetTask : has_task
    FleetQueueItem --> FleetRole : by_role
    FleetIssue --> FleetRun : from_run
    FleetDispatch --> FleetRole : by_role
    FleetDispatch --> FleetSession : in_session
```

## 数据映射

见 [data-mapping.md](data-mapping.md)。真实源：

- `fleet/fleet.yaml` → Fleet / FleetRole / FleetBudget(policy)
- `.fleet/runs/<run_id>/` → FleetRun / FleetIssue
- `~/.local/share/opencode/opencode.db`（只读）→ FleetSession / FleetTokenUsage / FleetModel
- `~/.local/state/nq.fleet/dispatches.jsonl` → FleetDispatch
- `.fleet/sessions/<id>/manifest.json` → FleetSession（若未在 opencode.db）
- `.fleet/queue/*`、`.fleet/budget/*` → FleetQueueItem / FleetWave / FleetBudget（当前为空，不编造）

## OLDK 查询契约

见 [queries.md](queries.md)。Q1–Q13 全部通过：
`search("FleetRole")` 返回 10 个具名角色；`get("FleetRun","ambition-injection-20261210")`
返回 PASS / degraded_independence=true / has_cost=false；
`links("FleetRole","ningque","has_run")` 至少 1 条；
`traverse("Fleet","nq.fleet","has_run",depth=1)` ≥3；
`search("FleetDispatch")` ≥300 且 outcome=unknown；
`FleetWave`/`FleetQueueItem` 为空。

## 可视化与快速查询

- 本体图：`python3 fleet/ontology_explorer.py` → `.fleet/ontology/ontology.html`（SVG 类图 + 类/关系表 + 真实实例样本）。
- 本地服务后访问：`http://127.0.0.1:8092/ontology.html`（本体）与 `http://127.0.0.1:8092/dashboard.html`（运营看板）。
- Showcase deck：`python3 fleet/deck.py` → `.fleet/ontology/deck.html`；访问 `http://127.0.0.1:8092/deck.html`（16 页，← → 翻页，O 总览，F 全屏；含 G1–G15 公众号文章索引）。
- 快速查询（OLDK over Registry，只读）：
  - `python3 fleet/ontology.py --find FleetRole`
  - `python3 fleet/ontology.py --find FleetRole --where autonomy_max=L2`
  - `python3 fleet/ontology.py --get FleetRole ningque`
  - `python3 fleet/ontology.py --links FleetRole ningque --rel has_run`
  - `python3 fleet/ontology.py --traverse Fleet nq.fleet --rel has_run --depth 1`

## Billing（opencode Go Plus）

- 计费 unit：**每 1M tokens**（input / output / cache read 分价）；Go、Go Plus、Go Teams 单价相同。
- Go Plus：**$40/月**；每个模型有月度额度（按 list price 的 $ 计，如 Gemini 4 Argon $60、GLM-5.3-Flash $180、DeepSeek V4.1 Flash $200）。
- 价表真源：`https://opencode.ai/console/go`（`fleet/ontology_extract.py` 的 `GO_PRICING`）。
- `pangu`/`H` lane 在 `cost_model=pangu-free` 下免费；`estimated_cost_usd` 由真实 token 用量计算，不是 mock。
- dashboard 的 Billing 表 + 角色/模型表的 Est. cost 列消费这些字段。

## 运行

```bash
python3 fleet/ontology.py --all
# = --load --query --dashboard --report --verify
```

产物：

- `.fleet/ontology/queries.json`（Q1–Q13 真实行）
- `.fleet/ontology/dashboard.html`（只读静态页面）
- `.fleet/ontology/counts.json`（门禁计数）
- `fleet/docs/ops/ontology-optimization-2026-12-19.md`（12 项优化，committed）

## 故障排查

- `ModuleNotFoundError: No module named 'domains.ontoloom'`：用 kernel venv `/Volumes/codebase/ontonexus/.venv/bin/python`，不要用系统 `python3`。
- `store.db_available()` 为 false：启动 Postgres（本工作区默认 `127.0.0.1:6436`，库 `ontoloom`，用户 `root`，密码空）。
- `ModuleNotFoundError: psycopg2` / `yaml`：在 kernel venv 里安装。
- 以上只影响 `python3 fleet/ontology.py`；看板是可选的，不影响 opencode 插件的舰队功能。

## 只读边界

- dashboard 是独立 Python 脚本生成的静态 HTML；不进入 `src/`、不改插件核心、不新增常驻服务。
- 不写 `.fleet/`、`fleet.yaml`、`opencode.db` 等源数据；只写 `.fleet/ontology/` 与 committed 文档。
- 页面无 JavaScript、无 `<form>`、无 `fetch(`、无外部资源；可选本地 `http.server` 仅用于查看。
- 本体注册表键 `Fleet*` 不覆盖 ontoloom 既有 `Role`/`Task`。
