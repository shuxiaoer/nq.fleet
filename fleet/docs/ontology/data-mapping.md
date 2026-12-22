# Data mapping — real nq.fleet sources → ontology instances

| 源（真实路径） | 实例类型 | id | 字段 |
|---|---|---|---|
| `fleet/fleet.yaml` budget | `Fleet` | `nq.fleet` | version（package.json）、cost_model、fleet_daily_usd=10、standing_daily_usd=6、verification_share_min=0.2、fleet_daily_tokens=3e9、standing_daily_tokens=1.67e9、updated_at |
| `fleet/fleet.yaml` roles | `FleetRole` | role.id（xiaomantou…panguan） | name、activation、human_owner、autonomy_max、daily_budget_usd、daily_budget_tokens、scorecard_dim、model_id=role.model、permissions、cadence、playbooks |
| `.fleet/runs/<run_id>/run.yaml` + `verdict.json` + `cost.json` | `FleetRun` | run_id | role_id、trigger、base、head、commit_sha、author、author_family、verdict、reason_code、degraded_independence、judge_id、has_cost（cost.json 是否存在）、criteria_passed/total、created_at |
| `verdict.json` findings[] | `FleetIssue` | `<run_id>:<criterion or index>` | run_id、criterion、severity、finding、evidence、fix、source="verdict.json" |
| `~/.local/share/opencode/opencode.db` `session`（`file:…?mode=ro`） | `FleetSession` | session.id | agent、model_id（model JSON $.id）、provider（$.providerID）、tokens_input/output/cache_read、cost、time_created/updated、avg_duration_s、reverts、source="opencode.db" |
| `opencode.db` `session` 聚合 `(provider, model)` | `FleetTokenUsage` | `tu:<provider>:<model>:all` | model_id、provider、window_start/end、session_count、tokens_input/output/cache_read、cost_usd、avg_session_s、reverts、tool_errors、tool_calls、err_pct（`part` join，`p.data LIKE '%"type":"tool"%'`，7 天窗口） |
| `opencode.db` 去重 `(provider, model)` | `FleetModel` | `<provider>/<model>` | provider、paid（provider ∈ {Go, opencode-go-ningque}）、sessions、tokens_*、cost_usd、err_pct、recommendation（drop-to-fallback / upshift / keep） |
| `~/.local/state/nq.fleet/dispatches.jsonl` | `FleetDispatch` | `<ts>:<sessionID>:<index>` | ts、session_id、category、subagent_type、guard_action、prompt_preview（≤300 字符）、outcome="unknown" |
| `.fleet/sessions/<id>/manifest.json` | `FleetSession` | session_id | task、base_branch、branch、files、status、created_at（若未在 opencode.db） |
| `fleet/fleet.yaml` budget（policy） | `FleetBudget` | `policy` | fleet_usd=10、fleet_tokens=3e9、verification_usd/tokens=0、verification_share=0、agents={}、source="fleet.yaml" |
| `.fleet/budget/<day>.json`（若存在） | `FleetBudget` | day | fleet_usd、verification_usd、fleet_tokens、verification_tokens、verification_share、agents |
| `.fleet/queue/overnight-queue.yaml`/`.json`（若存在） | `FleetQueueItem` | task.id | title、role、status、acceptance、priority |
| `.fleet/queue/waves.yaml`/`.json`（若存在） | `FleetWave` | wave.id | title、status、tasks、depends_on |

## 模型计费（opencode Go Plus）

- 计费 unit：每 1M tokens（input / output / cache read 分价）；Go、Go Plus、Go Teams 同价。
- Go Plus：$40/月；模型月度额度按 list price 的 $ 计（Gemini 4 Argon $60、GLM-5.3-Flash $180、DeepSeek V4.1 Flash $200 等）。
- 真源：`https://opencode.ai/console/go`；`fleet/ontology_extract.py` 的 `GO_PRICING` 保存单价与额度。
- `FleetModel` / `FleetTokenUsage` 增加 `plan`、`billing_unit`、`input_price`、`output_price`、`cache_read_price`、`monthly_limit_usd`、`estimated_cost_usd`、`allowance_pct`、`pricing_source`；`FleetRole` 增加 `plan`、`billing_unit`、`estimated_cost_usd`。
- `estimated_cost_usd = tokens_input/1e6*input + tokens_output/1e6*output + tokens_cache_read/1e6*cache_read`，由真实 opencode.db 用量计算；`pangu`/`H` lane 在 `cost_model=pangu-free` 下免费。

## 当前实测计数

| 类型 | 行数 |
|---|---|
| Fleet | 1 |
| FleetRole | 10 |
| FleetRun | 3 |
| FleetIssue | 2 |
| FleetSession | 1194 |
| FleetTokenUsage | 51 |
| FleetModel | 51 |
| FleetBudget | 1 |
| FleetDispatch | 327 |
| FleetQueueItem | 0 |
| FleetWave | 0 |

`FleetQueueItem`/`FleetWave` 为 0 是真实空态：本 checkout 没有 `.fleet/queue/`。
不编造行；dashboard 显示 "no queue/wave state files present"。

## 只读保证

- `opencode.db` 以 `file:…?mode=ro` 打开。
- 不写 `.fleet/`、`fleet.yaml`、`opencode.db`、`dispatches.jsonl`。
- 只写 `.fleet/ontology/` 与 `fleet/docs/`。
- 本体注册键 `Fleet*`，不覆盖 ontoloom 既有 `Role`/`Task`。
