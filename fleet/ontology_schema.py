"""Fleet ontology schema — 定义经 Onto Language 导入正路（模式一）。

nq.fleet 的本体定义文件 ``fleet/docs/ontology/fleet-ontology.yaml`` 通过 ontoloom 的
Onto Language 导入路径注册+落库：``parse → validate → register_object_type → save_classifiers``。

查看/编辑走 ontoloom web UI；编译走 ``compile_oldk``。nq.fleet 不再自渲染本体。

Usage:
    python3 fleet/ontology_schema.py            # import + persist
    python3 fleet/ontology_schema.py --no-persist
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ONTOLOOM_SRC = "/Volumes/codebase/ontoloom/src"
ONTONEXUS_SRC = "/Volumes/codebase/ontonexus/src"
for _p in (ONTOLOOM_SRC, ONTONEXUS_SRC):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from domains.ontoloom.schema.onto_import import import_onto, parse

SCHEMA_PATH = Path(__file__).resolve().parent / "docs" / "ontology" / "fleet-ontology.yaml"


def load_schema(path=None) -> str:
    p = Path(path) if path else SCHEMA_PATH
    return p.read_text(encoding="utf-8")


def register_fleet_types(schema=None) -> dict:
    """把 Fleet* 类型经 Onto Language 导入注册进 ONTOLOGY_REGISTRY（不落库）。"""
    text = schema if isinstance(schema, str) else load_schema()
    res = import_onto(text, persist=False)
    names = [c["name"] for c in parse(text)["classes"]]
    return {"ok": res["ok"], "registered": names, "count": res["registered"]}


def persist_schema(schema=None) -> dict:
    """把 Fleet* 类型导入并落 PG（ontoloom.classifier* 三表）。"""
    text = schema if isinstance(schema, str) else load_schema()
    res = import_onto(text, persist=True)
    return {"ok": res["ok"], "written": res["persisted"],
            "error": res.get("persist_error") or res.get("error", "")}


def ensure_fleet_types() -> dict:
    reg = register_fleet_types()
    per = persist_schema()
    return {"registered": reg, "persisted": per}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-persist", action="store_true")
    args = ap.parse_args()
    reg = register_fleet_types()
    print(json.dumps({"registered": reg["count"], "keys": reg["registered"]}, ensure_ascii=False))
    if not args.no_persist:
        per = persist_schema()
        print(json.dumps({"persisted": per}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
