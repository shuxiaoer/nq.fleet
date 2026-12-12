---
name: search-optimize
description: "Optimize a 公众号 article and account for WeChat 搜一搜 (search) traffic: clear/concise/direct titles, distinct/detailed/usable bodies, highlighted layout, and account-level naming/description/menus/certification. Use before publishing any article."
license: MIT
---

# Search optimize (公众号 搜一搜)

Get more search traffic from WeChat 搜一搜. The rules are the platform's own guidance (公众号 搜一搜 optimization FAQ): article-level (title / body / layout) and account-level (naming / description / menus / certification / operation). Apply them before publishing; the account-level ones are partly human-only (backend actions).

## Article-level (every article)

1. **Title: clear, concise, direct.** A reader should know what the article answers from the title alone. Hard cap 32 chars (公众号 limit). No clickbait, no vague suspense. Put the concrete object (the thing the article is about) in the first 15 chars. A title that names a concrete version/product/term reads better in search than a generic one.
   - Good: 「我怎么让 AI 不能乱 merge：五个权限位」— names the concrete object (merge, 权限位).
   - Weak: 「一个关于治理的故事」— vague, no searchable object.

2. **Body: distinct, detailed, usable.** The body must carry a real answer, not filler. Concrete facts (numbers, commands, file names, error codes), a structure the reader can scan, and a takeaway they can use. Search ranks pages that answer the query; a thin body does not get picked.

3. **Layout: highlight key points and hierarchy.** Use headings to break the answer into sections, and bold/tables/code to make the key points scannable. A wall of text reads as low quality; a structured page reads as an answer. One idea per section; a table for parallel data; a code block for a command.

## Account-level (set up once; CMO owns this)

1. **Correct nickname (正确的命名昵称).** A good name has brand specificity: when a user searches it, they mean this account. For a personal 自媒体, use a word combo, or a personal name + a topic word (the tutorial's examples: 槽边往事, 生活家老杨, 猫叔聊地产). Avoid generic/industry words as the name (手机, 外卖, 正能量, 建筑业) — 搜一搜 down-ranks accounts that use a generic word as their name. Avoid impersonation, exaggeration, and gibberish/variant characters.
   - For nq.fleet: the account 「寕缺01」 is a personal name + number. Per the tutorial, add a topic word so a search for the topic finds it — e.g. 「寕缺聊 AI 编队」 or 「寕缺·AI 编队」 (personal name + concrete topic). Keep the brand word (寕缺) so existing searches still match.
2. **Refine the account description (细化账号描述).** The description covers three parts: the account's subject (who), its function (what it does), and its feature (what makes it distinct). Concrete words, no keyword stacking, no impersonation.
   - For nq.fleet: subject = 个人开发者 / nq.fleet 开源者; function = AI 编队治理插件 for opencode（10 角色 · 权限 · 预算 · 判官）; feature = 一人公司 Vibe Coding · 开源 · MIT. A search for "AI 编队" / "opencode 治理" / "一人公司" should match.
3. **Configure menus declaring the business scope (配置菜单).** Each menu item is a concrete, understandable function name (the tutorial: 挂号 beats 医院服务), not a vague word (办事大厅, 业务办理). Cover the account's main functions; use a one/two-level tree when there are many. Keep menus live (no dead links). Avoid stacking similar SEO words in menus.
   - For nq.fleet: e.g. 「产品介绍」「文章」「仓库」 — concrete, each a real function.
4. **Carry out certification (进行认证).** 主体认证 raises the account's 权威度 score in search ranking (the tutorial: 认证过的账号在权威度分项得分上会有提升, especially in authority-sensitive categories). The tutorial states **个人主体也可以进行认证** — a personal account can get the certification mark. (This corrects an earlier assumption that personal certification is blocked.) 商标认证 (if you hold a trademark) and 视频号认证 further raise authority. Note: 微信认证 is a paid, backend action (human-only); the CMO prepares the materials.
5. **Continuous operation + interaction + quality.** Publish on a steady cadence (the CMO Program's 1/day), reply to comments (auto-open + 精选), keep quality high. Search and recommendation both favor active, interacted-with accounts.

## How to apply (before publishing)

1. Check the title: ≤32 chars, clear, concise, direct, concrete object in the first 15 chars. Rewrite if vague.
2. Check the body: does it answer the question with concrete facts and a usable takeaway? If thin, add the missing numbers/commands.
3. Check the layout: headings for sections, bold/tables for key points. If it is a wall of text, break it.
4. Check the account-level items once (nickname, description, menus, certification note) and re-check when the scope changes.
5. The linter rule `article-search-opt` enforces the title + body basics (title ≤32 chars, concrete object, body has structure).

## Honest boundaries

- 搜一搜's exact ranking is not public; these are the platform's own optimization guidance (搜一搜优化教程 01 / 03), not a guarantee of position.
- 个人主体也可以进行认证 (the tutorial says so); 微信认证 itself is a paid, backend, human-only action — prepare the materials, the platform does the review.
- Search traffic also depends on the account's overall activity and interaction, which accumulate over time — not a single-article fix.

## Sources

- 微信搜一搜助手《如何让公众号文章获取更多搜索流量？丨搜一搜优化教程01》 — https://mp.weixin.qq.com/s/v00sCcW0BKchxgkRf3_bwg (title clear/concise/direct; body distinct/detailed/usable; layout highlight key points and hierarchy; original content; text intro for audio/video/image articles).
- 微信搜一搜助手《昵称、描述、菜单，提升账号流量需注意这3点丨搜一搜优化教程03》 — https://mp.weixin.qq.com/s/FElAvnGI7jx52gp7hSmb9g (naming specificity + avoid generic words; description = subject/feature/function; menus = concrete function names; certification raises 权威度; 个人主体也可以进行认证).
- 公众号 title limit (32 chars) — 公众号后台 title field.
- The CMO Program (cadence, interaction, auto-open comments) — `fleet/docs/ops/cmo-program.md`.
