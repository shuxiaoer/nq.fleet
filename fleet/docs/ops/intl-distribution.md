# nq.fleet 国际渠道帖文：可直接粘贴

> 状态：草稿，一条都没发 · 维护：CMO · 寕缺01 出品
> 真源：`fleet/docs/ops/cmo-campaign-vibe-coding.md`（渠道、钩子、诚实边界）· `fleet/docs/ops/kol-outreach.md`（竞品数字）
> 用法：代码块里是原文，复制即发。英文渠道用英文写，不机翻中文原文。发表永远人工，一次一条。
> 诚实红线（英文等价同样禁止）：one-command install / production-ready / mature & stable / judge understands semantics / auto-routes by intent / governance fully enforced at runtime / works out of the box / disrupts Cursor。边界照实讲。

## 发之前的三条

1. 数字只用仓库里已有的：10 roles、60 skills、22 playbooks、9 human-only actions、SHA-bound receipts、keyword judge。竞品 star 数写 `kol-outreach.md` 的实测值，标日期。
2. 每条都带边界：judge is keyword-based, not semantic；runtime currently enforces only the judge's `edit: deny`；auto-routing needs oh-my-openagent installed separately；roles default to the pangu provider。
3. 不刷帖、不买 star、不自问自答。一次一条，被质疑就照实回。

---

## 一、Hacker News — Show HN（首波一次）

标题（≤80 字符，建议 60 内）：

```
Show HN: nq.fleet – governance layer for AI agent fleets (opencode plugin)
```

正文（首帖，贴 URL 后跟这段）：

```text
I kept hitting the same three failure modes when running a fleet of AI coding agents: it merged to main on its own, it burned the budget overnight, and it marked its own work "done" without evidence.

nq.fleet is an opencode plugin that turns those three into tested functions. Ten roles, each with a persona, a permission boundary, an autonomy ceiling and a daily budget. Nine actions stay human-only: merge to main, publish, deploy to prod, delete data, migrate data, rotate keys, raise the budget, edit the protection list, cut a release. An independent judge checks the artifact and binds a receipt to the commit SHA.

It is a governance layer, not another multi-agent framework. It sits on top of pstack (Lauren Tan's engineering stack, 60 skills, 22 playbooks) and reads a delegation table to route tasks.

Honest limits: the judge is keyword-based, not semantic. The runtime currently enforces only the judge's `edit: deny`; the other boundaries are still being tightened. Auto-routing needs oh-my-openagent installed separately; without it you call roles by name. Roles default to the pangu provider, so other providers need a config change.

MIT, independent port, not affiliated with Cursor. npm v0.2.0 is out; install with `opencode plugin nq.fleet` or from git.

github.com/shuxiaoer/nq.fleet
```

> 发完自己顶一条评论，只补边界，不解释动机。有人问「和 AutoGen/CrewAI 差在哪」，回治理层那一段，不贬低竞品。

---

## 二、Reddit — r/LocalLLaMA（自托管/本地模型人群）

标题：

```text
I put a governance layer (per-role budgets, permissions, judge receipts) in front of a fleet of AI coding agents — open source, MIT
```

正文：

```text
If you run local models against opencode and hand them more than one task at a time, you've probably seen the same failures: an agent merges to itself, the token bill runs away, or the agent declares victory with nothing to show for it.

I built nq.fleet, an opencode plugin that makes those three failure modes into tested gates. Ten roles, each with a daily budget and a permission ceiling; nine actions reserved for a human (merge, publish, deploy, delete/migrate data, rotate keys, raise budget, edit the protection list, cut a release); an independent judge that returns a receipt bound to the commit SHA.

Worth stating plainly: the judge is keyword-based, not semantic. The runtime today enforces only the judge's `edit: deny`; the rest is still being tightened. Auto-routing needs oh-my-openagent separately; without it you name roles explicitly. Roles default to the pangu provider, so if you run local models you'll want to change the model in fleet.yaml.

MIT, independent port of pstack, not affiliated with Cursor. Happy to hear where it breaks on your setup.

github.com/shuxiaoer/nq.fleet
```

> 这个版块反感营销。只讲机制和边界，别喊口号，别贴「颠覆」类词。

---

## 三、Reddit — r/programming（开发者主群）

标题：

```text
Show OP: nq.fleet – an org chart for AI coding agents (budgets, permissions, judge receipts), open source
```

正文：

```text
Most AI coding agents are one generalist with no fixed duties and no spending limit. I wanted an org chart instead: named roles, each with a human owner, a budget, and a line it cannot cross.

nq.fleet is an opencode plugin (MIT). Ten roles with personas and permission boundaries; per-role daily budgets inside a fleet-wide envelope with a preflight check and a per-day ledger; an independent judge that verifies the artifact and binds a receipt to the commit SHA; nine irreversible actions kept human-only.

It is a governance layer on top of pstack (60 skills, 22 playbooks), not a competing framework.

Boundaries, honestly: judge is keyword-based, not semantic; the runtime currently enforces only the judge's `edit: deny`; auto-routing needs oh-my-openagent; roles default to the pangu provider.

npm v0.2.0 out now: `opencode plugin nq.fleet`, or install from git.

github.com/shuxiaoer/nq.fleet
```

---

## 四、X / Twitter — 英文 thread（7 条，可拆开发）

> 发法：第一条置顶要点 + 仓库链接，后续按顺序回自己的 thread。一次一条，间隔自然。

```text
1/ I left an AI agent running overnight. Morning: $47 gone, a dozen files changed, the build didn't pass. That's the night I stopped trusting a single generalist with no limits.

2/ So I gave the AI an org chart. nq.fleet is an opencode plugin: 10 roles, each with a persona, a duty, a permission boundary, an autonomy ceiling, and a daily budget.

3/ Nine actions stay human-only: merge to main, publish, deploy to prod, delete data, migrate data, rotate keys, raise the budget, edit the protection list, cut a release. The agent can prepare them; only a human presses them.

4/ The agent checks its own work, which is why the judge is a separate role. It returns a receipt bound to the commit SHA — change the code and the receipt goes stale.

5/ Honest edges: the judge is keyword-based, not semantic. The runtime today enforces only the judge's `edit: deny`; the rest is still tightening. Auto-routing needs oh-my-openagent; without it you call roles by name.

6/ It's a governance layer on top of pstack — 60 skills, 22 playbooks — not another multi-agent framework. MIT, independent port, not affiliated with Cursor.

7/ One person + a fleet of AI agents + a governance layer = a company of one. npm v0.2.0 is out: `opencode plugin nq.fleet`, or from git.
github.com/shuxiaoer/nq.fleet
```

> X 上别连发。第 1 条单独发，隔几小时再回第 2 条。被回复「和 X 没区别」就回治理层差异那条，不吵。

---

## 五、发完的记录

| 渠道 | 日期 | 帖链接 | 备注 |
|---|---|---|---|
| HN Show HN | 待测 | 待测 | 首波一次 |
| Reddit r/LocalLLaMA | 待测 | 待测 | 只讲机制 |
| Reddit r/programming | 待测 | 待测 | — |
| X thread | 待测 | 待测 | 拆 7 条 |

> 发表后把链接回填到本表，并同步到 `cmo-program.md` §四。
