"""Record a real fleet run ledger from actual opencode state.

A run is the fleet workflow executing one body of work (here: building the
game). Its instances are real: opencode sessions (session tree rooted at the
dispatch) and the dispatch records in ~/.local/state/nq.fleet/dispatches.jsonl.
This writer never fabricates; it reads the sources and writes the ledger the
ontology extractor consumes (.fleet/runs/<run_id>/run.yaml + cost.json).

Usage:
    python3 fleet/run_record.py --run game-build-001 --root-session <sid> \
        --role fleet-luban --trigger "build tibo-survivors MVP"
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

REPO = Path("/Volumes/codebase/nq.fleet")
RUNS_DIR = REPO / ".fleet" / "runs"
OPENCODE_DB = Path.home() / ".local" / "share" / "opencode" / "opencode.db"
DISPATCHES = Path.home() / ".local" / "state" / "nq.fleet" / "dispatches.jsonl"


def _connect_ro() -> sqlite3.Connection:
    return sqlite3.connect(f"file:{OPENCODE_DB}?mode=ro", uri=True, timeout=30)


def collect_session_tree(root_id: str) -> list[dict]:
    """Root session + all descendants (parent_id chain), real rows only."""
    if not OPENCODE_DB.exists():
        return []
    conn = _connect_ro()
    cur = conn.cursor()
    cur.execute("SELECT id, parent_id, agent, model, tokens_input, tokens_output, "
                "tokens_cache_read, cost, time_created, time_updated FROM session")
    all_rows = cur.fetchall()
    conn.close()
    by_id = {r[0]: r for r in all_rows}
    children: dict[str, list[str]] = {}
    for r in all_rows:
        if r[1]:
            children.setdefault(r[1], []).append(r[0])
    if root_id not in by_id:
        return []
    order: list[str] = []
    frontier = [root_id]
    seen = set()
    while frontier:
        sid = frontier.pop(0)
        if sid in seen:
            continue
        seen.add(sid)
        order.append(sid)
        frontier.extend(children.get(sid, []))
    out = []
    for sid in order:
        r = by_id[sid]
        out.append({
            "id": sid,
            "parent_id": r[1] or "",
            "agent": str(r[2] or ""),
            "model": str(r[3] or ""),
            "tokens_input": int(r[4] or 0),
            "tokens_output": int(r[5] or 0),
            "tokens_cache_read": int(r[6] or 0),
            "cost": float(r[7] or 0),
            "time_created": int(r[8] or 0),
            "time_updated": int(r[9] or 0),
        })
    return out


def _iso_to_ms(value) -> int:
    s = str(value or "").replace("Z", "+00:00")
    try:
        return int(datetime.fromisoformat(s).timestamp() * 1000)
    except (ValueError, TypeError):
        return 0


def collect_dispatches(sessions: list[dict]) -> list[dict]:
    """Dispatch records that spawned the run's sessions.

    A dispatch line logs the *calling* (parent) session, while the worker
    session is its child. So match each session to a dispatch whose sessionID
    is the session's parent_id and whose timestamp precedes the session's
    creation (within a 60s window). Real causal link, no fabrication.
    """
    if not DISPATCHES.exists() or not sessions:
        return []
    parsed = []
    idx = 0
    for line in DISPATCHES.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        parsed.append((idx, d))
        idx += 1
    out = []
    for s in sessions:
        parent = str(s.get("parent_id") or "")
        created = int(s.get("time_created") or 0)
        best = None
        for i, d in parsed:
            sid = str(d.get("sessionID") or "")
            if parent and sid != parent:
                continue
            ts_ms = _iso_to_ms(d.get("ts"))
            if ts_ms and created and ts_ms <= created and (created - ts_ms) < 60_000:
                if best is None or ts_ms > best[0]:
                    best = (ts_ms, i, d)
        if best:
            _, i, d = best
            ts = str(d.get("ts") or "")
            out.append({
                "id": f"{ts}:{d.get('sessionID')}:{i}",
                "ts": ts,
                "session_id": str(d.get("sessionID") or ""),
                "subagent_type": str(d.get("subagent_type") or ""),
                "guard_action": str(d.get("guardAction") or ""),
            })
    return out


def write_run(run_id: str, root_session: str, role_id: str, trigger: str,
              base: str = "", head: str = "", commit_sha: str = "") -> dict:
    sessions = collect_session_tree(root_session)
    if not sessions:
        return {"ok": False, "error": f"session tree not found for {root_session}"}
    sids = {s["id"] for s in sessions}
    dispatches = collect_dispatches(sessions)
    run_dir = RUNS_DIR / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    stamps = [int(s.get("time_created") or 0) for s in sessions]
    stamps += [_iso_to_ms(d.get("ts")) for d in dispatches]
    stamps = [x for x in stamps if x]
    created = (datetime.fromtimestamp(min(stamps) / 1000, tz=timezone.utc).isoformat()
               if stamps else "")
    run_meta = {
        "run_id": run_id,
        "role_id": role_id,
        "trigger": trigger,
        "base": base,
        "head": head,
        "commit_sha": commit_sha,
        "created_at": created,
        "root_session": root_session,
        "sessions": sorted(sids),
        "dispatch_ids": [d["id"] for d in dispatches],
    }
    (run_dir / "run.yaml").write_text(
        json.dumps(run_meta, ensure_ascii=False, indent=2), encoding="utf-8")
    cost = {
        "run_id": run_id,
        "sessions": len(sessions),
        "dispatches": len(dispatches),
        "tokens_input": sum(s["tokens_input"] for s in sessions),
        "tokens_output": sum(s["tokens_output"] for s in sessions),
        "tokens_cache_read": sum(s["tokens_cache_read"] for s in sessions),
        "cost_usd": round(sum(s["cost"] for s in sessions), 6),
        "session_ids": sorted(sids),
    }
    (run_dir / "cost.json").write_text(
        json.dumps(cost, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "run_id": run_id, "dir": str(run_dir),
            "sessions": len(sessions), "dispatches": len(dispatches), "cost": cost}


def write_verdict(run_id: str, verdict: str, criteria: dict,
                  author_id: str = "fleet-luban", judge_id: str = "fleet-panguan",
                  reason_code: str = "") -> dict:
    run_dir = RUNS_DIR / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    payload = {
        "run_id": run_id,
        "verdict": verdict,
        "author_id": author_id,
        "judge_id": judge_id,
        "reason_code": reason_code,
        "commit_sha": "",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "criteria": criteria,
        "findings": [],
    }
    (run_dir / "verdict.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "verdict": verdict, "criteria": len(criteria)}


def main() -> int:
    ap = argparse.ArgumentParser(description="Record a real fleet run ledger")
    ap.add_argument("--run", required=True)
    ap.add_argument("--root-session", required=True)
    ap.add_argument("--role", default="fleet-luban")
    ap.add_argument("--trigger", default="")
    ap.add_argument("--base", default="")
    ap.add_argument("--head", default="")
    ap.add_argument("--commit-sha", default="")
    args = ap.parse_args()
    res = write_run(args.run, args.root_session, args.role, args.trigger,
                    args.base, args.head, args.commit_sha)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
