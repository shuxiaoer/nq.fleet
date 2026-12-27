"""Package the nq.fleet ontology suite for ontoloom and import it.

End-to-end industry-suite path:
  1. import the fleet TBox (Onto Language YAML) into ontoloom -> register + persist
  2. pack the suite as ontoloom-pack/1 (manifest + types + data CSVs) -> validate_dir
  3. load the real game-run ABox into the ontoloom store (PG) + registry
  4. run machinery analysis on the imported ABox

Usage:
    python3 fleet/ontoloom_suite.py --all --run game-build-001 --out-dir .fleet/runs/game-build-001/suite
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

FLEET_DIR = Path(__file__).resolve().parent
ONTOLOOM_SRC = "/Volumes/codebase/ontoloom/src"
ONTONEXUS_SRC = "/Volumes/codebase/ontonexus/src"
for _p in (FLEET_DIR, ONTOLOOM_SRC, ONTONEXUS_SRC):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

import ontology_schema as S  # noqa: E402
from domains.ontoloom.schema import marketplace_pack as mp  # noqa: E402
from domains.ontoloom.schema.onto_import import import_onto, parse  # noqa: E402

PACK_ID = "nq.fleet.suite"
DATASETS = ["fleet_run", "fleet_session", "fleet_dispatch", "fleet_issue"]


def fleet_types() -> dict:
    """The fleet TBox classes as ontoloom pack type definitions."""
    parsed = parse(S.load_schema())
    out = {}
    for c in parsed["classes"]:
        out[c["name"]] = {
            "domain": c.get("domain") or "IA",
            "description": c.get("description") or "",
            "properties": c.get("properties") or [],
            "link_types": c.get("link_types") or [],
        }
    return out


def _clean(rows: list[dict], fields: list[str]) -> list[dict]:
    out = []
    for r in rows:
        out.append({f: r.get(f) for f in fields})
    return out


def suite_data(abox_rows: list[dict]) -> dict[str, list[dict]]:
    by = {}
    for r in abox_rows:
        by.setdefault(r.get("object_type"), []).append(r)
    return {
        "fleet_run": _clean(by.get("FleetRun", []),
                            ["id", "role_id", "trigger", "verdict", "criteria_passed",
                             "criteria_total", "created_at"]),
        "fleet_session": _clean(by.get("FleetSession", []),
                                ["id", "agent", "model_id", "provider", "tokens_input",
                                 "tokens_output", "cost", "avg_duration_s"]),
        "fleet_dispatch": _clean(by.get("FleetDispatch", []),
                                 ["id", "ts", "session_id", "subagent_type",
                                  "guard_action", "outcome"]),
        "fleet_issue": _clean(by.get("FleetIssue", []),
                              ["id", "run_id", "criterion", "severity", "finding"]),
    }


def import_types(persist: bool = True) -> dict:
    return import_onto(S.load_schema(), persist=persist)


def pack_suite(out_dir: str | Path, abox_rows: list[dict]) -> dict:
    data = suite_data(abox_rows)
    reg = import_types(persist=True)
    packed = mp.pack(PACK_ID, name="nq.fleet Ontology Suite", version="1.0.0",
                     types=fleet_types(), datasets=DATASETS, deps={}, realm="fleet")
    if not packed.get("ok"):
        return {"ok": False, "error": "pack failed", "packed": packed,
                "import": reg}
    exported = mp.export_dir(PACK_ID, out_dir, data=data)
    verdict = mp.validate_dir(exported["path"])
    return {"ok": bool(verdict.get("ok")), "import": reg, "packed": packed,
            "exported": exported, "validate": verdict}


def load_abox(abox_rows: list[dict]) -> dict:
    import ontology_load as L
    return L.load(rows=abox_rows, replace=False)


def main() -> int:
    ap = argparse.ArgumentParser(description="Package + import the nq.fleet ontology suite")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--import-types", action="store_true")
    ap.add_argument("--pack", action="store_true")
    ap.add_argument("--load", action="store_true")
    ap.add_argument("--run", default="", metavar="ID")
    ap.add_argument("--abox", default="", metavar="PATH")
    ap.add_argument("--out-dir", default="", metavar="PATH")
    args = ap.parse_args()

    rows = []
    if args.run or args.abox:
        import ontology_extract as X
        rows = (json.loads(Path(args.abox).read_text(encoding="utf-8"))
                if args.abox else X.build_run(args.run))
    out_dir = args.out_dir or str(FLEET_DIR / ".fleet" / "suite" / (args.run or "global"))

    result: dict = {"ok": True}
    if args.all or args.import_types:
        result["import_types"] = import_types(persist=True)
    if args.all or args.pack:
        if not rows:
            import ontology_extract as X
            rows = X.build_all()
        result["pack"] = pack_suite(out_dir, rows)
    if args.all or args.load:
        if not rows:
            import ontology_extract as X
            rows = X.build_run(args.run) if args.run else X.build_all()
        result["load"] = load_abox(rows)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
