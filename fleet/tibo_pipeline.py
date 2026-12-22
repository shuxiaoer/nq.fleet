"""End-to-end pipeline for one fleet run on the game repo.

Produces the evidence bundle for the tibo.dog redo deliverables:
  run ledger -> scoped ABox -> machinery analysis -> ontoloom suite pack ->
  ontoloom import (PG) -> OLDK query round-trip.

Usage:
    python3 fleet/tibo_pipeline.py --run game-build-001 --root-session <sid> \
        --role fleet-luban --trigger "build tibo-survivors MVP" \
        --out .fleet/runs/game-build-001
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

FLEET_DIR = Path(__file__).resolve().parent
for _p in (FLEET_DIR, "/Volumes/codebase/ontoloom/src", "/Volumes/codebase/ontonexus/src",
           "/Volumes/codebase/public-safety-suite/src"):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

import machinery_map  # noqa: E402
import ontoloom_suite  # noqa: E402
import run_record  # noqa: E402
import ontology_extract as X  # noqa: E402


def _query_counts() -> dict:
    from domains.public_safety.oldk import OLDK
    import ontology_query as Q
    kit = OLDK(Q.FleetTransport())
    out = {}
    for t in ("FleetRun", "FleetSession", "FleetDispatch", "FleetIssue"):
        try:
            out[t] = len(kit.search(t, limit=1000))
        except Exception as exc:  # noqa: BLE001
            out[t] = f"error: {exc}"
    return out


def run(run_id: str, root_session: str, role: str, trigger: str,
        out_dir: str | Path, base: str = "", head: str = "",
        commit_sha: str = "") -> dict:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    rec = run_record.write_run(run_id, root_session, role, trigger, base, head, commit_sha)
    if not rec.get("ok"):
        return {"ok": False, "step": "record", "error": rec.get("error")}

    rows = X.build_run(run_id)
    abox_path = out / "abox.json"
    abox_path.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")

    mach = machinery_map.analyze(rows)
    mach_path = out / "machinery.json"
    mach_path.write_text(json.dumps(mach, ensure_ascii=False, indent=2), encoding="utf-8")

    suite = ontoloom_suite.pack_suite(out / "suite", rows)
    load = ontoloom_suite.load_abox(rows)
    query = _query_counts()

    evidence = {
        "ok": bool(suite.get("ok") and load.get("ok")),
        "run_id": run_id,
        "root_session": root_session,
        "record": rec,
        "abox_rows": len(rows),
        "abox_counts": X.counts(rows),
        "abox_path": str(abox_path),
        "machinery_path": str(mach_path),
        "machinery": {
            "event_count": mach["event_count"],
            "dfg_edges": len(mach["dfg"].get("edges", [])),
            "conforms": mach["conformance"].get("conforms"),
            "deviations": mach["conformance"].get("deviations"),
            "bottlenecks": mach["bottlenecks"].get("bottlenecks"),
            "metrics": mach["metrics"],
        },
        "suite": suite,
        "load": {"ok": load.get("ok"), "persisted": load.get("persisted"),
                 "error": load.get("error")},
        "oldk_query": query,
    }
    (out / "evidence.json").write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8")
    return evidence


def main() -> int:
    ap = argparse.ArgumentParser(description="Fleet game-run end-to-end evidence pipeline")
    ap.add_argument("--run", required=True)
    ap.add_argument("--root-session", required=True)
    ap.add_argument("--role", default="fleet-luban")
    ap.add_argument("--trigger", default="")
    ap.add_argument("--base", default="")
    ap.add_argument("--head", default="")
    ap.add_argument("--commit-sha", default="")
    ap.add_argument("--out", default="")
    args = ap.parse_args()
    out = args.out or str(FLEET_DIR / ".fleet" / "runs" / args.run)
    ev = run(args.run, args.root_session, args.role, args.trigger,
             out, args.base, args.head, args.commit_sha)
    print(json.dumps(ev, ensure_ascii=False, indent=2))
    return 0 if ev.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
