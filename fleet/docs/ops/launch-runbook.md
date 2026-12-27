# nq.fleet 推广执行手册（Launch-Day Runbook）

> 状态：执行中 · 维护：CMO · 寕缺01 出品
> 真源：`fleet/docs/ops/cmo-campaign-vibe-coding.md`（策略）· `fleet/docs/ops/cmo-program.md`（Program 真源）
> 用法：这是**一页纸的执行顺序**。主理人按 0→7 的顺序做一遍，每步都有现成的文本或链接，不用再翻别的文档。做完打勾，把结果回填 `cmo-program.md`。
> 为什么是这个顺序：门面没铺好，分享出去的链接点进来是空的，star 会漏；0 star 的仓大 UP 主不碰，所以先从自己圈子攒 star，再谈外联。

---

## 先说三条（每次动手前过一遍）

1. **不刷帖、不刷回复、不买 star。** 一次一条真实互动，宁缺毋滥。
2. **不可逆动作留人**：发表、群发、merge、push 永远主理人按；脚本只到草稿箱。
3. **诚实边界照实讲**：判官是关键词不是语义；运行时目前只强制判官 `edit: deny`；自动路由需另装 oh-my-openagent；角色默认 pangu provider。夸大一次，信任归零。

---

## 0. 仓库门面（先做，约 10 分钟）

> 目的：让任何点进链接的人第一眼看到完整门面。详见 `repo-surface.md`。

- [ ] GitHub About → Description 贴 `repo-surface.md` §一（≤160 字符）
- [ ] Homepage URL 填 npm：`https://www.npmjs.com/package/nq.fleet`
- [ ] Topics 贴 §三（含 `agent-governance` / `vibe-coding` / `harness`）
- [ ] Social preview 上传 `assets/nq.fleet-social-preview.png`（1280×640）
- [ ] 仓库 Pin 到个人主页
- [ ] README 首屏与 About 核一遍一致

> 验收：分享仓库链接到任意地方，卡片显示那张 1280×640 图 + 一句命题。

---

## 1. 第一批 star：自己的圈子（关键路径，当天）

> 目的：0 → 100–300 star。这一步不过，后面 Tier B KOL 基本推不动。详见 `community-posts.md` §四。

- [ ] 微信私信：用 `community-posts.md` §4.1，一条一条发给用过 AI 编程的朋友，不群发
- [ ] 朋友圈：用 §4.2 + 配图 `card-vibe-coding-governance.png`
- [ ] 对方问「在哪点」→ 回 §4.3 一句话
- [ ] 对方问「和 Cursor / 编排器差在哪」→ 回 §4.4
- [ ] 每发一个人，把「谁、点没点、反馈」记进 `cmo-program.md` §四 备注

> 验收：仓库 star 数从 0 往上涨；至少带回 3 条「哪里难用」的真实反馈。

---

## 2. 社区帖（当天或次日）

> 目的：让尝鲜人群看见。详见 `community-posts.md` §一/§二/§三。

- [ ] V2EX「创造」节点：发 §一（不提 star，结尾请人提意见）
- [ ] 即刻：发 §二（47 美元钩子）
- [ ] 知乎：在「多 Agent 怎么防越权/烧钱」问题下，用 §三指路（Z3/Z4 发表后把【】换成链接）

> 验收：三个平台各一条真实帖；有真实回复（不是自己回的）。

---

## 3. 掘金 / 知乎内容铺量（本周内，按 J/Z 顺序）

> 目的：SEO 长尾 + 高意图问答。内容已写好，只差发。

- [ ] 掘金：按 J1→J8 顺序发，一周 2 篇（J1 治理层、J2 引擎剖析、J3 overnight 战报 优先）
- [ ] 知乎：Z3、Z4 优先（可发），其余 Z5–Z10 按回答/文章节奏穿插
- [ ] 每篇发表后，把原文链接回填到文件头 `> 原文链接: <url>` 和 `cmo-program.md`

> 验收：掘金 ≥2 篇上线、知乎 ≥2 条上线，链接全部回填。

---

## 4. KOL 外联（star 到 100–300 后再做 Tier B）

> 目的：借有影响力程序员的力。**先给价值，再提合作**。详见 `kol-messages.md`。

- [ ] Tier A（现在就能发，评论先行）：宝玉、卡兹克、李继刚、王登科、歸藏 —— 用 `kol-messages.md` 对应话术
- [ ] Tier B（star 到 100–300 后）：糖果果、GenJi、鱼皮、秋芝2046、Junn杰俊
- [ ] 每人先读近期内容，找到真实交集再发；读不到原文先别发
- [ ] 一次一条，对方不回不追发

> 验收：Tier A 至少 1 位有真实回应（评论或回复），不要求转化。

---

## 5. 国际渠道（首波一次，之后看数据）

> 目的：破圈到英文技术圈。详见 `intl-distribution.md`。

- [ ] Hacker News：Show HN（§一）
- [ ] Reddit：r/LocalLLaMA（§二）、r/programming（§三）
- [ ] X：英文 thread 7 条（§四），第 1 条单独发，隔几小时续

> 验收：HN 上到首页或有真实 upvote/comment；至少一条国际讨论。

---

## 6. 数据回填（每发后 24h）

- [ ] 公众号推荐漏斗 → `cmo-program.md` §四 表
- [ ] 知乎/掘金阅读数据 → §四
- [ ] GitHub star 增速 → §四（周净增 ≥50 为合格首波）

> 验收：§四 表不再是一排「待测」。

---

## 7. 每日自动循环（不用管，但要保活）

- [ ] launchd `com.nq.fleet.cmo-daily` 已加载（09–21 整点）
- [ ] `node scripts/cmo-daily.mjs` 每天读 `cmo-program.md` 出今日任务 + 改进建议
- [ ] 数据回填后，次日建议会自动变准

> 验收：`launchctl list | grep cmo` 有值；手动跑一次能出今日任务。

---

## 止损（出现就停，回到真实互动）

- 同角度连续 3 篇数据低于同类中位数 50% → 换角度。
- 被技术大 V 指出夸大（「就这？」「和 XX 没区别」）→ 回查诚实边界，收紧措辞。
- 出现刷帖/买星苗头 → 立即停。

---

## 今天的建议顺序（2026-12-16）

1. **先做 §0 仓库门面**（10 分钟，后面所有分享都受益）。
2. **再做 §1 第一批 star**（关键路径，今天就能带来增长）。
3. 然后 §2 社区帖（V2EX + 即刻各一条）。
4. 有余力做 §3 的 J1 掘金 + Z3 知乎。
5. §4 Tier A 评论先行；§5 国际等门面和 star 就绪再发。

> 打勾结果回填 `cmo-program.md` §十二。
