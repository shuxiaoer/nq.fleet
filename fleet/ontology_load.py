"""Load real fleet state into the ontoloom DB and refresh the in-memory Registry.

Persistence path: Registry.upsert_indexed (memory) + store.bulk_upsert (Postgres
ontoloom.instance). OLDK reads the Registry; a fresh process auto-replays the DB
rows, so the dashboard sees the same data.

Usage:
    python3 fleet/ontology_load.py
    python3 fleet/ontology_load.py --counts
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

ONTOLOOM_SRC = "/Volumes/codebase/ontoloom/src"
ONTONEXUS_SRC = "/Volumes/codebase/ontonexus/src"
for _p in (ONTOLOOM_SRC, ONTONEXUS_SRC):
    if _p not in sys.path:
        sys.path.insert(0, _p)

os.environ.setdefault("ONX_ABOX_SOURCE", "auto")
os.environ.setdefault("ONX_SECURITY_MODE", "shadow")

from domains.ontoloom.connectors import store  # noqa: E402
from domains.ontoloom.schema.instance_registry import Registry  # noqa: E402

import ontology_extract as X  # noqa: E402

FLEET_TYPES = [
    "Fleet", "FleetRole", "FleetRun", "FleetTask", "FleetSession",
    "FleetTokenUsage", "FleetBudget", "FleetModel", "FleetWave",
    "FleetQueueItem", "FleetIssue", "FleetDispatch",
]


def build_all() -> list[dict]:
    return X.build_all()


def load(rows: list[dict] | None = None, replace: bool = False) -> dict:
    """Register rows in memory and persist them to ontoloom.instance.

    replace=True first deletes existing Fleet* rows from the DB (fresh reload).
    Default is upsert (idempotent).
    """
    rows = rows if rows is not None else build_all()
    reg = Registry()
    reg._ensure_loaded()

    if replace and store.db_available():
        try:
            conn = store.connect()
            cur = conn.cursor()
            cur.execute(
                "DELETE FROM ontoloom.instance WHERE object_type = ANY(%s)",
                (FLEET_TYPES,),
            )
            conn.commit()
            cur.close()
            conn.close()
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": f"replace failed: {exc}"}

    for row in rows:
        reg.upsert_indexed(row)

    persisted = 0
    error = ""
    if store.db_available():
        result = store.bulk_upsert(
            rows,
            connector="nq.fleet-ontology",
            source="fleet/ontology_extract.py",
        )
        persisted = int(result.get("upserted") or 0)
        error = str(result.get("error") or "")
        if not result.get("ok"):
            return {"ok": False, "persisted": persisted, "error": error,
                    "counts": counts(reg=reg)}
    return {"ok": True, "persisted": persisted, "error": error,
            "counts": counts(reg=reg)}


def counts(reg: Registry | None = None) -> dict:
    reg = reg or Registry()
    out = {}
    for t in FLEET_TYPES:
        try:
            n = len(reg.by_object_type(t))
        except Exception:
            n = 0
        out[t] = n
    if store.db_available():
        out["_db"] = {t: len(store.list_instances(object_type=t, limit=100000))
                      for t in FLEET_TYPES}
    return out


def refresh() -> dict:
    return load(replace=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--counts", action="store_true")
    ap.add_argument("--replace", action="store_true")
    args = ap.parse_args()
    if args.counts:
        print(json.dumps(counts(), ensure_ascii=False, indent=2))
        return 0
    result = load(replace=args.replace)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
