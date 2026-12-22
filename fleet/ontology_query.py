"""Read-only OLDK query layer over the ontoloom Registry.

FleetTransport implements the same read semantics as oldk.LocalTransport
(get/search/links/traverse) but without seeding the public-safety demo and
without calling ensure_registry_loaded().

Usage:
    python3 fleet/ontology_query.py
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

ONTOLOOM_SRC = "/Volumes/codebase/ontoloom/src"
ONTONEXUS_SRC = "/Volumes/codebase/ontonexus/src"
PUBLIC_SAFETY_SRC = "/Volumes/codebase/public-safety-suite/src"
for _p in (ONTOLOOM_SRC, ONTONEXUS_SRC, PUBLIC_SAFETY_SRC):
    if _p not in sys.path:
        sys.path.insert(0, _p)

os.environ.setdefault("ONX_ABOX_SOURCE", "db")
os.environ.setdefault("ONX_SECURITY_MODE", "shadow")

from domains.public_safety.oldk import OLDK  # noqa: E402
from domains.ontoloom.schema.instance_registry import Registry  # noqa: E402

OUT_PATH = Path("/Volumes/codebase/nq.fleet/.fleet/ontology/queries.json")

ROLE_NAMES = ["小馒头", "寕缺", "亭亭玉立", "啄木鸟", "鲁班", "墨客", "画师", "算盘", "猫头鹰", "判官"]


class FleetTransport:
    """Callable transport for OLDK: {"tool": ..., "params": {...}} -> result."""

    def __init__(self, registry: Registry | None = None):
        self.reg = registry or Registry()

    def __call__(self, request: dict) -> object:
        tool = str((request or {}).get("tool") or "")
        params = dict((request or {}).get("params") or {})
        if tool == "oldk.get":
            return self._get(params)
        if tool == "oldk.search":
            return self._search(params)
        if tool == "oldk.links":
            return self._links(params)
        if tool == "oldk.traverse":
            return self._traverse(params)
        raise KeyError(f"unknown tool: {tool}")

    def _get(self, params: dict) -> dict:
        object_type = str(params.get("object_type") or "")
        object_id = str(params.get("object_id") or "")
        row = self.reg.by_id(object_id)
        if row is None:
            raise KeyError(f"not found: {object_type}/{object_id}")
        if object_type and row.get("object_type") != object_type:
            raise ValueError(f"type mismatch: expected {object_type}, got {row.get('object_type')}")
        return dict(row)

    def _search(self, params: dict) -> list[dict]:
        object_type = str(params.get("object_type") or "")
        if not object_type:
            raise ValueError("oldk.search requires object_type")
        limit = int(params.get("limit") or 50)
        q = str(params.get("q") or "").strip().lower()
        filters = {k: v for k, v in params.items()
                   if k not in {"object_type", "limit", "q"}}
        rows = self.reg.by_object_type(object_type)
        out = []
        for row in rows:
            if q and q not in str(row.get("name") or "").lower() \
                    and q not in str(row.get("id") or "").lower():
                continue
            ok = True
            for key, want in filters.items():
                have = row.get(key)
                if isinstance(want, (list, tuple, set)):
                    if have not in want:
                        ok = False
                        break
                elif have != want:
                    ok = False
                    break
            if ok:
                out.append(dict(row))
            if len(out) >= limit:
                break
        return out

    def _links(self, params: dict) -> list[dict]:
        object_type = str(params.get("object_type") or "")
        object_id = str(params.get("object_id") or "")
        rel = str(params.get("rel") or "")
        row = self._get({"object_type": object_type, "object_id": object_id})
        out = []
        for link in row.get("_links") or []:
            if rel and link.get("rel") != rel:
                continue
            target_id = str(link.get("target") or "")
            target = self.reg.by_id(target_id)
            out.append({"rel": link.get("rel"), "target_id": target_id,
                        "target_type": (target or {}).get("object_type"),
                        "target": dict(target) if target else None})
        return out

    def _traverse(self, params: dict) -> list[dict]:
        object_type = str(params.get("object_type") or "")
        object_id = str(params.get("object_id") or "")
        rel = str(params.get("rel") or "")
        depth = max(1, int(params.get("depth") or 1))
        root = self.reg.by_id(object_id)
        if root is None:
            raise KeyError(f"not found: {object_type}/{object_id}")
        seen = {object_id}
        queue = [(dict(root), 0)]
        out = []
        while queue:
            current, level = queue.pop(0)
            if level >= depth:
                continue
            for link in current.get("_links") or []:
                if rel and link.get("rel") != rel:
                    continue
                target_id = str(link.get("target") or "")
                if target_id in seen:
                    continue
                target = self.reg.by_id(target_id)
                if target is None:
                    continue
                seen.add(target_id)
                out.append({"depth": level + 1, "rel": link.get("rel"),
                            "from": current.get("id"), "object": dict(target)})
                queue.append((dict(target), level + 1))
        return out


def _result(ok: bool, rows: list | dict | None = None, error: str = "") -> dict:
    rows = rows if rows is not None else []
    if isinstance(rows, dict):
        return {"ok": ok, "rows": [rows], "count": 1, "error": error}
    return {"ok": ok, "rows": rows, "count": len(rows), "error": error}


def run_queries(registry: Registry | None = None) -> dict:
    kit = OLDK(FleetTransport(registry))
    q: dict[str, dict] = {}

    try:
        rows = kit.search("Fleet")
        ok = len(rows) == 1 and rows[0].get("name") == "nq.fleet"
        q["Q1"] = _result(ok, rows, "" if ok else f"expected 1 nq.fleet, got {len(rows)}")
    except Exception as exc:  # noqa: BLE001
        q["Q1"] = _result(False, error=str(exc))

    try:
        rows = kit.search("FleetRole", limit=100)
        names = {r.get("name") for r in rows}
        ok = len(rows) == 10 and all(n in names for n in ROLE_NAMES)
        q["Q2"] = _result(ok, rows, "" if ok else f"roles={len(rows)} missing={set(ROLE_NAMES)-names}")
    except Exception as exc:  # noqa: BLE001
        q["Q2"] = _result(False, error=str(exc))

    try:
        row = kit.get("FleetRole", "ningque")
        ok = (row.get("human_owner") == "董事长"
              and row.get("autonomy_max") == "L2"
              and row.get("model_id") == "H/Pangu_505B_ultra")
        q["Q3"] = _result(ok, row, "" if ok else "ningque fields mismatch")
    except Exception as exc:  # noqa: BLE001
        q["Q3"] = _result(False, error=str(exc))

    try:
        rows = kit.links("FleetRole", "ningque", "has_run")
        ok = len(rows) >= 1 and any("ambition-injection-20261210" == str(x.get("target_id")) for x in rows)
        q["Q4"] = _result(ok, rows, "" if ok else f"links={len(rows)}")
    except Exception as exc:  # noqa: BLE001
        q["Q4"] = _result(False, error=str(exc))

    try:
        row = kit.get("FleetRun", "ambition-injection-20261210")
        ok = (row.get("verdict") == "PASS"
              and row.get("degraded_independence") is True
              and row.get("has_cost") is False)
        q["Q5"] = _result(ok, row, "" if ok else "run fields mismatch")
    except Exception as exc:  # noqa: BLE001
        q["Q5"] = _result(False, error=str(exc))

    try:
        rows = kit.traverse("Fleet", "nq.fleet", "has_run", depth=1)
        ok = len(rows) >= 3
        q["Q6"] = _result(ok, rows, "" if ok else f"traverse={len(rows)}")
    except Exception as exc:  # noqa: BLE001
        q["Q6"] = _result(False, error=str(exc))

    try:
        rows = kit.search("FleetTokenUsage", limit=100)
        ok = len(rows) >= 1 and any(float(r.get("tokens_output") or 0) > 0 for r in rows)
        q["Q7"] = _result(ok, rows, "" if ok else f"usage={len(rows)}")
    except Exception as exc:  # noqa: BLE001
        q["Q7"] = _result(False, error=str(exc))

    try:
        rows = kit.search("FleetModel", limit=100)
        ok = len(rows) >= 1 and all(r.get("provider") and r.get("name") for r in rows)
        q["Q8"] = _result(ok, rows, "" if ok else f"models={len(rows)}")
    except Exception as exc:  # noqa: BLE001
        q["Q8"] = _result(False, error=str(exc))

    try:
        rows = kit.search("FleetIssue", limit=100)
        ok = len(rows) >= 1 and any(".gitignore" in str(r.get("finding") or "") for r in rows)
        q["Q9"] = _result(ok, rows, "" if ok else f"issues={len(rows)}")
    except Exception as exc:  # noqa: BLE001
        q["Q9"] = _result(False, error=str(exc))

    try:
        rows = kit.search("FleetDispatch", limit=1000)
        ok = len(rows) >= 300 and all(r.get("outcome") == "unknown" for r in rows)
        q["Q10"] = _result(ok, rows, "" if ok else f"dispatches={len(rows)}")
    except Exception as exc:  # noqa: BLE001
        q["Q10"] = _result(False, error=str(exc))

    try:
        rows = kit.search("FleetBudget", limit=100)
        ok = len(rows) >= 1 and any(r.get("id") == "policy" for r in rows)
        q["Q11"] = _result(ok, rows, "" if ok else f"budget={len(rows)}")
    except Exception as exc:  # noqa: BLE001
        q["Q11"] = _result(False, error=str(exc))

    try:
        rows = kit.search("FleetWave", limit=100)
        ok = len(rows) == 0
        q["Q12"] = _result(ok, rows, "" if ok else f"waves={len(rows)} (expected empty)")
    except Exception as exc:  # noqa: BLE001
        q["Q12"] = _result(False, error=str(exc))

    try:
        rows = kit.search("FleetQueueItem", limit=100)
        ok = len(rows) == 0
        q["Q13"] = _result(ok, rows, "" if ok else f"queue={len(rows)} (expected empty)")
    except Exception as exc:  # noqa: BLE001
        q["Q13"] = _result(False, error=str(exc))

    return q


def write_artifacts(path: Path | None = None, registry: Registry | None = None,
                    queries: dict | None = None) -> dict:
    path = path or OUT_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    q = queries if queries is not None else run_queries(registry)
    payload = {
        "generated_at": __import__("datetime").datetime.now(
            __import__("datetime").timezone.utc).isoformat(),
        "registry_source": "db",
        "queries": q,
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": all(v.get("ok") for v in q.values()), "path": str(path),
            "queries": {k: v.get("count") for k, v in q.items()}}


def main() -> int:
    result = write_artifacts()
    print(json.dumps(result, ensure_ascii=False, indent=2))
    for k, v in result["queries"].items():
        print(f"{k}: {v}")
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
