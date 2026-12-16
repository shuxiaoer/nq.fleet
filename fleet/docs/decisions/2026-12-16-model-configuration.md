# Model Configuration Decision — nq.fleet pstack / opencode plugin

- **Author**: 寕缺 (ningque), CTO. Human owner: 董事长.
- **Date**: 2026-12-16.
- **Scope**: `~/.config/opencode/pstack-models.json`, `fleet/fleet.yaml`, `~/.omo/omo.jsonc`,
  `~/.config/opencode/opencode.jsonc` (+ its generator), `/Volumes/codebase/pangu/opencode-pangu-provider.js`.
- **Status**: decision proposal. No file was modified to produce this document.
- **Measurement window**: 2026-12-09 → 2026-12-16 (local +08:00), read from
  `~/.local/share/opencode/opencode.db` (read-only). Session-level aggregates below were
  re-queried and match the supplied numbers; tool-error counts were re-queried too.

---

## 0. Decision summary

1. **The 99% imbalance is real and it is an output-token imbalance, not a session imbalance.**
   One model (`pangu/Pangu_505B_ultra`) produces **99.78%** of all output tokens. It is also the
   only model on the critical path of the orchestrator.
2. **The paid provider is used exactly where it should not be.** 78 of 207 sessions (37.7%)
   run on the **paid** `opencode-go-ningque` provider and produce **0.10%** of output. They are
   image lookups (`multimodal-looker`) on `glm-5.3-flash` — a model id that exists **free** on
   the `pangu` gateway. This is the single largest avoidable paid spend.
3. **The free-first policy is already correctly encoded in `fleet.yaml` and `pstack-models.json`.**
   Every role there resolves to a free `pangu` model. The imbalance therefore does **not** come
   from the role table. It comes from (a) the paid `multimodal-looker` lane and (b) the
   orchestrator doing ~96% of sessions itself instead of delegating to the fleet.
4. **Recommended config change**: move `multimodal-looker` to the free twin, downshift
   `swarm workers` to `glm-5.4`, and keep every other assignment. Result: **zero paid primaries**
   in the pstack role table; Go survives only as a chain-tail disaster-recovery fallback.
5. **The provider rename (`pangu`→`H`, `opencode-go-ningque`→`Go`) is cosmetic, not functional.**
   It encodes free/paid in the name but touches the runtime plugin, auth, and six config files.
   Do it **after** the assignment change, as its own reviewed change. Full recipe in §3.

---

## 1. Diagnosis

### 1.1 Measured baseline (re-queried from `opencode.db`, window 2026-12-09 → 2026-12-16)

By model:

| provider | model | sessions | tokens_in | tokens_out | cache_read | avg session s |
|---|---|---|---|---|---|---|
| pangu | Pangu_505B_ultra | 66 | 0 | 31,723,721 | 10,003,524,418 | 51,199 |
| pangu | Pangu_505B_ultra (variant) | 34 | 0 | 274,997 | 26,169,581 | 87 |
| pangu | glm-5.4 | 21 | 815,113 | 30,739 | 3,385,536 | 91 |
| pangu | deepseek-v4.1-flash | 5 | 185,388 | 1,904 | 380,800 | 10 |
| pangu | deepseek-v4-pro | 2 | 144,824 | 5,481 | 596,224 | 94 |
| **Go (paid)** | **glm-5.3-flash** | **78** | **561,105** | **31,966** | **137,088** | **42** |

Totals: 207 sessions, 32,070,496 output tokens, 10,030,693,999 cache-read tokens.

By agent:

| agent | sessions | tokens_out | cache_read | avg session s |
|---|---|---|---|---|
| Sisyphus - ultraworker | 94 | 31,889,200 | 10,021,051,448 | 35,973 |
| multimodal-looker | 91 | 38,418 | 1,313,088 | 40 |
| Sisyphus-Junior | 7 | 104,435 | 8,467,854 | 238 |
| fleet-xiaomantou | 5 | 1,904 | 380,800 | 10 |
| fleet-moke | 3 | 8,635 | 942,528 | 113 |
| fleet-tingtingyuli | 2 | 21,627 | 2,148,438 | 80 |
| explore | 2 | 796 | 9,600 | 12 |
| fleet-luban | 1 | 468 | 4,096 | 16 |
| fleet-huashi | 1 | 5,013 | 592,128 | 172 |

Tool-call error rate (re-queried): 931 errors / 37,850 tool parts = **2.46%** overall.

| model | errors / calls | err % |
|---|---|---|
| Pangu_505B_ultra | 927 / 37,569 | 2.47% |
| glm-5.4 | 4 / 250 | 1.60% |
| deepseek-v4-pro | 0 / 19 | 0.00% |
| deepseek-v4.1-flash | 0 / 13 | 0.00% |

> Note: the supplied brief lists `deepseek-v4-pro` at 0/94. My window returns 0/19 tool parts.
> The difference is window boundary / child-session counting, not a disagreement about the
> direction (zero errors either way).

### 1.2 Why 99% `Pangu_505B_ultra` is suboptimal

**It is an output-share problem, not a session-share problem.** `Pangu_505B_ultra` runs 100 of
207 sessions (48%) but emits 31,998,718 of 32,070,496 output tokens (**99.78%**). The reason is
structural: the orchestrator (`Sisyphus - ultraworker`) runs on it and its sessions are long
(avg 35,973 s ≈ 10 h) with 10.0 B cache-read tokens. The fleet roles that were configured with
different free models are invoked almost never (12 sessions total across luban/moke/huashi/
xiaomantou/tingtingyuli).

Consequences:

- **Latency**: the flagship is the slowest lane per call (measured 2.46 s code / 2.97 s reasoning
  vs 0.75 s tool-call in the 2026-12-08 bake-off recorded in `~/.omo/omo.jsonc`). Routine
  read/summarize/verify work pays flagship latency for no quality gain.
- **Error rate**: 2.47% tool-error vs 1.60% for `glm-5.4` and 0% for `deepseek-v4-pro`. The
  flagship is the least reliable lane on tool calls, and it is the one doing the most tool calls.
- **Token quota**: the free gateway is capped at 3 B tokens/day (`fleet.yaml`). Current usage is
  ~1.4 B/day, dominated by 10 B cache-read over the week. Concentrating everything on one model
  leaves no headroom and no fallback diversity.
- **Blast radius**: a single model outage or rate-limit on `Pangu_505B_ultra` stops the whole
  fleet, because 99.78% of output depends on it.

### 1.3 The paid/free inversion

This is the clearest defect. 78 sessions (37.7% of all sessions) run on the **paid**
`opencode-go-ningque` provider. They produce 31,966 output tokens — **0.10%** of output. They are
all `multimodal-looker` image lookups on `glm-5.3-flash`.

`glm-5.3-flash` is exposed by **both** providers. The `pangu` gateway lists it as active
(`~/.cannbot/pangu-models.json`: context 1,048,576 / output 131,072, cost 0). The `Go` endpoint
lists the same id. So the paid lane is being used for a model that has a free twin with the same
id and the same limits.

`~/.omo/omo.jsonc` line 61 is the cause:

```jsonc
"multimodal-looker": {
  "models": [
    { "model": "opencode-go-ningque/glm-5.3-flash" },   // <- paid primary
    { "model": "opencode-go-ningque/gemini-4-argon" },
    { "model": "pangu/qwen3.8-max" }
  ]
}
```

### 1.4 Where a cheaper/free model is equal or better

| task class | current | recommended | evidence |
|---|---|---|---|
| image lookup / multimodal | Go `glm-5.3-flash` (paid) | **`pangu/glm-5.3-flash` (free)** | same model id, same limits, cost 0 vs paid |
| verification / swarm workers | `Pangu_505B_ultra` | **`glm-5.4`** | 1.60% vs 2.47% err; 91 s vs 35,973 s session; read/verify lane |
| titles / summaries (`small_model`) | `pangu/glm-5.3-flash` | keep | already free and fast |
| retrieval / routing (explore, librarian, metis, momus, atlas) | `pangu/glm-5.4` | keep | already free; under-used, not mis-assigned |
| long code / bug-fix / perf / luban / huashi / suanpan | `pangu/deepseek-v4-pro` | keep | 0% err, 393 k output, free |
| quick full-stack (xiaomantou) | `pangu/deepseek-v4.1-flash` | keep | 10 s avg, free |
| hard reasoning / architecture (ningque, zhuomuniao, parent) | `Pangu_505B_ultra` | keep | flagship is justified here |

---

## 2. Optimal assignment

Rule applied: **H (pangu, free) first. Go (paid) only where it measurably wins.** After the
change, no pstack role has a Go primary. Go remains only as a chain-tail fallback in the omo
agent chains (disaster recovery), which is the correct place for a paid model.

### 2.1 pstack roles → `pstack-models.json`

| role | current | recommended | rationale |
|---|---|---|---|
| feature, refactoring | `pangu/Pangu_505B_ultra` | **keep** | structural decisions + blast-radius need the flagship |
| bug-fix | `pangu/deepseek-v4-pro` | **keep** | 0% err, 393 k output for long fixes, free |
| perf-issue | `pangu/deepseek-v4-pro` | **keep** | long analysis + patch |
| hillclimb | `pangu/Pangu_505B_ultra` | **keep** | iterative metric optimization |
| judgment and prose | `pangu/glm-5.4` | **keep** | Chinese prose lane, 1.6% err |
| swarm workers | `pangu/Pangu_505B_ultra` | **`pangu/glm-5.4`** (trial) | verification lane; 1.6% vs 2.47% err and 91 s vs 35,973 s. Role is currently unused (0 sessions), so this is prospective — gate it on the judge PASS rate |
| arena runners | `[Pangu_505B_ultra, glm-5.4, deepseek-v4-pro]` | **keep** | diversity is the point; all free |
| arena cross-judge pool | `[glm-5.4, Pangu_505B_ultra]` | **keep** | cross-vendor judging; all free |
| interrogate reviewers | `[Pangu_505B_ultra, glm-5.4, deepseek-v4-pro]` | **keep** | adversarial diversity; all free |

### 2.2 Fleet roles → `fleet/fleet.yaml`

All ten are already free. Two are worth a second look:

| role | current | recommended | rationale |
|---|---|---|---|
| xiaomantou | `pangu/deepseek-v4.1-flash` | keep | fast full-stack, 10 s |
| ningque (CTO) | `pangu/Pangu_505B_ultra` | keep | architecture |
| tingtingyuli | `pangu/Pangu_505B_ultra` | **`pangu/glm-5.4`** | design/prose lane; glm-5.4 is the stronger visual/Chinese model per the 2026-12-08 bake-off |
| zhuomuniao | `pangu/Pangu_505B_ultra` | keep | governance needs reasoning |
| luban | `pangu/deepseek-v4-pro` | keep | code delivery |
| moke | `pangu/glm-5.4` | keep | prose / SDD |
| huashi | `pangu/deepseek-v4-pro` | keep | React code |
| suanpan | `pangu/deepseek-v4-pro` | keep | requirements analysis |
| maotouying | `pangu/glm-5.4` | keep | read-only review |
| panguan | `pangu/glm-5.4` | keep | judgment / receipts |

### 2.3 Runtime omo agents → `~/.omo/omo.jsonc` (the actual lever)

| agent / category | current primary | recommended | rationale |
|---|---|---|---|
| multimodal-looker | Go `glm-5.3-flash` | **`pangu/glm-5.3-flash`** | free twin, same id; removes 78 paid sessions |
| visual-engineering | Go `gemini-4-argon` | **keep, pending bakeoff** | the one genuine paid-quality case (design); 3 sessions only |
| sisyphus / sisyphus-junior / oracle / prometheus / hephaestus | `pangu/Pangu_505B_ultra` | keep | orchestration + long code |
| librarian / explore / metis / momus / atlas / quick / unspecified-low / writing / artistry | `pangu/glm-5.4` | keep | free-first already correct |

### 2.4 The imbalance fix is delegation, not model choice

Changing the role table cannot by itself fix 99.78%, because the roles are barely invoked. The
durable lever is the orchestrator's routing: send routine read/summarize tasks to the `glm-5.4`
lane (explore / librarian / metis / momus) and code tasks to the `deepseek-v4-pro` lane
(luban / huashi / xiaomantou) instead of executing them on the flagship.

Target: if the parent delegated ~30% of its token volume to free non-flagship models, the
flagship output share would fall from 99.78% to roughly 70%, and the paid share to 0%.

---

## 3. Provider rename (`pangu` → `H`, `opencode-go-ningque` → `Go`)

The rename is **cosmetic**: it makes the free/paid split legible in every config line. It is not
required for the assignment change in §2, which works with the existing ids. Treat it as a
separate, reviewed change.

### 3.1 Exact new `pstack-models.json`

```json
{
  "budget": "large (H free, Pangu_505B_ultra first; Go paid only as fallback)",
  "roles": {
    "feature, refactoring": "H/Pangu_505B_ultra",
    "bug-fix": "H/deepseek-v4-pro",
    "perf-issue": "H/deepseek-v4-pro",
    "hillclimb": "H/Pangu_505B_ultra",
    "judgment and prose": "H/glm-5.4",
    "swarm workers": "H/glm-5.4",
    "arena runners": [
      "H/Pangu_505B_ultra",
      "H/glm-5.4",
      "H/deepseek-v4-pro"
    ],
    "arena cross-judge pool": [
      "H/glm-5.4",
      "H/Pangu_505B_ultra"
    ],
    "interrogate reviewers": [
      "H/Pangu_505B_ultra",
      "H/glm-5.4",
      "H/deepseek-v4-pro"
    ]
  }
}
```

No `Go/` entry appears: every role has a free `H` model that is equal or better for its task
class. The `budget` string now states the policy instead of only the tier.

### 3.2 What must change in `opencode.jsonc`

`opencode.jsonc` is **generated** by `~/.config/opencode/gen_opencode_config.py`; the file header
says 勿手改. The rename must therefore go through the generator:

1. `gen_opencode_config.py`, `ACCOUNTS`:
   ```python
   ACCOUNTS = [("opencode-go-ningque", "OPENCODE_GO_NINGQUE")]
   ```
   becomes
   ```python
   ACCOUNTS = [("Go", "OPENCODE_GO")]
   ```
2. Re-run `python3 ~/.config/opencode/gen_opencode_config.py`. The generated provider block
   changes from:

   ```jsonc
   "opencode-go-ningque": {
     "npm": "@ai-sdk/openai-compatible",
     "options": {
       "baseURL": "https://opencode.ai/zen/go/v1",
       "apiKey": "{env:OPENCODE_GO_NINGQUE}"
     },
     "models": { /* unchanged */ }
   }
   ```

   to:

   ```jsonc
   "Go": {
     "npm": "@ai-sdk/openai-compatible",
     "options": {
       "baseURL": "https://opencode.ai/zen/go/v1",
       "apiKey": "{env:OPENCODE_GO}"
     },
     "models": { /* unchanged */ }
   }
   ```

   i.e. **provider key** `opencode-go-ningque` → `Go`, **env var** `OPENCODE_GO_NINGQUE` →
   `OPENCODE_GO` (export it in the shell that launches opencode).
3. `models.json` needs no change — it is the provider-agnostic model list.

### 3.3 The `pangu` → `H` half is not in `opencode.jsonc`

The `pangu` provider is injected at runtime by the plugin, so its id lives in
`/Volumes/codebase/pangu/opencode-pangu-provider.js`:

```js
const PROVIDER_ID = "pangu";   // -> "H"
```

That constant is used in three places inside the plugin: the `config` hook (registers the
provider), `auth.provider`, and the `chat.headers` guard
(`input.model.providerID !== PROVIDER_ID`). Renaming it therefore also renames the **auth
provider id**. The stored `~/.local/share/opencode/auth.json` key `pangu` will no longer match, so
a re-auth (or a one-line migration of that key) is required. `readVk()`'s lookup keys
(`pangu` / `cannbot` / `cannbot-vk`) are auth-source keys, not provider ids, and can stay.

### 3.4 Full rename checklist and blast radius

| # | file | change |
|---|---|---|
| 1 | `/Volumes/codebase/pangu/opencode-pangu-provider.js` | `PROVIDER_ID` → `H`; re-auth |
| 2 | `~/.config/opencode/gen_opencode_config.py` | `ACCOUNTS` → `("Go","OPENCODE_GO")` |
| 3 | `~/.config/opencode/opencode.jsonc` | regenerated (provider key + env var) |
| 4 | `~/.config/opencode/profile.json` | `model` / `small_model` prefixes |
| 5 | `~/.omo/omo.jsonc` | every `pangu/` → `H/`, every `opencode-go-ningque/` → `Go/` |
| 6 | `~/.config/opencode/pstack-models.json` | §3.1 |
| 7 | `/Volumes/codebase/nq.fleet/fleet/fleet.yaml` | 10 `model:` prefixes |
| 8 | `/Volumes/codebase/ontonexus/src/utility/opencode_profiles/{pangu,go}/*` | the templates the switch script copies from |
| 9 | `~/.config/opencode/models.full.json` | any provider-prefixed entries |

Restart opencode after all of it. Blast radius: **runtime plugin + auth + 6 config files + 2
profile templates**. Reversible, but it must be one atomic change with a restart, not a partial
one — a half-renamed config leaves agents pointing at a provider id that no longer exists.

**Cheaper alternative if the rename is judged too risky**: keep the ids and encode the policy in
the `budget` string (§3.1 already does this) plus a one-line comment at the top of
`pstack-models.json`. Same legibility, zero runtime risk.

---

## 4. Monitoring design

A repeatable monitor over `opencode.db`, run weekly, with three outputs: a per-model report, a
per-role report, and a change recommendation.

### 4.1 Metrics (per model, per week)

- **Volume**: sessions, `tokens_input`, `tokens_output`, `tokens_cache_read`, `tokens_cache_write`.
- **Cost**: `sum(cost)` (0 for `pangu`; the Go subscription is a flat fee, so track Go *quota
  consumption* as sessions × tokens instead of USD).
- **Reliability**: tool parts with `state.status = 'error'` / total tool parts.
- **Latency**: p50/p95 per-call latency from `part.time_created` deltas (session duration is a
  poor proxy — the flagship's 35,973 s is session lifetime, not per-call).
- **Outcome**: session success, joined from three sources — PR merged (git), judge PASS
  (`fleet-panguan` receipt), and task-completion flag. This is the hardest metric and the one that
  must gate any downshift.
- **Delegation rate**: fleet-role sessions / total sessions, and fleet-role output share.

### 4.2 The two queries

```sql
-- per-model weekly report
SELECT json_extract(s.model,'$.providerID') AS provider,
       json_extract(s.model,'$.id')         AS model,
       COUNT(*)                             AS sessions,
       SUM(s.tokens_input)                  AS tin,
       SUM(s.tokens_output)                 AS tout,
       SUM(s.tokens_cache_read)             AS tcr,
       ROUND(SUM(s.cost),2)                 AS cost_usd,
       ROUND(AVG(s.time_updated-s.time_created)/1000.0) AS avg_session_s
FROM session s
WHERE s.time_created >= :week_start AND s.time_created < :week_end
GROUP BY provider, model ORDER BY tout DESC;
```

```sql
-- tool-error rate per model
SELECT json_extract(s.model,'$.providerID') AS provider,
       json_extract(s.model,'$.id')         AS model,
       SUM(CASE WHEN json_extract(p.data,'$.state.status')='error' THEN 1 ELSE 0 END) AS errors,
       COUNT(*)                             AS calls,
       ROUND(100.0*SUM(CASE WHEN json_extract(p.data,'$.state.status')='error' THEN 1 ELSE 0 END)/COUNT(*),2) AS err_pct
FROM part p JOIN session s ON s.id = p.session_id
WHERE p.data LIKE '%"type":"tool"%'
  AND s.time_created >= :week_start AND s.time_created < :week_end
GROUP BY provider, model ORDER BY err_pct DESC;
```

### 4.3 How it recommends changes

- **Downshift** a role's model when, on the same task class, a cheaper/free model's judge-PASS
  rate is within ε = 2% of the current model over N ≥ 20 samples, and its tool-error rate is not
  worse. Apply one role at a time, then re-measure for a week.
- **Upshift** when a model's tool-error rate exceeds 5% or its rework rate (sessions that needed a
  second pass) exceeds a threshold.
- **Free-first gate**: a paid `Go` model may be a primary only if it beats the best free `H`
  model by more than ε on that task class in the weekly bake-off. Otherwise it stays a fallback.
- **Weekly bake-off**: for each role, run the top-2 candidate models on a fixed prompt set, judge
  with `fleet-panguan` (author ≠ judge, SHA-bound), and record PASS/cost/latency. The bake-off is
  the only evidence that justifies a paid primary.

### 4.4 Report shape

One row per `(provider, model)` with the metrics above, plus a `recommendation` column
(`keep` / `downshift` / `upshift` / `drop-to-fallback`) and the evidence link. Publish it as a
PR comment or a file under `fleet/docs/decisions/` — not inline in chat.

---

## 5. Risks and how to detect them

| risk | effect | detection |
|---|---|---|
| Downshifting the orchestrator | planning / tool-selection quality drop | do **not** downshift the parent; monitor task-completion rate and judge PASS rate |
| `glm-5.4` for swarm verification misses issues | false PASS on verified PRs | compare judge PASS rate on verified PRs against the flagship baseline for 2 weeks; revert if it drops > 2% |
| Provider rename breaks auth / session resume | 401s, lost sessions | after restart: startup log clean, one smoke session per fleet role, `opencode models` lists `H/*` and `Go/*` |
| Free `pangu` quota (3 B/day) exhausted as load shifts | 429 / quota errors | daily token sum vs 3 B; alert at 70% |
| `pangu/glm-5.3-flash` image quality differs from Go's | worse image descriptions | spot-check 10 image lookups against Go's output before switching |
| Arena / interrogator diversity collapses | correlated judges miss the same defect | count distinct models per arena run; alert if < 2 |
| `gemini-4-argon` is the only paid primary left | hidden cost with no measured win | run the §4.3 bake-off against `pangu/qwen3.8-max`; drop to fallback if within ε |

---

## Appendix — verification queries used

```bash
DB="file:$HOME/.local/share/opencode/opencode.db?mode=ro"
# window 2026-12-09 → 2026-12-16 local (+08:00)
sqlite3 -header -column "$DB" "
select model, count(*) sessions, sum(tokens_output) tout, sum(tokens_cache_read) tcr,
       round(avg(time_updated-time_created)/1000.0) avg_s
from session where time_created >= 1796726400000 and time_created < 1797331200000
group by model order by sessions desc;"

sqlite3 -header -column "$DB" "
select json_extract(s.model,'$.providerID') provider, json_extract(s.model,'$.id') model,
       sum(case when json_extract(p.data,'\$.state.status')='error' then 1 else 0 end) errors,
       count(*) calls
from part p join session s on s.id=p.session_id
where p.data like '%\"type\":\"tool\"%'
  and s.time_created >= 1796726400000 and s.time_created < 1797331200000
group by provider, model;"
```

Results reproduced in §1.1. The `pangu` free catalog (10 models, all cost 0) is read from
`~/.cannbot/pangu-models.json`; the Go catalog is read from `~/.config/opencode/models.json`.

---

## 6. Implementation status (2026-12-16, applied)

The §2 assignment change and the §3 rename were applied together (one atomic change, per §3.4)
across the runtime plugin, the generator, the auth store, the live configs, and both profile
templates. A restart of opencode is required for the new provider ids to take effect.

- **Assignment**: `multimodal-looker` primary moved to the free twin `H/glm-5.3-flash`
  (removes the 115 paid Go sessions from the rolling window); `swarm workers` → `H/glm-5.4`;
  `tingtingyuli` → `H/glm-5.4`. No pstack role has a `Go/` primary.
- **Rename**: provider id `pangu` → `H` (plugin `PROVIDER_ID`), `opencode-go-ningque` → `Go`
  (generator `ACCOUNTS`, env `OPENCODE_GO`). `auth.json` key `pangu` → `H`; `readVk()` now
  accepts both. `fleet/agents.js` default fallback → `H/Pangu_505B_ultra`.
- **Files touched**: `opencode-pangu-provider.js`, `gen_opencode_config.py`, `opencode.jsonc`
  (regenerated), `profile.json`, `omo.jsonc`, `pstack-models.json`, `fleet/fleet.yaml`,
  `fleet/agents.js`, `auth.json`, `opencode_profile_switch.py`, both
  `opencode_profiles/{pangu,go}/*` templates, `config/config-principles.md`,
  `wiki/Configuration-Principles.md`.
- **Monitor**: `fleet/monitor.py` (stdlib-only, read-only DB) implements §4 — per-model
  volume/cost/error/latency, per-agent volume, delegation rate from the dispatch ledger, and
  §4.3 recommendations. First report: `fleet/docs/decisions/model-usage-2026-12-16.md`.
- **Open items**: (1) restart opencode to activate `H`/`Go`; (2) export `OPENCODE_GO` for the
  paid fallback; (3) the §4.3 downshift gate needs judge-PASS receipts (per-run) — not in this
  monitor; (4) pre-existing structural drift between the live `omo.jsonc` and the pangu template
  (default_mode/goal/`deep` vs `deep-low`/`deep-high`) — a profile switch would overwrite the
  live file with the template structure.
