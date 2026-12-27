"""Contract tests for the nq.fleet ontology -> ontoloom -> OLDK -> dashboard pipeline.

These assert real data (not mocks). DB-dependent tests skip when ontoloom PG is
unavailable.
"""

from __future__ import annotations

import json
from pathlib import Path

import ontology_extract as X
import ontology_query as Q
import ontology_schema as S
import pytest
import yaml
from domains.ontoloom.connectors import store

FLEET = Path(__file__).resolve().parents[1]
YAML_PATH = FLEET / "docs" / "ontology" / "fleet-ontology.yaml"
ROLE_IDS = {
    "xiaomantou", "ningque", "tingtingyuli", "zhuomuniao", "luban",
    "moke", "huashi", "suanpan", "maotouying", "panguan",
}


def test_schema_yaml_has_12_classes_and_valid_links():
    data = yaml.safe_load(YAML_PATH.read_text(encoding="utf-8"))
    classes = data.get("classes") or []
    assert len(classes) == 12
    keys = {c.get("key") for c in classes}
    assert keys == {
        "Fleet", "FleetRole", "FleetRun", "FleetTask", "FleetSession",
        "FleetTokenUsage", "FleetBudget", "FleetModel", "FleetWave",
        "FleetQueueItem", "FleetIssue", "FleetDispatch",
    }
    for cls in classes:
        for lt in cls.get("link_types") or []:
            assert lt.get("target") in keys, (cls.get("key"), lt.get("target"))


def test_schema_registers_12_fleet_types():
    from domains.ontoloom.schema.object_type import ONTOLOGY_REGISTRY

    result = S.register_fleet_types()
    assert result["count"] == 12
    for key in result["registered"]:
        assert key in ONTOLOGY_REGISTRY


def test_extract_counts_are_real():
    counts = X.counts(X.build_all())
    assert counts["Fleet"] == 1
    assert counts["FleetRole"] == 10
    assert counts["FleetRun"] >= 3
    assert counts["FleetIssue"] >= 1
    assert counts["FleetSession"] >= 1000
    assert counts["FleetTokenUsage"] >= 1
    assert counts["FleetModel"] >= 1
    assert counts["FleetBudget"] >= 1
    assert counts["FleetQueueItem"] == 0
    assert counts["FleetWave"] == 0
    assert counts["FleetDispatch"] >= 300


def test_extract_roles_match_fleet_yaml():
    roles = X.extract_roles()
    assert {r["id"] for r in roles} == ROLE_IDS
    ningque = next(r for r in roles if r["id"] == "ningque")
    assert ningque["autonomy_max"] == "L2"
    assert ningque["model_id"] == "H/Pangu_505B_ultra"
    assert ningque["human_owner"] == "董事长"


def test_extract_run_verdict_is_real():
    runs = X.extract_runs()
    run = next(r for r in runs if r["id"] == "ambition-injection-20261210")
    assert run["verdict"] == "PASS"
    assert run["degraded_independence"] is True
    assert run["has_cost"] is False


def test_extract_issue_mentions_gitignore():
    issues = X.extract_issues()
    assert any(".gitignore" in str(i.get("finding") or "") for i in issues)


def test_extract_dispatches_are_unknown_outcome():
    dispatches = X.extract_dispatches()
    assert len(dispatches) >= 300
    assert all(d["outcome"] == "unknown" for d in dispatches)


def test_billing_fields_on_go_models():
    rows = X.build_all()
    models = [r for r in rows if r["object_type"] == "FleetModel"]
    go = [m for m in models if m.get("plan") == "Go Plus"]
    assert go, "no Go Plus model lanes"
    for m in go:
        assert m["billing_unit"] == "per_1M_tokens"
        assert m["input_price"] > 0 and m["output_price"] > 0
        assert m["monthly_limit_usd"] > 0
        assert "opencode.ai/console/go" in m["pricing_source"]
        assert m["estimated_cost_usd"] >= 0
    roles = [r for r in rows if r["object_type"] == "FleetRole"]
    assert all("estimated_cost_usd" in r for r in roles)


def test_billing_math_matches_real_usage():
    rows = X.build_all()
    usage = {r["model_id"]: r for r in rows if r["object_type"] == "FleetTokenUsage"}
    u = usage.get("opencode-go-ningque/deepseek-v4.1-flash")
    if not u:
        pytest.skip("Go lane not present")
    expected = (
        u["tokens_input"] / 1e6 * u["input_price"]
        + u["tokens_output"] / 1e6 * u["output_price"]
        + u["tokens_cache_read"] / 1e6 * u["cache_read_price"]
    )
    assert abs(float(u["estimated_cost_usd"]) - expected) < 1e-4


def test_extract_budget_policy_row():
    budget = X.extract_budget()
    policy = next(b for b in budget if b["id"] == "policy")
    assert policy["fleet_usd"] == 10
    assert policy["fleet_tokens"] == 3_000_000_000


@pytest.mark.skipif(not store.db_available(), reason="ontoloom PG unavailable")
def test_load_persists_real_counts():
    import ontology_load as L

    result = L.load(replace=True)
    assert result["ok"] is True, result.get("error")
    counts = result["counts"]
    assert counts["Fleet"] == 1
    assert counts["FleetRole"] == 10
    assert counts["FleetRun"] >= 3
    assert counts["FleetSession"] >= 1000
    assert counts["FleetTokenUsage"] >= 1
    assert counts["FleetModel"] >= 1
    assert counts["FleetBudget"] >= 1
    assert counts["FleetIssue"] >= 1
    assert counts["FleetDispatch"] >= 300
    assert counts["FleetQueueItem"] == 0
    assert counts["FleetWave"] == 0


@pytest.mark.skipif(not store.db_available(), reason="ontoloom PG unavailable")
def test_oldk_queries_return_real_rows():
    queries = Q.run_queries()
    for key, query in queries.items():
        assert query.get("ok"), (key, query.get("error"))
        assert query.get("count") >= 0
    # exact structural checks on the real rows
    assert queries["Q1"]["rows"][0]["name"] == "nq.fleet"
    assert len(queries["Q2"]["rows"]) == 10
    assert queries["Q5"]["rows"][0]["verdict"] == "PASS"
    assert queries["Q10"]["count"] >= 300
    assert queries["Q12"]["count"] == 0
    assert queries["Q13"]["count"] == 0


def test_counts_artifact_schema():
    path = FLEET.parent / ".fleet" / "ontology" / "counts.json"
    if not path.exists():
        pytest.skip("counts.json not generated yet")
    data = json.loads(path.read_text(encoding="utf-8"))
    assert "counts" in data
    assert data["counts"]["FleetRole"] == 10
    assert data["counts"]["Fleet"] == 1


def test_build_run_scopes_to_one_run():
    rows = X.build_run("ambition-injection-20261210")
    types = {r["object_type"] for r in rows}
    assert "FleetRun" in types
    assert "FleetIssue" in types
    assert all(r.get("realm") == "fleet" for r in rows)
    assert len(rows) < len(X.build_all())
    run = next(r for r in rows if r["object_type"] == "FleetRun")
    assert run["id"] == "ambition-injection-20261210"
    assert all(lt.get("rel") != "has_session" for lt in run["_links"])


def test_machinery_map_maps_abox_to_machinery():
    import machinery_map as M

    rows = [
        {"object_type": "FleetRun", "id": "r1", "role_id": "fleet-luban",
         "created_at": "2026-12-22T00:00:00+00:00"},
        {"object_type": "FleetDispatch", "id": "d1", "subagent_type": "fleet-luban",
         "ts": "2026-12-22T00:00:01+00:00"},
        {"object_type": "FleetSession", "id": "s1", "agent": "fleet-luban",
         "time_created": "1798000000000", "time_updated": "1798000060000"},
        {"object_type": "FleetIssue", "id": "i1", "run_id": "r1", "criterion": "c",
         "severity": "high", "finding": "f"},
    ]
    events = M.rows_to_events(rows)
    acts = [e["activity"] for e in events]
    assert "run.start" in acts
    assert "dispatch.fleet-luban" in acts
    assert "session.start.fleet-luban" in acts
    assert "session.end.fleet-luban" in acts
    assert "run.verdict" in acts
    result = M.analyze(rows)
    assert result["ok"] is True
    assert result["event_count"] >= 5
    assert result["dfg"]["edges"]
    assert isinstance(result["conformance"]["conforms"], bool)
    assert result["metrics"]["cases"] == 1
