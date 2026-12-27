#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Feishu DM push for personal-repo cards — direct to the owner's account, not the
group bot.

Channel order (all env-driven; no secret is stored here or in code):
  1. Feishu custom app IM — FEISHU_APP_ID + FEISHU_APP_SECRET + FEISHU_DM_OPEN_ID
     (POST im/v1/messages?receive_id_type=open_id) -> a real DM to that account;
  2. private-group custom bot — FEISHU_WEBHOOK_URL_PERSONAL (a group only the owner
     is in; useful while the app creds are not configured).
No channel -> push reports a retryable reason; the sentinel retries next tick.
"""

import json

_TOKEN_URL = "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal"
_IM_URL = "https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id"


class _Resp:
    def __init__(self, data):
        self._data = data if isinstance(data, dict) else {}

    def json(self):
        return self._data


def _code(data):
    c = data.get("code")
    if c is None:
        c = data.get("StatusCode")
    return c


def _default_fetch():
    # merge_watch owns the real fetch (urllib then curl fallback); imported lazily
    # to avoid a module-load cycle (merge_watch imports this module).
    from merge_watch import _default_fetch as impl
    return impl


def _post(fetch, url, headers, body):
    resp = fetch(url, "POST", headers, body)
    data = resp.json() if hasattr(resp, "json") else {}
    if not isinstance(data, dict):
        data = {}
    return data


def push_card(card, env, fetch_fn=None, dry_run=False):
    app_id = str((env or {}).get("FEISHU_APP_ID") or "").strip()
    app_secret = str((env or {}).get("FEISHU_APP_SECRET") or "").strip()
    open_id = str((env or {}).get("FEISHU_DM_OPEN_ID") or "").strip()
    webhook = str((env or {}).get("FEISHU_WEBHOOK_URL_PERSONAL") or "").strip()
    headers = {"Content-Type": "application/json"}

    if app_id and app_secret and open_id:
        if dry_run:
            return {"ok": True, "dry_run": True, "channel": "dm", "receive_id": open_id}
        fetch = fetch_fn or _default_fetch()
        td = _post(fetch, _TOKEN_URL, headers,
                   json.dumps({"app_id": app_id, "app_secret": app_secret}, ensure_ascii=False))
        token = str(td.get("tenant_access_token") or "")
        if _code(td) not in (None, 0) or not token:
            return {"ok": False, "reason": "feishu dm token code=%s" % (_code(td))}
        payload = json.dumps({"receive_id": open_id, "msg_type": "interactive",
                              "content": json.dumps(card, ensure_ascii=False)}, ensure_ascii=False)
        data = _post(fetch, _IM_URL, dict(headers, Authorization="Bearer " + token), payload)
        c = _code(data)
        if c not in (None, 0):
            return {"ok": False, "reason": "feishu dm code=%s" % c}
        return {"ok": True, "channel": "dm"}

    if webhook:
        if dry_run:
            return {"ok": True, "dry_run": True, "channel": "webhook"}
        fetch = fetch_fn or _default_fetch()
        payload = json.dumps({"msg_type": "interactive", "card": card}, ensure_ascii=False)
        data = _post(fetch, webhook, headers, payload)
        c = _code(data)
        if c not in (None, 0):
            return {"ok": False, "reason": "feishu code=%s" % c}
        return {"ok": True, "channel": "webhook"}

    return {"ok": False,
            "reason": "FEISHU_DM target unset (set FEISHU_APP_ID/SECRET/OPEN_ID or FEISHU_WEBHOOK_URL_PERSONAL)"}
