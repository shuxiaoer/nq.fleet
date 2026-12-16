# Model usage report — past 7 day(s)

- Window: 2026-12-09 09:47 → 2026-12-16 09:47 (local)
- DB: `/Users/ningque/.local/share/opencode/opencode.db` (read-only) · Ledger: `/Users/ningque/.local/state/nq.fleet/dispatches.jsonl`
- Generated: 2026-12-16T09:47:28+08:00

## Per-model

| provider | model | sessions | tokens_in | tokens_out | cache_read | cost_usd | avg_s | err% | reverts | rec |
|---|---|---|---|---|---|---|---|---|---|---|
| pangu | Pangu_505B_ultra | 101 | 0 | 31.5M | 9.7B | 0.00 | 33443.2 | 2.93 | 0 | keep |
| opencode-go-ningque | glm-5.3-flash | 115 | 793.8K | 51K | 137.1K | 0.00 | 33.4 | 0.0 | 0 | drop-to-fallback |
| pangu | glm-5.4 | 22 | 889.6K | 34.4K | 3.8M | 0.00 | 98.6 | 1.79 | 0 | keep |
| pangu | deepseek-v4-pro | 5 | 627.6K | 34.1K | 2.9M | 0.00 | 410.1 | 5.45 | 0 | upshift |
| pangu | deepseek-v4.1-flash | 5 | 185.4K | 1.9K | 380.8K | 0.00 | 9.8 | 0.0 | 0 | keep |

## Per-agent

| agent | sessions | tokens_out | avg_s |
|---|---|---|---|
| Sisyphus - ultraworker | 94 | 31.3M | 35919.9 |
| Sisyphus-Junior | 8 | 108.1K | 240.6 |
| multimodal-looker | 128 | 57.5K | 33.2 |
| fleet-ningque | 1 | 47.8K | 655.5 |
| fleet-luban | 4 | 29.1K | 469.5 |
| fleet-tingtingyuli | 2 | 21.6K | 80.2 |
| fleet-moke | 3 | 8.6K | 113.0 |
| fleet-huashi | 1 | 5K | 172.4 |
| fleet-xiaomantou | 5 | 1.9K | 9.8 |
| explore | 2 | 796 | 11.7 |
| (none) | 1 | 0 | 0.0 |

## Delegation

- fleet-role sessions: 16 / 249 (6.4%) · fleet output share: 0.4%
- ledger dispatches by subagent_type:
  - `fleet-maotouying`: 33
  - `librarian`: 21
  - `fleet-ningque`: 15
  - `fleet-luban`: 14
  - `explore`: 12
  - `fleet-moke`: 7
  - `fleet-suanpan`: 6
  - `sisyphus-junior`: 6
  - `fleet-tingtingyuli`: 4
  - `fleet-zhuomuniao`: 3
  - `plan`: 2
  - `oracle`: 1
  - `multimodal-looker`: 1
  - `fleet-panguan`: 1
  - `visual-engineering`: 1
  - `unspecified-low`: 1

## Recommendations (decision doc §4.3)

- `drop-to-fallback`: paid model with a free twin — move to the free twin, keep paid as chain-tail fallback.
- `upshift`: tool-error rate > 5% — move to a stronger model or investigate the lane.
- `downshift`: requires judge-PASS evidence (cheaper model within ε=2% over N≥20) — not computed here.
- `keep`: no measured reason to move.
- Note: judge-PASS (the real outcome metric) is per-run in the fleet receipt ledger, not per-model; it gates any downshift and is reported by `fleet-panguan` receipts, not this monitor.

