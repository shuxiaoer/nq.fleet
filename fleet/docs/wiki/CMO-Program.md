# CMO Program

> 回答：CMO 推广怎么变成一个可追踪的 Program？
> 署名: 墨客（fleet-moke）· 事实真源: fleet/docs/ops/cmo-program.md
> 同源组: S10
> 事实基线：本页数字/机制可回溯 `fleet/docs/ops/cmo-program.md`（Program 唯一真源）、`fleet/docs/ops/series-architecture.md`（9 篇系列架构）。源码改了本页跟着改。

## 一句话

推广不是临时写文章，是一个 Program——有规划、有系列、按顺序每天发、数据可追踪、每日有改进建议。CMO（亭亭玉立）按这个 Program 执行，飞书每日提醒该做什么。

## Program 四支柱

| 支柱 | 含义 | 怎么落地 |
|---|---|---|
| **规划** | 9 篇系列，入门→精通，每篇有论点/母体源/钩子/目标长度 | series-architecture.md + series-plan linter |
| **系列** | 一篇文章发三端（wiki/公众号/知乎），事实零漂移 | 同源组 + same-source linter |
| **节奏** | 1 天 1 篇，按顺序发，不跳号 | series-plan linter（连续性检查） |
| **改进** | 每日飞书提醒 + 数据回顾 + 改进建议 | cmo-daily.mjs + cmo-program.md |

## 系列进度

| # | 阶段 | 篇名 | 公众号 | 知乎 | wiki 母体 | 同源组 |
|---|---|---|---|---|---|---|---|
| 1 | 入门 | 我给 AI 编程团队配了 10 个同事 | ✅ 草稿箱 | — | What-Is-NQFleet | S1 |
| 2 | 入门 | 一个 AI 烧光我预算的那晚 | ✅ 草稿箱 | ✅ 可发 | Why-Governance | S2 |
| 3 | 入门 | 从 git 装到第一次派发 | ✅ 草稿箱 | — | Install-And-First-Dispatch | S3 |
| 4 | 进阶 | AI 怎么读懂我的长任务 | 🟡 待推 | — | Dispatch-And-Delegation | S4 |
| 5 | 进阶 | 我怎么让 AI 不能乱 merge | 🟡 待推 | — | Permissions-And-Human-Only | S5 |
| 6 | 进阶 | 怎么证明 AI 没骗你 | ⬜ 未写 | ✅ 可发(Z2) | Judge-And-Receipts | S6 |
| 7 | 精通 | 判官为什么是关键词，不是语义 | ⬜ 未写 | — | Judge-And-Receipts(边界) | S7 |
| 8 | 精通 | 同一套治理，怎么从 OntoLoom OS 长任务跑出来 | ⬜ 未写 | — | wiki-fleet-persona-dispatch | S8 |
| 9 | 精通 | 把方法开源成武器：nq.fleet 的来龙去脉 | ⬜ 未写 | — | architecture | S9 |

## 发布节奏

1 天 1 篇，按系列号顺序发。先发 1-3（入门），看推荐漏斗数据再调。系列文章之间用公众号文章链接互链。

## 数据追踪

数据来源：公众号后台「推荐漏斗」（曝光→阅读→读后关注）+ 知乎浏览数据。每天发表后 24h 回填。

**基线**（猫头鹰洞察）：
- 完读率：2,000 字左右 ≥40% 合格，30% 以下拆系列。
- 分享率：技术长文 5% 左右合格。
- 推荐漏斗：阅读率影响最大。

## 每日改进建议（规则驱动）

| 触发条件 | 建议 |
|---|---|
| 今日系列#未写 | 写第 N 篇，给论点/母体源/钩子/目标长度 |
| 今日系列#已写未推 | 推草稿箱：`node scripts/wechat-publish.mjs --article <file> --draft` |
| 今日草稿箱已建 | 登录 mp.weixin.qq.com → 草稿箱 → 点发表 |
| 读完率 <30% | 下一篇缩短到 2,000 字内，开头 100 字给痛点+结论 |
| 分享率 <3% | 下一篇加可复制的命令/表格 |
| 读后关注 <1% | 下一篇结尾加仓库地址 |

## 诚实边界

- Program 是运行中的系统，不是已完成的成果。系列 6-9 待写，cmo-daily.mjs 待建。
- 数据回填是手动的（公众号后台无 API），发表后 24h 人工回填。
- 飞书提醒依赖 `FEISHU_WEBHOOK_URL`，需在 `.env` 配置。
