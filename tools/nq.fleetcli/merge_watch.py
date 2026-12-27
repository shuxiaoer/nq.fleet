#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""merge_watch.py — Fleet merge-watch runner (Python port of fleet/mergeWatch.js).

把"待你合并"推送升级为可追踪、退避、销账的循环。语义 1:1 移植自 nq.fleet 的
fleet/mergeWatch.js + fleet/report.js 的 collectMergeNeeded / mergeAtText / mergeAtParams：

  - collect_merge_needed（原 report.js collectMergeNeeded）挑出 BLOCKED/READY 的开放 PR
  - ack 台账（~/.ontonexus-auto/merge-ack.json）：last_notified 用 epoch，last_mergeable 供 sticky
  - 退避：新 PR 立即推；未合并的 <1h 每 15 分钟、≥1h 每小时重推
  - 升级：READY→BLOCKED（新出现冲突）立即重推，绕过退避
  - 合并/关闭后自动销账（不在下一轮 needed 里即被剪除）

@mention：自定义机器人只认 text 内 at 标签（open_id 指定人 / user_id="all" @所有人）；
手机号 atMobiles / isAtAll 字段对自定义机器人无效，仅遗留 best-effort。

fleet = brain（in-process 治理），CLI = hands（本模块：gh 扫描 + 台账 + 飞书推送）。
"""

import json
import os
import re
import sys
import subprocess
import time
import urllib.request

# colocated module (this dir is on sys.path when driven by the CLI; make it
# explicit so the import also works under a bare import/test harness).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import feishu_dm as feishu_dm  # noqa: E402
from datetime import datetime, timezone

# 与 fleet/mergeWatch.js 保持一致的常量
BACKOFF_FRESH = 900   # <1h 等待：每 15 分钟提醒一次
BACKOFF_STALE = 3600  # ≥1h 等待：每小时提醒一次

MERGE_SKIP_BRANCH_PREFIXES = ["dependabot/"]


# ---------------------------------------------------------------- 台账路径
def merge_ack_path():
    """台账默认放仓库外（~/.ontonexus-auto），与 ontonexus Python 哨兵共用同一份。

    与 root（gh 扫描的仓库目录）无关；测试隔离用 MERGE_ACK_PATH 指向临时文件。
    """
    override = os.environ.get("MERGE_ACK_PATH")
    if override:
        return override
    home = os.environ.get("HOME") or "."
    return os.path.join(home, ".ontonexus-auto", "merge-ack.json")


def load_merge_ack(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict) or not isinstance(data.get("prs"), dict):
            return {"prs": {}}
        return data
    except Exception:
        return {"prs": {}}


def save_merge_ack(path, data):
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    except Exception:
        # 台账写失败非致命（下一轮重推，保守不丢提醒）
        pass


# ---------------------------------------------------------------- 时间
def _parse_ts_ms(value):
    """JS Date.parse 近似：返回 epoch 毫秒，无法解析返回 None。"""
    if value is None:
        return None
    s = str(value).replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(s)
    except (ValueError, TypeError):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp() * 1000.0


def to_epoch(value):
    """JS toEpoch：数值原样，ISO 字符串转 epoch 秒，其余 0.0。"""
    if value is None:
        return 0.0
    if isinstance(value, bool):
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    ts = _parse_ts_ms(value)
    return ts / 1000.0 if ts is not None else 0.0


def _iso(now_sec):
    """JS new Date(now_sec*1000).toISOString() -> 'YYYY-MM-DDTHH:MM:SS.sssZ'."""
    dt = datetime.fromtimestamp(now_sec, tz=timezone.utc)
    ms = dt.microsecond // 1000
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + ("%03dZ" % ms)


def age_hours(iso, now_ms):
    """JS ageHours：非有限 -> 0；否则 max(0,(now_ms-ts)/3600000)。"""
    ts = _parse_ts_ms(iso)
    if ts is None:
        return 0.0
    return max(0.0, (now_ms - ts) / 3600000.0)


# ---------------------------------------------------------------- gh 查询
def _gh(args, cwd=None, timeout=30):
    """跑 gh，返回 (ok, stdout)。ok=False 表示 gh 不可用/失败。"""
    try:
        proc = subprocess.run(
            ["gh"] + args,
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except Exception:
        return False, ""
    if proc.returncode != 0:
        return False, ""
    return True, proc.stdout or ""


def gh_pr_mergeable(number, tries=3):
    """单 PR mergeable（带界重试，缓解 GitHub 异步计算返回 UNKNOWN）。"""
    for _ in range(tries):
        ok, out = _gh(["pr", "view", str(number), "--json", "mergeable"], timeout=15)
        if not ok:
            return "UNKNOWN"
        try:
            value = str(json.loads(out or "{}").get("mergeable") or "").upper()
        except Exception:
            return "UNKNOWN"
        if value in ("MERGEABLE", "CONFLICTING"):
            return value
        # 还没算完，等一下再试（只在 UNKNOWN 时短暂重试）。
        time.sleep(2)
    return "UNKNOWN"


def collect_merge_needed(repo=".", repos=None, sticky=None):
    """挑出 BLOCKED/READY 的开放 PR（跳过 dependabot/* 与 draft）。

    返回 {"prs": [...], "ok": True}。与 JS collectMergeNeeded 一致：ok 恒为 True
    （调用方据此始终信任本轮结果）。
    """
    if sticky is None:
        sticky = {}
    targets = repos if (isinstance(repos, list) and len(repos)) else [repo]
    now_ms = time.time() * 1000.0
    needed = []
    for target in targets:
        ok, out = _gh(
            [
                "pr", "list", "--state", "open", "--limit", "100",
                "--json", "number,title,headRefName,baseRefName,mergeable,createdAt,updatedAt,isDraft,url",
            ],
            cwd=target,
            timeout=30,
        )
        if not ok:
            continue
        try:
            raw = json.loads(out or "[]")
        except Exception:
            continue
        for pr in raw if isinstance(raw, list) else []:
            if not isinstance(pr, dict):
                continue
            branch = str(pr.get("headRefName") or "")
            if any(branch.startswith(p) for p in MERGE_SKIP_BRANCH_PREFIXES):
                continue
            if pr.get("isDraft"):
                continue
            mergeable = str(pr.get("mergeable") or "").upper()
            if mergeable == "UNKNOWN":
                mergeable = gh_pr_mergeable(pr.get("number"))
            if mergeable == "UNKNOWN":
                mergeable = str(sticky.get("%s#%s" % (target, pr.get("number"))) or "UNKNOWN").upper()
            if mergeable == "CONFLICTING":
                priority = "BLOCKED"
            elif mergeable == "MERGEABLE":
                priority = "READY"
            else:
                continue
            needed.append({
                "number": pr.get("number"),
                "title": str(pr.get("title") or ""),
                "branch": branch,
                "base": str(pr.get("baseRefName") or ""),
                "repo": target,
                "url": str(pr.get("url") or ""),
                "mergeable": mergeable,
                "priority": priority,
                "age_hours": age_hours(pr.get("createdAt"), now_ms),
            })
    # BLOCKED 优先，再按 age 降序（与 JS sort 比较器一致；稳定排序）。
    needed.sort(key=lambda p: (0 if p["priority"] == "BLOCKED" else 1, -p["age_hours"]))
    return {"prs": needed, "ok": True}


def gh_auto_pr_count(repo="."):
    """供 sentinel 复用的 gh 计数（只数 auto/*）。任一仓成功 -> 总数；全失败 -> None。"""
    targets = repo if isinstance(repo, list) else [repo]
    total = 0
    any_ok = False
    for target in targets:
        ok, out = _gh(
            ["pr", "list", "--state", "open", "--limit", "100", "--json", "headRefName"],
            cwd=target,
            timeout=30,
        )
        if not ok:
            continue
        any_ok = True
        try:
            prs = json.loads(out or "[]")
            total += sum(1 for p in prs if str((p or {}).get("headRefName") or "").startswith("auto/"))
        except Exception:
            pass
    return total if any_ok else None


# ---------------------------------------------------------------- 计划推送
def plan_merge_push(needed, ledger, now_sec, trustworthy=True):
    """决定本轮要推哪些 PR（纯函数）。

    trustworthy=false（gh 不可用）时**不剪除台账**——避免 gh 抖动把待合并 PR 静默丢跟踪。
    台账键 = `${repo}#${number}`：多仓扫描下同号 PR（如各仓 #2）互不覆盖。
    """
    prs = {}
    live = set("%s#%s" % (p["repo"], p["number"]) for p in needed)
    ledger_prs = ledger.get("prs") or {}
    # 仅当本轮 gh 结果可信时才剪除已合并/关闭的条目（自动销账）；gh 抖动则保留。
    if trustworthy:
        for key, entry in ledger_prs.items():
            if key in live:
                prs[key] = entry
    else:
        for key, entry in ledger_prs.items():
            prs[key] = entry
    pushed = []
    for pr in needed:
        key = "%s#%s" % (pr["repo"], pr["number"])
        entry = prs.get(key)
        age_h = float(pr.get("age_hours") or 0)
        last = to_epoch(entry.get("last_notified")) if entry else 0.0
        prev_priority = entry.get("priority") if entry else None
        escalated = bool(entry) and prev_priority == "READY" and pr["priority"] == "BLOCKED"
        if not entry:
            backoff = 0.0
        elif escalated:
            backoff = 0.0
        elif age_h < 1:
            backoff = BACKOFF_FRESH
        else:
            backoff = BACKOFF_STALE
        if entry and now_sec - last < backoff:
            continue
        fs = entry.get("first_seen") if entry else None
        prs[key] = {
            "first_seen": fs if fs is not None else _iso(now_sec),
            "last_notified": now_sec,
            # JS: (entry?.reminded ?? 0) + (entry ? 1 : 0)
            "reminded": ((entry.get("reminded") if entry and entry.get("reminded") is not None else 0)
                         + (1 if entry else 0)),
            "priority": pr["priority"],
            "last_mergeable": pr["mergeable"],
            "repo": pr["repo"],
        }
        pushed.append(key)
    return {"prs": prs, "pushed": pushed}


# ---------------------------------------------------------------- 飞书推送
class _Resp:
    def __init__(self, data):
        self._data = data

    def json(self):
        return self._data


def _default_fetch(url, method, headers, body):
    body_text = body.decode("utf-8") if isinstance(body, (bytes, bytearray)) else str(body or "")
    try:
        req = urllib.request.Request(url, data=body_text.encode("utf-8"), headers=dict(headers or {}), method=method)
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
        try:
            data = json.loads(raw)
        except Exception:
            data = {}
        if not isinstance(data, dict):
            data = {}
        return _Resp(data)
    except Exception:
        return _curl_fetch(url, method, headers, body_text)


def _curl_fetch(url, method, headers, body_text):
    # Fallback for a launchd-style minimal environment where urllib cannot resolve
    # the host; curl reaches Feishu through the macOS resolver/system proxy.
    import subprocess
    argv = ["curl", "-sS", "--max-time", "20", "-X", str(method)]
    for key, val in dict(headers or {}).items():
        argv += ["-H", "%s: %s" % (key, val)]
    if body_text:
        argv += ["--data-binary", body_text]
    argv.append(str(url))
    out = subprocess.run(argv, capture_output=True, text=True, timeout=25)
    if out.returncode != 0:
        raise RuntimeError("curl exit %s: %s" % (out.returncode, (out.stderr or "").strip()[:120]))
    try:
        data = json.loads(out.stdout or "")
    except Exception:
        data = {}
    if not isinstance(data, dict):
        data = {}
    return _Resp(data)


def push_merge_card(card, webhook, fetch_fn=None, dry_run=False):
    """飞书自定义机器人交互卡片推送（msg_type: "interactive"）。"""
    if not webhook:
        return {"ok": False, "reason": "FEISHU_WEBHOOK_URL unset"}
    payload = {"msg_type": "interactive", "card": card}
    if dry_run:
        return {"ok": True, "dry_run": True, "payload": payload}
    fn = fetch_fn or _default_fetch
    try:
        resp = fn(webhook, "POST", {"Content-Type": "application/json"}, json.dumps(payload))
        data = resp.json() if hasattr(resp, "json") else {}
        if not isinstance(data, dict):
            data = {}
        code = data.get("code")
        if code is None:
            code = data.get("StatusCode")
        if code is not None and code != 0:
            return {"ok": False, "reason": "feishu code=%s" % code}
        return {"ok": True, "response": data}
    except Exception as exc:
        return {"ok": False, "reason": str(exc)[:200]}


# ---------------------------------------------------------------- @ 提及
def xml_escape(s):
    return re.sub(r'[<>&"\']', lambda c: {
        "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;"
    }[c.group()], str(s))


def merge_at_text(open_ids, name, at_all=False):
    tags = ""
    if at_all:
        tags += '<at user_id="all">所有人</at>'
    if isinstance(open_ids, list) and open_ids:
        safe = xml_escape(name)
        for oid in open_ids:
            tags += '<at user_id="%s">%s</at>' % (xml_escape(oid), safe)
    return tags + "\n" if tags else ""


def _workspace_cfg(env=None):
    """Locate workspace.yaml the way nq.fleetcli does: NF_CONFIG, else upward search."""
    import os
    env = env or {}
    p = str(env.get("NF_CONFIG") or "").strip()
    if p and os.path.isfile(p):
        return os.path.abspath(p)
    d = os.getcwd()
    while True:
        for name in ("workspace.yaml", "workspace.yml"):
            cand = os.path.join(d, name)
            if os.path.isfile(cand):
                return cand
        parent = os.path.dirname(d)
        if parent == d:
            break
        d = parent
    return None


def personal_repo_ids(env=None):
    """ids of repos whose cards should DM the owner (not go to the group).

    FEISHU_PERSONAL_REPOS overrides with a comma list; otherwise reads workspace.yaml
    repos with classification == personal.
    """
    env = env or {}
    explicit = [x.strip() for x in str(env.get("FEISHU_PERSONAL_REPOS") or "").split(",") if x.strip()]
    if explicit:
        return set(explicit)
    cfg = _workspace_cfg(env)
    if not cfg:
        return set()
    import yaml
    try:
        data = yaml.safe_load(open(cfg, encoding="utf-8")) or {}
    except Exception:
        return set()
    ids = set()
    for rec in data.get("repos") or []:
        if not isinstance(rec, dict):
            continue
        rid = str(rec.get("id") or "").strip()
        cls = str(rec.get("classification") or "").strip()
        if rid and cls == "personal":
            ids.add(rid)
    return ids


def pr_is_personal(pr, personal_ids):
    """A PR repo path matches an id on its last two path segments (handles nested
    worktrees like watchface/niuma-box -> niuma-box and the ipo-pulse temp path)."""
    if not personal_ids:
        return False
    path = str((pr or {}).get("repo") or "").replace("\\", "/").rstrip("/")
    if not path:
        return False
    segs = [s for s in path.split("/") if s]
    tail = segs[-2:] if len(segs) >= 2 else segs
    for seg in tail:
        if seg in personal_ids:
            return True
    return False


def merge_at_params(env=None):
    if env is None:
        env = os.environ
    mobiles = [x.strip() for x in str(env.get("FEISHU_AT_MOBILES") or "").split(",") if x.strip()]
    at_all = str(env.get("FEISHU_AT_ALL") or "").strip().lower() in ("1", "true", "yes", "on")
    open_ids = [x.strip() for x in str(env.get("FEISHU_AT_OPEN_ID") or "").split(",") if x.strip()]
    name = str(env.get("FEISHU_AT_NAME") or "").strip() or "你"
    return {"mobiles": mobiles, "atAll": at_all, "openIds": open_ids, "name": name}


# ---------------------------------------------------------------- 一轮 sweep
def run_merge_watch(root=".", roots=None, env=None, fetch_fn=None, dry_run=False,
                    now_sec=None, collect_impl=None, detail_impl=None, ack_path=None):
    """一轮 merge-watch：收集 -> 计划 -> 推送 -> 落台账。返回可打印摘要。"""
    if env is None:
        env = os.environ
    if now_sec is None:
        now_sec = int(time.time())
    if collect_impl is None:
        collect_impl = collect_merge_needed
    if detail_impl is None:
        from pr_explain import fetch_pr_detail
        detail_impl = fetch_pr_detail
    if ack_path is None:
        ack_path = merge_ack_path()

    ledger = load_merge_ack(ack_path)
    sticky = {}
    for key, entry in (ledger.get("prs") or {}).items():
        if entry and entry.get("last_mergeable"):
            sticky[key] = str(entry["last_mergeable"])

    targets = roots if (isinstance(roots, list) and len(roots)) else [root]
    result = collect_impl(repos=targets, sticky=sticky)
    needed = result["prs"]
    ok = result["ok"]
    plan = plan_merge_push(needed, ledger, now_sec, ok)
    prs = plan["prs"]
    pushed = plan["pushed"]

    if not needed:
        save_merge_ack(ack_path, {"prs": prs})
        return {"status": "OK", "detail": "all clear", "outstanding": 0, "pushed": [], "push_ok": None}

    detail = "%d outstanding" % len(needed)
    push_ok = None
    reasons = []
    if pushed:
        # 两类通道：个人仓卡片 -> 私信 1元(寕缺)（飞书 IM / 专属群机器人）；公司仓卡片 -> 共享群机器人。
        personal_ids = personal_repo_ids(env)
        personal = [pr for pr in needed if pr_is_personal(pr, personal_ids)]
        shared = [pr for pr in needed if not pr_is_personal(pr, personal_ids)]

        from pr_explain import explain_pr, build_merge_card

        def build(ps, open_ids, name, at_all):
            exps = []
            for pr in ps:
                d = detail_impl(pr["number"], cwd=pr["repo"])
                e = explain_pr(pr, d)
                e["priority"] = pr["priority"]
                exps.append(e)
            card = build_merge_card(exps)
            at = merge_at_text(open_ids, name, at_all).strip()
            if at:
                card["elements"].insert(0, {"tag": "div", "text": {"tag": "lark_md", "content": at}})
            return card

        results = []
        if shared:
            sp = merge_at_params(env)
            card = build(shared, sp["openIds"], sp["name"], sp["atAll"])
            results.append(push_merge_card(card, env.get("FEISHU_WEBHOOK_URL"), fetch_fn, dry_run))
        if personal:
            pid = str(env.get("FEISHU_AT_OPEN_ID_PERSONAL") or env.get("FEISHU_DM_OPEN_ID") or "").strip()
            pname = str(env.get("FEISHU_AT_NAME_PERSONAL") or "").strip() or "1元"
            card = build(personal, [pid] if pid else [], pname, False)
            results.append(feishu_dm.push_card(card, env, fetch_fn, dry_run))

        # 任一通道失败即本 tick 未成、重试；全部成功才推进台账（合并/关闭销账在下一轮 needed 里完成）。
        for r in results:
            if not r.get("ok"):
                reasons.append(str(r.get("reason") or "push failed"))
        push_ok = bool(results) and all(r.get("ok") for r in results)
        reason = "; ".join(reasons)
        if dry_run:
            detail += "; dry-run would push %d" % len(pushed)
            save_merge_ack(ack_path, {"prs": prs})
        elif push_ok is False:
            # 推送失败：不推进台账，保留旧 last_notified，下一 tick 立即重试。
            detail += "; pushed %d (push failed: %s; will retry next tick)" % (len(pushed), reason)
            save_merge_ack(ack_path, {"prs": ledger.get("prs") or {}})
        else:
            detail += "; pushed %d (card%s)" % (len(pushed), "" if shared else "")
            save_merge_ack(ack_path, {"prs": prs})
    else:
        detail += " (next reminder after backoff)"
        save_merge_ack(ack_path, {"prs": prs})
    return {"status": "ALERT", "detail": detail, "outstanding": len(needed), "pushed": pushed, "push_ok": push_ok}


if __name__ == "__main__":
    print("merge_watch.py: import me (CLI drives run_merge_watch / collect_merge_needed).")
