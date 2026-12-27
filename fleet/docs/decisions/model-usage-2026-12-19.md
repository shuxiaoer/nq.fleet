# Model usage report — past 7 day(s)

- Window: 2026-12-12 06:49 → 2026-12-19 06:49 (local)
- DB: `/Users/ningque/.local/share/opencode/opencode.db` (read-only) · Ledger: `/Users/ningque/.local/state/nq.fleet/dispatches.jsonl`
- Generated: 2026-12-19T06:50:00+08:00

## Per-model

| provider | model | sessions | tokens_in | tokens_out | cache_read | cost_usd | avg_s | err% | reverts | rec |
|---|---|---|---|---|---|---|---|---|---|---|
| pangu | Pangu_505B_ultra | 72 | 0 | 18.6M | 3.7B | 0.00 | 26147.9 | 6.51 | 0 | upshift |
| H | Pangu_505B_ultra | 43 | 0 | 6.1M | 1.8B | 0.00 | 24044.9 | 3.11 | 0 | keep |
| pangu | deepseek-v4-pro | 3 | 13.4M | 1.5M | 747.6M | 0.00 | 105477.2 | 1.32 | 0 | keep |
| H | deepseek-v4-pro | 5 | 5.9M | 532.6K | 324.7M | 0.00 | 22432.6 | 2.36 | 0 | keep |
| H | glm-5.4 | 16 | 1.4M | 131K | 12.4M | 0.00 | 283.2 | 2.59 | 0 | keep |
| opencode-go-ningque | glm-5.3-flash | 133 | 916.2K | 58.1K | 137.1K | 0.00 | 35.6 | 0.0 | 0 | drop-to-fallback |
| pangu | glm-5.4 | 11 | 330.8K | 10.1K | 962.2K | 0.00 | 36.9 | 3.33 | 0 | keep |
| pangu | deepseek-v4.1-flash | 5 | 185.4K | 1.9K | 380.8K | 0.00 | 9.8 | 0.0 | 0 | keep |
| H | glm-5.3-flash | 8 | 48.8K | 1.8K | 30K | 0.00 | 21.0 | 50.0 | 0 | upshift |
| Go | gemini-4-argon | 3 | 90.2K | 469 | 0 | 0.00 | 6.3 | 0.0 | 0 | keep |

## Per-agent

| agent | sessions | tokens_out | avg_s |
|---|---|---|---|
| Sisyphus - ultraworker | 107 | 26.7M | 31249.8 |
| Sisyphus-Junior | 7 | 90.1K | 75.9 |
| multimodal-looker | 147 | 61.3K | 33.8 |
| explore | 4 | 51.8K | 274.7 |
| plan | 1 | 33.9K | 206.3 |
| fleet-maotouying | 1 | 30.2K | 847.6 |
| fleet-moke | 9 | 27.1K | 153.5 |
| fleet-panguan | 4 | 26.7K | 274.5 |
| fleet-tingtingyuli | 4 | 21.9K | 42.6 |
| fleet-ningque | 1 | 14.3K | 82.4 |
| fleet-luban | 5 | 6.6K | 58.3 |
| fleet-huashi | 2 | 5.2K | 90.6 |
| librarian | 1 | 4.6K | 474.2 |
| fleet-xiaomantou | 5 | 1.9K | 9.8 |
| general | 1 | 140 | 3.2 |

## Delegation

- fleet-role sessions: 31 / 299 (10.4%) · fleet output share: 0.5%
- ledger dispatches by subagent_type:
  - `fleet-luban`: 47
  - `librarian`: 41
  - `fleet-maotouying`: 37
  - `general`: 28
  - `explore`: 27
  - `fleet-ningque`: 24
  - `sisyphus-junior`: 16
  - `fleet-huashi`: 15
  - `multimodal-looker`: 14
  - `fleet-tingtingyuli`: 13
  - `fleet-suanpan`: 8
  - `fleet-moke`: 8
  - `fleet-panguan`: 7
  - `plan`: 6
  - `oracle`: 6
  - `fleet-zhuomuniao`: 4
  - `Sisyphus-Junior`: 3
  - `visual-engineering`: 1
  - `unspecified-low`: 1
  - `interrogate`: 1
  - `pstack-agent-interrogate-1`: 1
  - `(none)`: 1
  - `build`: 1
  - `metis`: 1

## Recommendations (decision doc §4.3)

- `drop-to-fallback`: paid model with a free twin — move to the free twin, keep paid as chain-tail fallback.
- `upshift`: tool-error rate > 5% — move to a stronger model or investigate the lane.
- `downshift`: requires judge-PASS evidence (cheaper model within ε=2% over N≥20) — not computed here.
- `keep`: no measured reason to move.
- Note: judge-PASS (the real outcome metric) is per-run in the fleet receipt ledger, not per-model; it gates any downshift and is reported by `fleet-panguan` receipts, not this monitor.

