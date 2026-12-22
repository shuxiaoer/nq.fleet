# OLDK query contract

`fleet/ontology_query.py` 用 `FleetTransport`（实现 `oldk.get/search/links/traverse`
语义，但不 seed 公安 demo、不调 `ensure_registry_loaded()`）包装 `Registry`，
再交给 `OLDK`。以下 Q1–Q13 是门禁断言，全部必须返回真实行。

| # | 查询 | 期望 |
|---|---|---|
| Q1 | `search("Fleet")` | 1 行，name=`nq.fleet` |
| Q2 | `search("FleetRole", limit=100)` | 10 行，含 小馒头、寕缺、亭亭玉立、啄木鸟、鲁班、墨客、画师、算盘、猫头鹰、判官 |
| Q3 | `get("FleetRole","ningque")` | human_owner=董事长、autonomy_max=L2、model_id=H/Pangu_505B_ultra |
| Q4 | `links("FleetRole","ningque","has_run")` | ≥1，含 ambition-injection-20261210 |
| Q5 | `get("FleetRun","ambition-injection-20261210")` | verdict=PASS、degraded_independence=true、has_cost=false |
| Q6 | `traverse("Fleet","nq.fleet","has_run",depth=1)` | ≥3 个 run |
| Q7 | `search("FleetTokenUsage")` | ≥1 且 tokens_output>0 |
| Q8 | `search("FleetModel")` | ≥1 且 provider/name 非空 |
| Q9 | `search("FleetIssue")` | ≥1 且 finding 含 `.gitignore` |
| Q10 | `search("FleetDispatch", limit=1000)` | ≥300 且全部 outcome=unknown |
| Q11 | `search("FleetBudget")` | ≥1 且含 id=policy |
| Q12 | `search("FleetWave")` | 0（真实空态） |
| Q13 | `search("FleetQueueItem")` | 0（真实空态） |

## 实测

| 查询 | 计数 |
|---|---|
| Q1 | 1 |
| Q2 | 10 |
| Q3 | 1 |
| Q4 | 1 |
| Q5 | 1 |
| Q6 | 3 |
| Q7 | 51 |
| Q8 | 51 |
| Q9 | 2 |
| Q10 | 327 |
| Q11 | 1 |
| Q12 | 0 |
| Q13 | 0 |

## 语义

- `get`：`Registry.by_id` + 类型校验。
- `search`：`by_object_type` + 精确字段过滤 + `q` 对 name/id 的子串 + `limit`。
- `links`：读实例的 `_links`，用 `by_id` 解析 target。
- `traverse`：BFS，`depth` 限制 + `seen` 去重。

`FleetTransport` 只读：不调用 `store.bulk_upsert`、不 `upsert_indexed`、不 seed。
