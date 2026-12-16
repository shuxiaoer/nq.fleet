#!/usr/bin/env python3
"""Fleet model-usage monitor.

Repeatable weekly report over the opencode session store + the fleet dispatch
ledger. Implements the monitoring design in
``fleet/docs/decisions/2026-12-16-model-configuration.md`` §4:

  * per-model volume (sessions, tokens in/out/cache), cost, avg session length,
    tool-error rate, revert rate;
  * per-agent volume;
  * delegation rate (fleet-role sessions vs orchestrator) + ledger dispatch counts;
  * a recommendation per model (keep / downshift / upshift / drop-to-fallback)
    from the §4.3 rules.

Usage:
    python3 fleet/monitor.py --days 7
    python3 fleet/monitor.py --days 7 --out fleet/docs/decisions/model-usage-YYYY-MM-DD.md

The opencode DB is opened READ-ONLY. The report is written to --out and printed
to stdout. Exit 0 on success; nonzero if the DB is missing.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME = Path.home()
DEFAULT_DB = HOME / ".local" / "share" / "opencode" / "opencode.db"
DEFAULT_LEDGER = HOME / ".local" / "state" / "nq.fleet" / "dispatches.jsonl"
DEFAULT_OUT = Path(__file__).resolve().parent / "docs" / "decisions"
DEFAULT_FREE_CATALOG = HOME / ".cannbot" / "pangu-models.json"
DEFAULT_PAID_CATALOG = HOME / ".config" / "opencode" / "models.json"

# Paid provider ids (post-rename) and their pre-rename aliases. A paid model
# with a free twin is a drop-to-fallback candidate.
PAID_PROVIDERS = {"Go", "opencode-go-ningque"}

# Free model ids that keep the first launch usable before the exchange finishes.
FREE_FALLBACK = {
    "deepseek-v4.1-flash", "deepseek-v4-pro", "deepseek-v4-flash",
    "qwen3.8-max", "qwen3.8-flash", "glm-5.3", "glm-5.3-flash", "glm-5.4",
    "auto", "Pangu_505B_ultra",
}


def load_catalog(path: Path) -> set[str]:
    """Model ids exposed by a provider catalog (best-effort)."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set()
    # ~/.cannbot/pangu-models.json is {"at":..,"models":{id:..}}; models.json is {id:..}
    if isinstance(data, dict) and "models" in data and isinstance(data["models"], dict):
        return set(data["models"].keys())
    return set(data.keys()) if isinstance(data, dict) else set()


def free_catalog(path: Path = DEFAULT_FREE_CATALOG, fallback: set[str] = FREE_FALLBACK) -> set[str]:
    ids = load_catalog(path)
    ids |= fallback
    return ids


def paid_catalog(path: Path = DEFAULT_PAID_CATALOG) -> set[str]:
    return load_catalog(path)


def connect_ro(db: Path) -> sqlite3.Connection:
    if not db.exists():
        raise SystemExit(f"✗ opencode DB not found: {db}")
    return sqlite3.connect(f"file:{db}?mode=ro", uri=True)


def per_model(conn: sqlite3.Connection, start_ms: int, end_ms: int) -> list[dict]:
    # Subquery first so GROUP BY sees the extracted provider/model (a bare
    # GROUP BY alias would resolve to the raw model column and split variants).
    sql = """
        SELECT provider, model, COUNT(*) AS sessions,
               COALESCE(SUM(tin),0) AS tin, COALESCE(SUM(tout),0) AS tout,
               COALESCE(SUM(tcr),0) AS tcr, COALESCE(SUM(cost),0) AS cost,
               ROUND(AVG(dur),1) AS avg_session_s,
               SUM(CASE WHEN revert IS NOT NULL AND revert != '' THEN 1 ELSE 0 END) AS reverts
        FROM (
          SELECT json_extract(model,'$.providerID') AS provider,
                 json_extract(model,'$.id') AS model,
                 tokens_input AS tin, tokens_output AS tout, tokens_cache_read AS tcr,
                 cost, (time_updated - time_created)/1000.0 AS dur, revert
          FROM session
          WHERE time_created >= ? AND time_created < ? AND model IS NOT NULL
        ) s
        GROUP BY provider, model
        ORDER BY tout DESC
    """
    rows = conn.execute(sql, (start_ms, end_ms)).fetchall()
    return [
        {"provider": r[0], "model": r[1], "sessions": r[2], "tin": r[3],
         "tout": r[4], "tcr": r[5], "cost": r[6], "avg_s": r[7], "reverts": r[8]}
        for r in rows
    ]


def tool_errors(conn: sqlite3.Connection, start_ms: int, end_ms: int) -> dict[tuple[str, str], dict]:
    sql = """
        SELECT provider, model,
               SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) AS errors,
               COUNT(*) AS calls
        FROM (
          SELECT json_extract(s.model,'$.providerID') AS provider,
                 json_extract(s.model,'$.id') AS model,
                 json_extract(p.data,'$.state.status') AS status
          FROM part p
          JOIN session s ON s.id = p.session_id
          WHERE p.data LIKE '%"type":"tool"%'
            AND s.time_created >= ? AND s.time_created < ?
            AND s.model IS NOT NULL
        ) t
        GROUP BY provider, model
    """
    rows = conn.execute(sql, (start_ms, end_ms)).fetchall()
    out = {}
    for provider, model, errors, calls in rows:
        out[(provider, model)] = {"errors": errors, "calls": calls,
                                  "err_pct": round(100.0 * errors / calls, 2) if calls else 0.0}
    return out


def per_agent(conn: sqlite3.Connection, start_ms: int, end_ms: int) -> list[dict]:
    sql = """
        SELECT COALESCE(s.agent, '(none)') AS agent,
               COUNT(*)                    AS sessions,
               COALESCE(SUM(s.tokens_output),0) AS tout,
               ROUND(AVG(s.time_updated - s.time_created)/1000.0, 1) AS avg_s
        FROM session s
        WHERE s.time_created >= ? AND s.time_created < ?
        GROUP BY agent ORDER BY tout DESC
    """
    rows = conn.execute(sql, (start_ms, end_ms)).fetchall()
    return [{"agent": r[0], "sessions": r[1], "tout": r[2], "avg_s": r[3]} for r in rows]


def delegation(conn: sqlite3.Connection, start_ms: int, end_ms: int) -> dict:
    total = conn.execute(
        "SELECT COUNT(*) FROM session WHERE time_created >= ? AND time_created < ?",
        (start_ms, end_ms),
    ).fetchone()[0]
    fleet = conn.execute(
        "SELECT COUNT(*) FROM session WHERE time_created >= ? AND time_created < ? "
        "AND agent LIKE 'fleet-%'",
        (start_ms, end_ms),
    ).fetchone()[0]
    fleet_tout = conn.execute(
        "SELECT COALESCE(SUM(tokens_output),0) FROM session "
        "WHERE time_created >= ? AND time_created < ? AND agent LIKE 'fleet-%'",
        (start_ms, end_ms),
    ).fetchone()[0]
    all_tout = conn.execute(
        "SELECT COALESCE(SUM(tokens_output),0) FROM session WHERE time_created >= ? AND time_created < ?",
        (start_ms, end_ms),
    ).fetchone()[0]
    return {
        "total_sessions": total,
        "fleet_sessions": fleet,
        "fleet_session_pct": round(100.0 * fleet / total, 1) if total else 0.0,
        "fleet_tout_share": round(100.0 * fleet_tout / all_tout, 1) if all_tout else 0.0,
    }


def ledger_counts(path: Path) -> dict[str, int]:
    counts: dict[str, int] = {}
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except ValueError:
                continue
            key = obj.get("subagent_type") or obj.get("category") or "(none)"
            counts[key] = counts.get(key, 0) + 1
    except OSError:
        pass
    return counts


def recommend(
    row: dict,
    err: dict | None,
    free_ids: set[str],
    paid_providers: set[str],
    paid_ids: set[str],
) -> str:
    provider = row["provider"]
    model = row["model"]
    err_pct = err["err_pct"] if err else 0.0
    # Paid model with a free twin (same id exposed by the free gateway) -> fallback.
    # An unreadable paid catalog (empty paid_ids) keeps the old twin-only check.
    if provider in paid_providers and model in free_ids and (not paid_ids or model in paid_ids):
        return "drop-to-fallback"
    # Reliability gate (§4.3): a lane whose tool-error rate exceeds 5% is an upshift candidate.
    if err_pct > 5.0:
        return "upshift"
    return "keep"


def fmt(n: int) -> str:
    for unit in ("", "K", "M", "B", "T"):
        if abs(n) < 1000:
            if unit == "":
                return f"{int(n)}"
            return f"{n:.1f}{unit}".replace(".0", "")
        n /= 1000.0
    return f"{n:.1f}T"


def build_report(
    conn: sqlite3.Connection,
    ledger: Path,
    days: int,
    paid_providers: set[str] = PAID_PROVIDERS,
    free_catalog_path: Path = DEFAULT_FREE_CATALOG,
    paid_catalog_path: Path = DEFAULT_PAID_CATALOG,
    free_fallback: set[str] = FREE_FALLBACK,
) -> str:
    now = datetime.now(timezone.utc)
    local_tz = datetime.now().astimezone().tzinfo
    end_ms = int(now.timestamp() * 1000)
    start_ms = int((now - timedelta(days=days)).timestamp() * 1000)
    start_local = datetime.fromtimestamp(start_ms / 1000, tz=local_tz).strftime("%Y-%m-%d %H:%M")
    end_local = datetime.fromtimestamp(end_ms / 1000, tz=local_tz).strftime("%Y-%m-%d %H:%M")

    models = per_model(conn, start_ms, end_ms)
    errors = tool_errors(conn, start_ms, end_ms)
    agents = per_agent(conn, start_ms, end_ms)
    dele = delegation(conn, start_ms, end_ms)
    ledger_counts_map = ledger_counts(ledger)
    free_ids = free_catalog(free_catalog_path, free_fallback)
    paid_ids = paid_catalog(paid_catalog_path)

    lines: list[str] = []
    lines.append(f"# Model usage report — past {days} day(s)")
    lines.append("")
    lines.append(f"- Window: {start_local} → {end_local} (local)")
    lines.append(f"- DB: `{DEFAULT_DB}` (read-only) · Ledger: `{ledger}`")
    lines.append(f"- Generated: {datetime.now(local_tz).isoformat(timespec='seconds')}")
    lines.append("")
    lines.append("## Per-model")
    lines.append("")
    lines.append("| provider | model | sessions | tokens_in | tokens_out | cache_read | cost_usd | avg_s | err% | reverts | rec |")
    lines.append("|---|---|---|---|---|---|---|---|---|---|---|")
    for row in models:
        err = errors.get((row["provider"], row["model"]))
        rec = recommend(row, err, free_ids, paid_providers, paid_ids)
        lines.append(
            f"| {row['provider']} | {row['model']} | {row['sessions']} | {fmt(row['tin'])} | "
            f"{fmt(row['tout'])} | {fmt(row['tcr'])} | {row['cost']:.2f} | {row['avg_s']} | "
            f"{err['err_pct'] if err else 0.0} | {row['reverts']} | {rec} |"
        )
    lines.append("")
    lines.append("## Per-agent")
    lines.append("")
    lines.append("| agent | sessions | tokens_out | avg_s |")
    lines.append("|---|---|---|---|")
    for a in agents:
        lines.append(f"| {a['agent']} | {a['sessions']} | {fmt(a['tout'])} | {a['avg_s']} |")
    lines.append("")
    lines.append("## Delegation")
    lines.append("")
    lines.append(f"- fleet-role sessions: {dele['fleet_sessions']} / {dele['total_sessions']} "
                 f"({dele['fleet_session_pct']}%) · fleet output share: {dele['fleet_tout_share']}%")
    if ledger_counts_map:
        lines.append("- ledger dispatches by subagent_type:")
        for key, n in sorted(ledger_counts_map.items(), key=lambda kv: -kv[1]):
            lines.append(f"  - `{key}`: {n}")
    lines.append("")
    lines.append("## Recommendations (decision doc §4.3)")
    lines.append("")
    lines.append("- `drop-to-fallback`: paid model with a free twin — move to the free twin, keep paid as chain-tail fallback.")
    lines.append("- `upshift`: tool-error rate > 5% — move to a stronger model or investigate the lane.")
    lines.append("- `downshift`: requires judge-PASS evidence (cheaper model within ε=2% over N≥20) — not computed here.")
    lines.append("- `keep`: no measured reason to move.")
    lines.append("- Note: judge-PASS (the real outcome metric) is per-run in the fleet receipt ledger, not per-model; "
                 "it gates any downshift and is reported by `fleet-panguan` receipts, not this monitor.")
    lines.append("")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--paid-providers", type=str, default="Go,opencode-go-ningque",
                        help="comma-separated paid provider ids (pre-rename aliases included)")
    parser.add_argument("--free-catalog", type=Path, default=DEFAULT_FREE_CATALOG,
                        help="JSON catalog of free-provider model ids")
    parser.add_argument("--paid-catalog", type=Path, default=DEFAULT_PAID_CATALOG,
                        help="JSON catalog of paid-provider model ids")
    parser.add_argument("--free-fallback", type=str, default=",".join(sorted(FREE_FALLBACK)),
                        help="comma-separated fallback free model ids")
    args = parser.parse_args(argv)

    paid_providers = {p.strip() for p in args.paid_providers.split(",") if p.strip()}
    free_fallback = {m.strip() for m in args.free_fallback.split(",") if m.strip()}

    conn = connect_ro(args.db)
    try:
        report = build_report(
            conn,
            args.ledger,
            args.days,
            paid_providers=paid_providers,
            free_catalog_path=args.free_catalog,
            paid_catalog_path=args.paid_catalog,
            free_fallback=free_fallback,
        )
    finally:
        conn.close()

    print(report)
    out = args.out or (DEFAULT_OUT / f"model-usage-{datetime.now().date()}.md")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(report + "\n", encoding="utf-8")
    print(f"\n→ report written to {out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
