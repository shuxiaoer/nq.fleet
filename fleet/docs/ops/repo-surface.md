# nq.fleet GitHub 仓库「About」面：主理人一次性贴好

> 状态：待人工 · 维护：CMO · 寕缺01 出品
> 真源：`README.md` / `README.zh.md`（事实）· `fleet/docs/ops/kol-outreach.md`（竞品定位）
> 用法：GitHub 仓库页 → 右上 ⚙ Settings → General → About 区，或直接点仓库页齿轮。下面每块是可直接粘贴的文本。GitHub 从本机连不通（api.github.com 超时），这些只能主理人在网页上贴。
> 诚实红线（英文等价同样禁）：one-command install / production-ready / mature & stable / judge understands semantics / auto-routes by intent / governance fully enforced at runtime / works out of the box / disrupts Cursor。

---

## 一、Description（≤160 字符）

推荐（实测 154 字符）：

```text
Governance plugin for opencode AI agent fleets: 10 roles with budgets and permission limits, 9 human-only actions, a judge with SHA receipts. MIT.
```

备选（更短，132 字符）：

```text
Governance layer for opencode AI agent fleets: per-role budgets, permission limits, 9 human-only actions, judge receipts. MIT.
```

> 贴完看一眼 GitHub 的字符计数，超了就删一个词。别加形容词。

---

## 二、Homepage URL（Website 栏）

推荐（先给 npm，装完即用）：

```text
https://www.npmjs.com/package/nq.fleet
```

> 有独立 landing page 后再换成那个 URL。不要留空——留空在分享卡片里显得像死仓。

---

## 三、Topics（仓库主题，1–20 个）

按 GitHub 已有主题的写法，全小写、连字符。贴这些（15 个）：

```text
opencode
ai-agents
agent-governance
multi-agent
vibe-coding
llm
llm-agents
harness
coding-agent
developer-tools
governance
orchestration
open-source
mit
typescript
```

> 主题决定搜索曝光。`agent-governance` / `vibe-coding` / `harness` 是这波趋势词，务必贴。GitHub 没有的主题会自动建，先搜一下有没有同义热门主题再贴。

---

## 四、Social preview（社交分享图）

- 尺寸：1280 × 640（2:1），PNG，< 1MB。
- 文件：`assets/nq.fleet-social-preview.png`（本机已生成，见 `assets/gen-social-preview.py`）。
- 上传：Settings → General → Social preview → 上传。
- 上传后用 LinkedIn/X/Slack 的卡片调试器各验一次，确认不裁字。

> 这张图决定每次分享（知乎回答、掘金、X、HN）点开来的第一眼。没有它，分享卡片是空白或只截 README 顶部。

---

## 五、README 顶部一致性（贴完 About 顺手核一遍）

仓库 README 首屏这几行，和上面的 About 面要一致，否则点进来的人觉得「货不对板」：

| 位置 | 现状 | 要保证 |
|---|---|---|
| 首行一句话 | “The AI Fleet governance plugin for opencode. 10 alien roles, 60 skills, 22 playbooks, one orchestrator.” | 与 Description 不冲突 |
| 中文版首屏 | README.zh.md 同步 | 中英数字一致 |
| 安装 | `opencode plugin nq.fleet`（npm v0.2.0） | 不写「一键安装」 |
| 诚实边界 | 判官关键词、运行时只强制判官 `edit: deny`、自动路由需 oh-my-openagent | 与 About 描述不夸大 |

> 若 README 顶部还缺一句中文命题「一个人 + 一队 AI Agent + 一套治理 = 一人公司」，补在英文一句话下面，和所有卡片一致。

---

## 六、贴完的核验

- [ ] Description ≤160 字符，无红线词
- [ ] Homepage 已填
- [ ] Topics 已贴（含 agent-governance / vibe-coding / harness）
- [ ] Social preview 已上传并验过裁切
- [ ] README 首屏与 About 一致
- [ ] 仓库已 Pin（个人主页）

> 全部打勾后，把「仓库面已就绪」写进 `cmo-program.md` §十二。这一步是给前 100–300 个 star 铺路：点进来的人第一眼看到的是完整的门面。
