---
name: wechat-publish
description: "Publish, update, and delete 公众号 (WeChat Official Account) drafts for the nq.fleet CMO program: push an md article to the draft box, swap a draft's cover, list and delete drafts, and avoid the API pitfalls that bite AI automation."
license: MIT
---

# WeChat 公众号 publish / update / delete (nq.fleet CMO)

Operate the 公众号「寕缺01」draft box from the terminal. The script is `scripts/wechat-publish.mjs`; it talks to the WeChat subscription API with the account's AppID + AppSecret from `.env`.

## When to use

- A new article is written and needs to reach the draft box. The human then opens the backend and taps 发表 — that last step is irreversible and stays human-only (nq.fleet governance principle).
- A draft's cover must be replaced — e.g. reuse the published original's cover, or make covers distinct.
- The draft box needs cleanup: list drafts, delete old / superseded / duplicate ones.

## Commands

| Command | What it does |
|---|---|
| `node scripts/wechat-publish.mjs --article <file> --dry-run` | run the pre-publish gate + preview; no network, no credentials |
| `node scripts/wechat-publish.mjs --article <file> --draft` | push to the draft box (needs `.env` credentials) |
| `node scripts/wechat-publish.mjs --article <file> --html` | print WeChat-compatible HTML (manual paste path) |
| `node scripts/wechat-publish.mjs --list-drafts` | list the draft box: `media_id` / title / `thumb_media_id` / cover flag |
| `node scripts/wechat-publish.mjs --delete-draft <media_id>` | delete one draft |
| `node scripts/wechat-publish.mjs --update-cover <media_id> <path>` | swap a draft's cover image; title / body / digest stay unchanged |

## API sequence (verified against the subscription API docs)

1. `POST /cgi-bin/stable_token` — AppID + AppSecret → `access_token` (7200s).
2. `POST /cgi-bin/media/uploadimg` — each body image, multipart → `mmbiz.qpic.cn` URL. Body images must be WeChat-hosted; external URLs are filtered.
3. `POST /cgi-bin/material/add_material?type=image` — the cover, multipart → permanent `media_id`.
4. `POST /cgi-bin/draft/add` — `{ articles: [ ... ] }` → draft `media_id`.
5. `POST /cgi-bin/draft/update` — `{ media_id, index, articles: { ... } }` → full replace.
6. `POST /cgi-bin/draft/delete` — `{ media_id }`.
7. `POST /cgi-bin/draft/batchget` — `{ offset, count, no_content }` in the JSON body.

## Pitfalls (community + official docs; the script already handles these)

- **`draft/update` is a full replace, not a patch.** `articles` is a single object, not an array, and `content` must be re-sent in full. To change only the cover, re-send title / author / digest / content too.
- **`thumb_media_id` is effectively required.** Omitting or emptying it often returns `40007 invalid media_id`. Reusing another draft's `thumb_media_id` is fine — it points at the same material.
- **`draft/batchget` params go in the JSON body**, not the query string (`43002` otherwise).
- **`freepublish/submit` and `freepublish/batchget` are 认证-only** → a personal unverified 订阅号 gets a permanent `48001`. Auto-publish is not available; manual 发表 is the only path.
- **Never retry a side-effect endpoint on timeout** (`draft/add`, `draft/update`, `material/add_material`) — the server may already have committed; a retry creates a duplicate draft or a duplicate material.
- **Send UTF-8 raw, not `\uXXXX` escapes** — escaped Chinese renders as garbage in the article.
- **`40164` fires at token exchange** when the egress IP is not whitelisted; add the machine's public IP to the account's IP whitelist.

## Honest boundaries

- Publishing (群发) is frequency- and certification-limited for personal subscription accounts; the script only builds drafts. The human publishes.
- 搜一搜 ranking and per-account API availability are not guaranteed; verify with `--dry-run` and one real `--draft` first.

## Sources

- Official: 微信公众号开发文档 — draft/add, draft/update, draft/delete, draft/batchget, material/add_material, media/uploadimg, stable_token, IP whitelist.
- Community: WxJava / wechatpy / silenceper/wechat / WeiXinMPSDK automation libraries; Chinese 公众号 automation posts (40007 on `thumb_media_id`, full-replace update, 43002 body params, no-retry-on-timeout).
- CMO Program: `fleet/docs/ops/cmo-program.md`; runbook: `fleet/docs/publish/wechat-publish-runbook.md`.
