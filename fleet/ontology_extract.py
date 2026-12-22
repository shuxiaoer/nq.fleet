"""Fleet ontology extractors — read REAL nq.fleet state into instance dicts.

Sources (all read-only):
  fleet/fleet.yaml                       -> Fleet, FleetRole, FleetBudget(policy)
  .fleet/runs/<run_id>/                  -> FleetRun, FleetIssue
  ~/.local/share/opencode/opencode.db     -> FleetSession, FleetTokenUsage, FleetModel
  ~/.local/state/nq.fleet/dispatches.jsonl -> FleetDispatch
  .fleet/sessions/<id>/manifest.json      -> FleetSession (if not already in opencode.db)
  .fleet/queue/*, .fleet/budget/*          -> FleetQueueItem, FleetWave, FleetBudget (if present)

Never writes to a source. Queue/waves are empty in this checkout; they are
represented as zero rows, never fabricated.
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

import yaml

REPO = Path("/Volumes/codebase/nq.fleet")
FLEET_YAML = REPO / "fleet" / "fleet.yaml"
RUNS_DIR = REPO / ".fleet" / "runs"
SESSIONS_DIR = REPO / ".fleet" / "sessions"
QUEUE_DIR = REPO / ".fleet" / "queue"
BUDGET_DIR = REPO / ".fleet" / "budget"
OPENCODE_DB = Path.home() / ".local" / "share" / "opencode" / "opencode.db"
DISPATCHES = Path.home() / ".local" / "state" / "nq.fleet" / "dispatches.jsonl"

FREE_FALLBACK = {
    "deepseek-v4.1-flash", "deepseek-v4-pro", "deepseek-v4-flash",
    "qwen3.8-max", "qwen3.8-flash", "glm-5.3", "glm-5.3-flash",
    "glm-5.4", "auto", "Pangu_505B_ultra",
}
PAID_PROVIDERS = {"Go", "opencode-go-ningque"}
GO_PROVIDERS = {"Go", "opencode-go-ningque"}

# opencode Go / Go Plus list prices, USD per 1M tokens; Go Plus monthly allowance
# in $ at list token prices. Source: https://opencode.ai/console/go
# (token prices are identical across Go, Go Plus and Go Teams).
GO_PRICING: dict[str, dict] = {
    "gemini-4-argon": {"input": 4.00, "output": 20.00, "cache_read": 0.20, "monthly_limit_go_plus": 60},
    "glm-5.3": {"input": 1.40, "output": 4.40, "cache_read": 0.26, "monthly_limit_go_plus": 400},
    "glm-5.3-flash": {"input": 0.15, "output": 0.50, "cache_read": 0.03, "monthly_limit_go_plus": 180},
    "glm-5.4": {"input": 1.40, "output": 4.40, "cache_read": 0.26, "monthly_limit_go_plus": 60},
    "deepseek-v4-pro": {"input": 0.66, "output": 1.98, "cache_read": 0.022, "monthly_limit_go_plus": 60},
    "deepseek-v4.1-flash": {"input": 0.30, "output": 1.20, "cache_read": 0.006, "monthly_limit_go_plus": 200},
    "qwen3.8-max": {"input": 2.00, "output": 6.00, "cache_read": 0.25, "monthly_limit_go_plus": 60},
    "qwen3.8-flash": {"input": 0.15, "output": 0.47, "cache_read": 0.016, "monthly_limit_go_plus": 90},
    "qwen3.7-plus": {"input": 0.40, "output": 1.60, "cache_read": 0.04, "monthly_limit_go_plus": 180},
    "qwen4-max": {"input": 1.50, "output": 4.50, "cache_read": 0.075, "monthly_limit_go_plus": 60},
}
GO_PRICING_SOURCE = "https://opencode.ai/console/go"
GO_PLUS_MONTHLY_USD = 40.0


def billing(provider: str, model: str, tokens_input: int, tokens_output: int,
            tokens_cache_read: int) -> dict:
    """Return billing fields for one model lane.

    Go/Go Plus lanes use per-1M-token list prices; pangu/H lanes are free under
    nq.fleet's cost_model=pangu-free. Unknown providers are marked unknown.
    """
    p = GO_PRICING.get(model)
    if provider in GO_PROVIDERS and p:
        est = (
            float(tokens_input or 0) / 1e6 * p["input"]
            + float(tokens_output or 0) / 1e6 * p["output"]
            + float(tokens_cache_read or 0) / 1e6 * p["cache_read"]
        )
        limit = float(p["monthly_limit_go_plus"] or 0)
        return {
            "plan": "Go Plus",
            "billing_unit": "per_1M_tokens",
            "input_price": p["input"],
            "output_price": p["output"],
            "cache_read_price": p["cache_read"],
            "monthly_limit_usd": limit,
            "pricing_source": GO_PRICING_SOURCE,
            "estimated_cost_usd": round(est, 6),
            "allowance_pct": round(100.0 * est / limit, 4) if limit else 0.0,
        }
    free = provider in {"pangu", "H"}
    return {
        "plan": "free (pangu/H)" if free else "unknown",
        "billing_unit": "free" if free else "unknown",
        "input_price": 0.0,
        "output_price": 0.0,
        "cache_read_price": 0.0,
        "monthly_limit_usd": 0,
        "pricing_source": "",
        "estimated_cost_usd": 0.0,
        "allowance_pct": 0.0,
    }


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _package_version() -> str:
    try:
        data = json.loads((REPO / "package.json").read_text(encoding="utf-8"))
        return str(data.get("version") or "0.0.0")
    except Exception:
        return "0.0.0"


def _fleet_yaml() -> dict:
    try:
        return yaml.safe_load(FLEET_YAML.read_text(encoding="utf-8")) or {}
    except Exception:
        return {}


def _role_list() -> list[dict]:
    data = _fleet_yaml()
    roles = data.get("roles") or []
    return [r for r in roles if isinstance(r, dict) and r.get("id")]


def _budget_block() -> dict:
    return _fleet_yaml().get("budget") or {}


def _model_id(role: dict) -> str:
    return str(role.get("model") or "").strip()


def _playbooks(role: dict) -> list:
    pb = role.get("playbooks")
    if isinstance(pb, list):
        return [str(x) for x in pb]
    single = role.get("playbook")
    return [str(single)] if single else []


def extract_fleet() -> list[dict]:
    b = _budget_block()
    row = {
        "id": "nq.fleet",
        "object_type": "Fleet",
        "name": "nq.fleet",
        "realm": "fleet",
        "version": _package_version(),
        "cost_model": str(b.get("cost_model") or ""),
        "fleet_daily_usd": float(b.get("fleet_daily_usd") or 0),
        "standing_daily_usd": float(b.get("standing_daily_usd") or 0),
        "verification_share_min": float(b.get("verification_share_min") or 0),
        "fleet_daily_tokens": int(b.get("fleet_daily_tokens") or 0),
        "standing_daily_tokens": int(b.get("standing_daily_tokens") or 0),
        "updated_at": _now_iso(),
        "_source": "fleet/fleet.yaml",
        "_links": [],
    }
    return [row]


def extract_roles() -> list[dict]:
    rows = []
    for role in _role_list():
        rid = str(role["id"])
        rows.append({
            "id": rid,
            "object_type": "FleetRole",
            "name": str(role.get("name") or rid),
            "realm": "fleet",
            "activation": str(role.get("activation") or ""),
            "human_owner": str(role.get("human_owner") or ""),
            "autonomy_max": str(role.get("autonomy_max") or ""),
            "daily_budget_usd": float(role.get("daily_budget_usd") or 0),
            "daily_budget_tokens": int(role.get("daily_budget_tokens") or 0),
            "scorecard_dim": str(role.get("scorecard_dim") or ""),
            "model_id": _model_id(role),
            "permissions": role.get("permissions") or {},
            "cadence": role.get("cadence") or [],
            "playbooks": _playbooks(role),
            "_source": "fleet/fleet.yaml",
            "_links": [],
        })
    return rows


def _read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}


def extract_runs() -> list[dict]:
    rows = []
    if not RUNS_DIR.exists():
        return rows
    for entry in sorted(RUNS_DIR.iterdir()):
        if not entry.is_dir():
            continue
        meta = _read_json(entry / "run.yaml") if (entry / "run.yaml").exists() else {}
        if not meta:
            try:
                meta = yaml.safe_load((entry / "run.yaml").read_text(encoding="utf-8")) or {}
            except Exception:
                meta = {}
        verdict = _read_json(entry / "verdict.json")
        criteria = verdict.get("criteria") or {}
        passed = sum(1 for v in criteria.values() if isinstance(v, dict) and v.get("pass"))
        rows.append({
            "id": entry.name,
            "object_type": "FleetRun",
            "name": entry.name,
            "realm": "fleet",
            "role_id": str(meta.get("role_id") or verdict.get("author_id") or ""),
            "trigger": str(meta.get("trigger") or ""),
            "base": str(meta.get("base") or ""),
            "head": str(meta.get("head") or ""),
            "commit_sha": str(meta.get("commit_sha") or verdict.get("commit_sha") or ""),
            "author": str(meta.get("author") or verdict.get("author_id") or ""),
            "author_family": str(meta.get("author_family") or ""),
            "verdict": str(verdict.get("verdict") or ""),
            "reason_code": str(verdict.get("reason_code") or ""),
            "degraded_independence": bool(verdict.get("degraded_independence")),
            "judge_id": str(verdict.get("judge_id") or ""),
            "verdict_at": str(verdict.get("created_at") or ""),
            "has_cost": (entry / "cost.json").exists(),
            "criteria_passed": int(passed),
            "criteria_total": len(criteria),
            "created_at": str(meta.get("created_at") or ""),
            "sessions": [str(x) for x in (meta.get("sessions") or [])],
            "dispatch_ids": [str(x) for x in (meta.get("dispatch_ids") or [])],
            "_source": str(entry),
            "_links": [],
        })
    return rows


def extract_issues() -> list[dict]:
    rows = []
    if not RUNS_DIR.exists():
        return rows
    for entry in sorted(RUNS_DIR.iterdir()):
        verdict = _read_json(entry / "verdict.json")
        findings = verdict.get("findings") or []
        for i, f in enumerate(findings):
            if not isinstance(f, dict):
                continue
            crit = str(f.get("criterion") or f.get("severity") or i)
            rows.append({
                "id": f"{entry.name}:{crit}",
                "object_type": "FleetIssue",
                "name": f"{entry.name}:{crit}",
                "realm": "fleet",
                "run_id": entry.name,
                "criterion": crit,
                "severity": str(f.get("severity") or ""),
                "finding": str(f.get("finding") or ""),
                "evidence": str(f.get("evidence") or ""),
                "fix": str(f.get("fix") or ""),
                "source": "verdict.json",
                "_source": str(entry / "verdict.json"),
                "_links": [],
            })
    return rows


def _connect_ro() -> sqlite3.Connection:
    if not OPENCODE_DB.exists():
        raise FileNotFoundError(str(OPENCODE_DB))
    return sqlite3.connect(f"file:{OPENCODE_DB}?mode=ro", uri=True, timeout=30)


def _json_model(raw) -> tuple[str, str]:
    try:
        m = json.loads(raw) if isinstance(raw, str) else {}
        return str(m.get("providerID") or ""), str(m.get("id") or "")
    except Exception:
        return "", ""


def extract_sessions() -> list[dict]:
    rows = []
    conn = None
    try:
        conn = _connect_ro()
        cur = conn.cursor()
        cur.execute("SELECT id, agent, model, tokens_input, tokens_output, tokens_cache_read, cost, time_created, time_updated, revert FROM session")
        for sid, agent, model, tin, tout, tcr, cost, tc, tu, revert in cur.fetchall():
            provider, model_id = _json_model(model)
            dur = round((int(tu or 0) - int(tc or 0)) / 1000.0, 1)
            rows.append({
                "id": str(sid),
                "object_type": "FleetSession",
                "name": str(sid),
                "realm": "fleet",
                "agent": str(agent or "(none)"),
                "model_id": model_id,
                "provider": provider,
                "tokens_input": int(tin or 0),
                "tokens_output": int(tout or 0),
                "tokens_cache_read": int(tcr or 0),
                "cost": float(cost or 0),
                "time_created": str(tc or ""),
                "time_updated": str(tu or ""),
                "avg_duration_s": dur,
                "reverts": 1 if revert else 0,
                "source": "opencode.db",
                "_source": "opencode.db:session",
                "_links": [],
            })
    except FileNotFoundError:
        return []
    finally:
        if conn is not None:
            conn.close()
    # fleet session manifests (if not already present)
    if SESSIONS_DIR.exists():
        have = {r["id"] for r in rows}
        for mf in SESSIONS_DIR.glob("*/manifest.json"):
            d = _read_json(mf)
            sid = str(d.get("session_id") or mf.parent.name)
            if not sid or sid in have:
                continue
            rows.append({
                "id": sid,
                "object_type": "FleetSession",
                "name": sid,
                "realm": "fleet",
                "agent": str(d.get("agent") or ""),
                "model_id": "",
                "provider": "",
                "tokens_input": 0,
                "tokens_output": 0,
                "tokens_cache_read": 0,
                "cost": 0.0,
                "time_created": str(d.get("created_at") or ""),
                "time_updated": str(d.get("updated_at") or ""),
                "avg_duration_s": 0.0,
                "reverts": 0,
                "source": "fleet_manifest",
                "_source": str(mf),
                "_links": [],
            })
    return rows


def _tool_error_map(conn: sqlite3.Connection, days: int = 7) -> dict[tuple[str, str], dict]:
    out: dict[tuple[str, str], dict] = {}
    try:
        start = int((datetime.now(timezone.utc).timestamp() - days * 86400) * 1000)
        cur = conn.cursor()
        cur.execute(
            """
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
                AND s.time_created >= ?
                AND s.model IS NOT NULL
            ) t
            GROUP BY provider, model
            """,
            (start,),
        )
        for provider, model, errors, calls in cur.fetchall():
            out[(provider, model)] = {
                "errors": int(errors or 0),
                "calls": int(calls or 0),
                "err_pct": round(100.0 * (errors or 0) / (calls or 1), 2),
            }
    except Exception:
        return {}
    return out


def extract_token_usage() -> list[dict]:
    rows = []
    conn = None
    try:
        conn = _connect_ro()
        cur = conn.cursor()
        cur.execute(
            """
            SELECT prov, mid, COUNT(*) AS sessions,
                   COALESCE(SUM(tin),0) AS tin,
                   COALESCE(SUM(tout),0) AS tout,
                   COALESCE(SUM(tcr),0) AS tcr,
                   COALESCE(SUM(cost),0) AS cost,
                   COALESCE(MIN(tc),0) AS wstart,
                   COALESCE(MAX(tc),0) AS wend,
                   ROUND(AVG((tu-tc)/1000.0),1) AS avg_s,
                   SUM(CASE WHEN revert IS NOT NULL AND revert != '' THEN 1 ELSE 0 END) AS reverts
            FROM (
              SELECT json_extract(model,'$.providerID') AS prov,
                     json_extract(model,'$.id') AS mid,
                     tokens_input AS tin, tokens_output AS tout,
                     tokens_cache_read AS tcr, cost, time_created AS tc,
                     time_updated AS tu, revert
              FROM session
              WHERE model IS NOT NULL
            ) t
            GROUP BY prov, mid
            """
        )
        errs = _tool_error_map(conn)
        for provider, model, sessions, tin, tout, tcr, cost, wstart, wend, avg_s, reverts in cur.fetchall():
            e = errs.get((provider, model), {"errors": 0, "calls": 0, "err_pct": 0.0})
            b = billing(provider, model, int(tin or 0), int(tout or 0), int(tcr or 0))
            rows.append({
                "id": f"tu:{provider}:{model}:all",
                "object_type": "FleetTokenUsage",
                "name": f"tu:{provider}:{model}:all",
                "realm": "fleet",
                "model_id": f"{provider}/{model}",
                "provider": provider,
                "window_start": str(wstart or ""),
                "window_end": str(wend or ""),
                "session_count": int(sessions or 0),
                "tokens_input": int(tin or 0),
                "tokens_output": int(tout or 0),
                "tokens_cache_read": int(tcr or 0),
                "cost_usd": float(cost or 0),
                "avg_session_s": float(avg_s or 0),
                "reverts": int(reverts or 0),
                "tool_errors": int(e["errors"]),
                "tool_calls": int(e["calls"]),
                "err_pct": float(e["err_pct"]),
                **b,
                "_source": "opencode.db:session+part",
                "_links": [],
            })
    except FileNotFoundError:
        return []
    finally:
        if conn is not None:
            conn.close()
    return rows


def extract_models() -> list[dict]:
    rows = []
    conn = None
    try:
        conn = _connect_ro()
        cur = conn.cursor()
        cur.execute(
            """
            SELECT prov, mid, COUNT(*) AS sessions,
                   COALESCE(SUM(tin),0) AS tin,
                   COALESCE(SUM(tout),0) AS tout,
                   COALESCE(SUM(tcr),0) AS tcr,
                   COALESCE(SUM(cost),0) AS cost
            FROM (
              SELECT json_extract(model,'$.providerID') AS prov,
                     json_extract(model,'$.id') AS mid,
                     tokens_input AS tin, tokens_output AS tout,
                     tokens_cache_read AS tcr, cost
              FROM session
              WHERE model IS NOT NULL
            ) t
            GROUP BY prov, mid
            """
        )
        errs = _tool_error_map(conn)
        for provider, model, sessions, tin, tout, tcr, cost in cur.fetchall():
            e = errs.get((provider, model), {"err_pct": 0.0})
            paid = provider in PAID_PROVIDERS
            if paid and model in FREE_FALLBACK:
                rec = "drop-to-fallback"
            elif float(e["err_pct"]) > 5.0:
                rec = "upshift"
            else:
                rec = "keep"
            b = billing(provider, model, int(tin or 0), int(tout or 0), int(tcr or 0))
            rows.append({
                "id": f"{provider}/{model}",
                "object_type": "FleetModel",
                "name": f"{provider}/{model}",
                "realm": "fleet",
                "provider": provider,
                "paid": paid,
                "sessions": int(sessions or 0),
                "tokens_input": int(tin or 0),
                "tokens_output": int(tout or 0),
                "tokens_cache_read": int(tcr or 0),
                "cost_usd": float(cost or 0),
                "err_pct": float(e["err_pct"]),
                "recommendation": rec,
                **b,
                "_source": "opencode.db:session",
                "_links": [],
            })
    except FileNotFoundError:
        return []
    finally:
        if conn is not None:
            conn.close()
    return rows


def extract_budget() -> list[dict]:
    b = _budget_block()
    rows = [{
        "id": "policy",
        "object_type": "FleetBudget",
        "name": "policy",
        "realm": "fleet",
        "day": "policy",
        "fleet_usd": float(b.get("fleet_daily_usd") or 0),
        "verification_usd": 0.0,
        "fleet_tokens": int(b.get("fleet_daily_tokens") or 0),
        "verification_tokens": 0,
        "verification_share": 0.0,
        "agents": {},
        "source": "fleet.yaml",
        "_source": "fleet/fleet.yaml",
        "_links": [],
    }]
    if BUDGET_DIR.exists():
        for path in sorted(BUDGET_DIR.glob("*.json")):
            d = _read_json(path)
            if not d:
                continue
            rows.append({
                "id": str(d.get("day") or path.stem),
                "object_type": "FleetBudget",
                "name": str(d.get("day") or path.stem),
                "realm": "fleet",
                "day": str(d.get("day") or path.stem),
                "fleet_usd": float(d.get("fleet_usd") or 0),
                "verification_usd": float(d.get("verification_usd") or 0),
                "fleet_tokens": int(d.get("fleet_tokens") or 0),
                "verification_tokens": int(d.get("verification_tokens") or 0),
                "verification_share": float(d.get("verification_share") or 0),
                "agents": d.get("agents") or {},
                "source": str(path),
                "_source": str(path),
                "_links": [],
            })
    return rows


def extract_queue() -> list[dict]:
    rows: list[dict] = []
    for name in ("overnight-queue.yaml", "overnight-queue.json"):
        path = QUEUE_DIR / name
        if not path.exists():
            continue
        data = _read_json(path) if path.suffix == ".json" else (yaml.safe_load(path.read_text(encoding="utf-8")) or {})
        for task in data.get("tasks") or []:
            if not isinstance(task, dict) or not task.get("id"):
                continue
            tid = str(task["id"])
            rows.append({
                "id": tid,
                "object_type": "FleetQueueItem",
                "name": str(task.get("title") or tid),
                "realm": "fleet",
                "role_id": str(task.get("role") or ""),
                "status": str(task.get("status") or "todo"),
                "acceptance": task.get("acceptance") or [],
                "priority": str(task.get("priority") or ""),
                "_source": str(path),
                "_links": [],
            })
        break
    return rows


def extract_waves() -> list[dict]:
    rows: list[dict] = []
    for name in ("waves.yaml", "waves.json"):
        path = QUEUE_DIR / name
        if not path.exists():
            continue
        data = _read_json(path) if path.suffix == ".json" else (yaml.safe_load(path.read_text(encoding="utf-8")) or {})
        for wave in data.get("waves") or []:
            if not isinstance(wave, dict) or not wave.get("id"):
                continue
            wid = str(wave["id"])
            rows.append({
                "id": wid,
                "object_type": "FleetWave",
                "name": wid,
                "realm": "fleet",
                "title": str(wave.get("title") or ""),
                "status": str(wave.get("status") or ""),
                "tasks": [str(x) for x in (wave.get("tasks") or [])],
                "depends_on": [str(x) for x in (wave.get("depends_on") or [])],
                "_source": str(path),
                "_links": [],
            })
        break
    return rows


def extract_dispatches() -> list[dict]:
    rows = []
    if not DISPATCHES.exists():
        return rows
    idx = 0
    for line in DISPATCHES.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        ts = str(d.get("ts") or "")
        sid = str(d.get("sessionID") or "")
        rows.append({
            "id": f"{ts}:{sid}:{idx}",
            "object_type": "FleetDispatch",
            "name": f"{ts}:{sid}:{idx}",
            "realm": "fleet",
            "ts": ts,
            "session_id": sid,
            "run_id": str(d.get("run_id") or ""),
            "category": str(d.get("category") or ""),
            "subagent_type": str(d.get("subagent_type") or ""),
            "guard_action": str(d.get("guardAction") or ""),
            "prompt_preview": str(d.get("promptPreview") or "")[:300],
            "outcome": str(d.get("outcome") or "unknown"),
            "_source": str(DISPATCHES),
            "_links": [],
        })
        idx += 1
    return rows


def _link(rel: str, target: str) -> dict:
    return {"rel": rel, "target": target}


def build_all() -> list[dict]:
    fleet = extract_fleet()
    roles = extract_roles()
    runs = extract_runs()
    issues = extract_issues()
    sessions = extract_sessions()
    usage = extract_token_usage()
    models = extract_models()
    budget = extract_budget()
    queue = extract_queue()
    waves = extract_waves()
    dispatches = extract_dispatches()

    role_ids = {r["id"] for r in roles}
    model_ids = {m["id"] for m in models}
    run_ids = {r["id"] for r in runs}
    session_ids = {s["id"] for s in sessions}
    tu_ids = {u["id"] for u in usage}
    issue_ids = {i["id"] for i in issues}
    dispatch_ids = {d["id"] for d in dispatches}

    runs_by_role: dict[str, list[str]] = {}
    for r in runs:
        runs_by_role.setdefault(r["role_id"], []).append(r["id"])
    dispatches_by_role: dict[str, list[str]] = {}
    for d in dispatches:
        role = d["subagent_type"]
        if role.startswith("fleet-"):
            dispatches_by_role.setdefault(role, []).append(d["id"])
    usage_by_role: dict[str, list[str]] = {}
    for u in usage:
        for rid, role in ((r["id"], r) for r in roles):
            if role.get("model_id") == u.get("model_id"):
                usage_by_role.setdefault(rid, []).append(u["id"])
    sessions_by_model: dict[str, list[str]] = {}
    for s in sessions:
        sessions_by_model.setdefault(f"{s['provider']}/{s['model_id']}", []).append(s["id"])
    roles_by_model: dict[str, list[str]] = {}
    for r in roles:
        roles_by_model.setdefault(r.get("model_id"), []).append(r["id"])

    usage_by_model = {u["model_id"]: u for u in usage}
    for r in roles:
        u = usage_by_model.get(r["model_id"]) or {}
        r["plan"] = u.get("plan", "unknown")
        r["billing_unit"] = u.get("billing_unit", "unknown")
        r["estimated_cost_usd"] = float(u.get("estimated_cost_usd") or 0)

    # Fleet links
    if fleet:
        fleet[0]["_links"] = [
            _link("has_role", r["id"]) for r in roles
        ] + [
            _link("has_run", r["id"]) for r in runs
        ] + [
            _link("has_session", s["id"]) for s in sessions
        ] + [
            _link("has_token_usage", u["id"]) for u in usage
        ] + [
            _link("has_budget", b["id"]) for b in budget
        ] + [
            _link("has_model", m["id"]) for m in models
        ] + [
            _link("has_wave", w["id"]) for w in waves
        ] + [
            _link("has_queue_item", q["id"]) for q in queue
        ] + [
            _link("has_issue", i["id"]) for i in issues
        ] + [
            _link("has_dispatch", d["id"]) for d in dispatches
        ]

    # Role links
    for r in roles:
        rid = r["id"]
        links = [_link("has_run", x) for x in runs_by_role.get(rid, [])]
        links += [_link("has_dispatch", x) for x in dispatches_by_role.get(rid, [])]
        if r["model_id"] in model_ids:
            links.append(_link("uses_model", r["model_id"]))
        links += [_link("has_token_usage", x) for x in usage_by_role.get(rid, [])]
        links += [_link("has_budget", "policy")]
        r["_links"] = links

    # Run links
    for r in runs:
        r["_links"] = ([_link("by_role", r["role_id"])] if r["role_id"] in role_ids else [])
        r["_links"] += [_link("has_issue", i["id"]) for i in issues if i["run_id"] == r["id"]]
        r["_links"] += [_link("has_session", s) for s in (r.get("sessions") or [])]
        r["_links"] += [_link("has_dispatch", d) for d in (r.get("dispatch_ids") or [])]
        role_model = next((role["model_id"] for role in roles if role["id"] == r["role_id"]), "")
        if role_model in model_ids:
            r["_links"].append(_link("uses_model", role_model))

    # Session links
    for s in sessions:
        role = f"fleet-{s['agent']}" if s["agent"].startswith("fleet-") else ""
        s["_links"] = ([_link("by_role", role)] if role in role_ids else [])
        model_key = f"{s['provider']}/{s['model_id']}"
        if model_key in model_ids:
            s["_links"].append(_link("uses_model", model_key))
        tu = f"tu:{s['provider']}:{s['model_id']}:all"
        if tu in tu_ids:
            s["_links"].append(_link("has_token_usage", tu))

    # TokenUsage links
    for u in usage:
        u["_links"] = ([_link("by_model", u["model_id"])] if u["model_id"] in model_ids else [])
        for rid, role in ((r["id"], r) for r in roles):
            if role.get("model_id") == u.get("model_id"):
                u["_links"].append(_link("by_role", rid))

    # Model links
    for m in models:
        m["_links"] = [
            _link("used_by_role", rid) for rid in roles_by_model.get(m["id"], [])
        ] + [
            _link("has_token_usage", u["id"]) for u in usage if u["model_id"] == m["id"]
        ] + [
            _link("has_session", sid) for sid in sessions_by_model.get(m["id"], [])[:50]
        ]

    # Budget links
    for b in budget:
        b["_links"] = [_link("by_role", rid) for rid in role_ids]

    return fleet + roles + runs + issues + sessions + usage + models + budget + queue + waves + dispatches


def build_run(run_id: str) -> list[dict]:
    """Scope the ABox to one fleet run: the run, its issues, its session tree,
    its dispatches, plus the Fleet/role/model rows they reference.

    This is the run-scoped slice the global build_all() cannot produce.
    """
    run = next((r for r in extract_runs() if r["id"] == run_id), None)
    if run is None:
        return []
    issues = [i for i in extract_issues() if i["run_id"] == run_id]
    session_ids = set(run.get("sessions") or [])
    sessions = [s for s in extract_sessions() if s["id"] in session_ids]
    dispatch_ids = set(run.get("dispatch_ids") or [])
    dispatches = [d for d in extract_dispatches()
                  if d["id"] in dispatch_ids or (d.get("run_id") == run_id)]
    roles = [r for r in extract_roles() if r["id"] == run.get("role_id")]
    used_models = {f"{s['provider']}/{s['model_id']}" for s in sessions
                   if s.get("provider") or s.get("model_id")}
    models = [m for m in extract_models() if m["id"] in used_models] if used_models else []
    fleet = extract_fleet()

    run["_links"] = ([_link("by_role", run["role_id"])] if run.get("role_id") else [])
    run["_links"] += [_link("has_issue", i["id"]) for i in issues]
    run["_links"] += [_link("has_session", s["id"]) for s in sessions]
    run["_links"] += [_link("has_dispatch", d["id"]) for d in dispatches]
    return fleet + roles + [run] + issues + sessions + dispatches + models


FLEET_TYPES = [
    "Fleet", "FleetRole", "FleetRun", "FleetTask", "FleetSession",
    "FleetTokenUsage", "FleetBudget", "FleetModel", "FleetWave",
    "FleetQueueItem", "FleetIssue", "FleetDispatch",
]


def counts(rows: list[dict] | None = None) -> dict:
    rows = rows if rows is not None else build_all()
    out: dict[str, int] = {t: 0 for t in FLEET_TYPES}
    for r in rows:
        out[r["object_type"]] = out.get(r["object_type"], 0) + 1
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="Extract fleet ontology ABox")
    ap.add_argument("--run", default="", metavar="ID", help="scope ABox to one fleet run")
    ap.add_argument("--out", default="", metavar="PATH", help="write scoped ABox JSON here")
    args = ap.parse_args()
    rows = build_run(args.run) if args.run else build_all()
    c = counts(rows)
    if args.out:
        from pathlib import Path as _P
        _P(args.out).write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"counts": c, "rows": len(rows)}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
