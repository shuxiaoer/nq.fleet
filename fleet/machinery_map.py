"""Map a fleet run's ABox onto ontoloom's machinery model and run analysis.

Input: fleet ABox rows (object_type FleetRun/FleetSession/FleetDispatch/FleetIssue).
Output: machinery event log [{case_id, activity, ts, actor}] + DFG / variants /
bottlenecks / conformance / metrics / automation candidates.

The case is the run; the activities are the fleet workflow's lifecycle steps
(run.start -> dispatch.<role> -> session.start.<agent> -> session.end.<agent>
-> run.verdict), with judge issues logged as issue.logged.

Usage:
    python3 fleet/machinery_map.py --run game-build-001 --out .fleet/runs/game-build-001/machinery.json
    python3 fleet/machinery_map.py --abox /tmp/abox.json --out /tmp/mach.json
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ONTOLOOM_SRC = "/Volumes/codebase/ontoloom/src"
ONTONEXUS_SRC = "/Volumes/codebase/ontonexus/src"
for _p in (ONTOLOOM_SRC, ONTONEXUS_SRC):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from domains.ontoloom.schema.machinery import (  # noqa: E402
    automation_candidates, bottlenecks, conformance, discover_dfg, metrics,
    process_graph, variants,
)

RUNS_DIR = Path("/Volumes/codebase/nq.fleet/.fleet/runs")


def _iso(value) -> str:
    """Normalize epoch-ms or ISO strings to canonical ISO-8601 (microseconds,
    +00:00) so machinery's lexicographic ts sort matches real chronology."""
    s = str(value or "")
    if not s:
        return s
    if s.isdigit():
        try:
            return datetime.fromtimestamp(int(s) / 1000, tz=timezone.utc).isoformat()
        except (ValueError, OSError):
            return s
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).isoformat()
    except (ValueError, TypeError):
        return s


def rows_to_events(rows: list[dict]) -> list[dict]:
    run = next((r for r in rows if r.get("object_type") == "FleetRun"), None)
    run_id = str(run.get("id") or "run") if run else "run"
    role = str(run.get("role_id") or "fleet") if run else "fleet"
    events: list[dict] = []

    if run and run.get("created_at"):
        events.append({"case_id": run_id, "activity": "run.start",
                       "ts": _iso(run["created_at"]), "actor": role})

    for d in rows:
        if d.get("object_type") == "FleetDispatch":
            agent = str(d.get("subagent_type") or "unknown")
            events.append({"case_id": run_id,
                           "activity": f"dispatch.{agent}",
                           "ts": _iso(d.get("ts")), "actor": agent})

    for s in rows:
        if s.get("object_type") == "FleetSession":
            agent = str(s.get("agent") or "session")
            if s.get("time_created"):
                events.append({"case_id": run_id,
                               "activity": f"session.start.{agent}",
                               "ts": _iso(s["time_created"]), "actor": agent})
            if s.get("time_updated"):
                events.append({"case_id": run_id,
                               "activity": f"session.end.{agent}",
                               "ts": _iso(s["time_updated"]), "actor": agent})

    for i in rows:
        if i.get("object_type") == "FleetIssue":
            events.append({"case_id": run_id, "activity": "issue.logged",
                           "ts": _iso(run.get("created_at") if run else ""),
                           "actor": "judge"})

    if run:
        events.append({"case_id": run_id, "activity": "run.verdict",
                       "ts": _iso(run.get("verdict_at") or run.get("created_at")),
                       "actor": role})

    return [e for e in events if e.get("ts")]


def expected_edges(events: list[dict]) -> list[dict]:
    """Canonical fleet funnel: run.start -> dispatch -> session.start ->
    session.end -> run.verdict, matched per agent."""
    acts = [e["activity"] for e in events]
    dispatches = [a for a in acts if a.startswith("dispatch.")]
    starts = [a for a in acts if a.startswith("session.start.")]
    ends = [a for a in acts if a.startswith("session.end.")]
    exp: set[tuple[str, str]] = set()
    if dispatches:
        exp.add(("run.start", dispatches[0]))
    for d in dispatches:
        agent = d.split(".", 1)[1]
        s = f"session.start.{agent}"
        if s in starts:
            exp.add((d, s))
    for s in starts:
        agent = s.split(".", 2)[2]
        e = f"session.end.{agent}"
        if e in ends:
            exp.add((s, e))
    if ends:
        exp.add((ends[-1], "run.verdict"))
    return [{"source": a, "target": b} for a, b in sorted(exp)]


def analyze(rows: list[dict]) -> dict:
    events = rows_to_events(rows)
    expected = expected_edges(events)
    return {
        "ok": True,
        "run_id": (next((r["id"] for r in rows if r.get("object_type") == "FleetRun"), "")),
        "events": events,
        "event_count": len(events),
        "dfg": discover_dfg(events),
        "variants": variants(events),
        "bottlenecks": bottlenecks(events),
        "conformance": conformance(events, expected),
        "expected_edges": expected,
        "metrics": metrics(events),
        "automation_candidates": automation_candidates(events),
        "process_graph": process_graph(events),
    }


def _load_rows(args) -> list[dict]:
    if args.abox:
        return json.loads(Path(args.abox).read_text(encoding="utf-8"))
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import ontology_extract as X  # noqa: E402
    if args.run:
        return X.build_run(args.run)
    return X.build_all()


def main() -> int:
    ap = argparse.ArgumentParser(description="Fleet ABox -> ontoloom machinery analysis")
    ap.add_argument("--run", default="", metavar="ID")
    ap.add_argument("--abox", default="", metavar="PATH")
    ap.add_argument("--out", default="", metavar="PATH")
    args = ap.parse_args()
    rows = _load_rows(args)
    if not rows:
        print(json.dumps({"ok": False, "error": "no rows"}, ensure_ascii=False))
        return 1
    result = analyze(rows)
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
    print(json.dumps({
        "ok": result["ok"], "run_id": result["run_id"],
        "event_count": result["event_count"],
        "dfg_edges": len(result["dfg"].get("edges", [])),
        "conforms": result["conformance"].get("conforms"),
        "deviations": result["conformance"].get("deviations"),
        "bottlenecks": len(result["bottlenecks"].get("bottlenecks", [])),
        "metrics": result["metrics"],
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
