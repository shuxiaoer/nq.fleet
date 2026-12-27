"""End-to-end gate for the nq.fleet ontology pipeline.

Runs load -> OLDK queries and asserts the real-data contract.
Writes .fleet/ontology/counts.json.

Usage:
    python3 fleet/verify_ontology.py
"""

from __future__ import annotations

import json
from pathlib import Path

import ontology_load as L
import ontology_query as Q

OUT = Path("/Volumes/codebase/nq.fleet/.fleet/ontology/counts.json")


def main(queries: dict | None = None, counts: dict | None = None) -> int:
    checks: list[tuple[str, bool, str]] = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        checks.append((name, bool(ok), detail))

    # 1. Load + persist (or reuse the counts from --load).
    if counts is None:
        load = L.load(replace=True)
        counts = load.get("counts") or {}
        check("load_ok", load.get("ok") is True, str(load.get("error") or ""))
    else:
        check("load_ok", True, "reused --load counts")
    check("fleet_rows", counts.get("Fleet", 0) >= 1, str(counts.get("Fleet")))
    check("role_rows", counts.get("FleetRole", 0) == 10, str(counts.get("FleetRole")))
    check("run_rows", counts.get("FleetRun", 0) >= 3, str(counts.get("FleetRun")))
    check("session_rows", counts.get("FleetSession", 0) >= 1000, str(counts.get("FleetSession")))
    check("token_usage_rows", counts.get("FleetTokenUsage", 0) >= 1, str(counts.get("FleetTokenUsage")))
    check("model_rows", counts.get("FleetModel", 0) >= 1, str(counts.get("FleetModel")))
    check("budget_rows", counts.get("FleetBudget", 0) >= 1, str(counts.get("FleetBudget")))
    check("issue_rows", counts.get("FleetIssue", 0) >= 1, str(counts.get("FleetIssue")))
    check("dispatch_rows", counts.get("FleetDispatch", 0) >= 300, str(counts.get("FleetDispatch")))
    check("queue_empty", counts.get("FleetQueueItem", 0) == 0, str(counts.get("FleetQueueItem")))
    check("waves_empty", counts.get("FleetWave", 0) == 0, str(counts.get("FleetWave")))

    # 2. OLDK queries (or reuse the ones from --query).
    queries = queries if queries is not None else Q.run_queries()
    for key in sorted(queries):
        ok = bool(queries[key].get("ok"))
        check(f"query_{key}", ok, str(queries[key].get("error") or ""))

    # 3. Artifacts.
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "generated_at": __import__("datetime").datetime.now(
            __import__("datetime").timezone.utc).isoformat(),
        "counts": counts,
        "queries": {k: v.get("count") for k, v in queries.items()},
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    check("counts_artifact", OUT.exists(), str(OUT))

    ok = all(c[1] for c in checks)
    print(json.dumps({"ok": ok, "checks": len(checks),
                      "failed": [c for c in checks if not c[1]]}, ensure_ascii=False, indent=2))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
