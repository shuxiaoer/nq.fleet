# nq.fleet Wiki — 一人公司 Vibe Coding 叙事母体
<!-- lint: no-author-required -->

> **一句话**：这是 nq.fleet 对外叙事的技术事实基线（wiki 母体）。公众号「寕缺01」和知乎的所有内容都从这里裁剪，三端数字/机制必须与本页一致。
> 维护：nq.fleet 开源者（寕缺01）· 更新：2026-12 · 发布：GitHub Wiki（手动推送）
> 真源：本目录每页的数字/机制可回溯 `fleet/` 源码；源码改了这里跟着改。

## 这是什么叙事

**主题**：一个人整合了一队 AI Agent（nq.fleet）做 Vibe Coding，把一个人活成一个团队——加速开发效率，且有账本、有权限、有独立裁决。

不是卖某个功能，是讲一个**可验证的个人工程方法**：我怎么用 AI 编队把开发效率提上来，nq.fleet 是这套方法沉淀成的开源武器。

## 三端分工（同源发布）

| 渠道 | 从母体裁什么 | 体裁 | 账号 |
|---|---|---|---|
| **wiki 母体**（本目录） | 技术事实基线，全部数字/机制 | 事实、可核查 | GitHub Wiki |
| **公众号「寕缺01」** | 抽一条故事线 → 第一人称叙事 → 情绪钩子 | 长文、母体 hub | 寕缺01（nq.fleet 开源者） |
| **知乎** | 抽一个机制 → 理性分析 → 讲清原理 + 诚实局限 | 回答（> 文章） | 寕缺01 个人号 |

规则：三端数字/机制零漂移，以本母体为准。

## 母体页清单

| 页 | 回答的读者问题 | 状态 |
|---|---|---|
| [What-Is-NQFleet](./What-Is-NQFleet.md) | 这项目是什么？和普通 AI 编程差在哪？ | 现行 |
| [Why-Governance](./Why-Governance.md) | 为什么 AI 编队需要权限/预算/判官？ | 现行 |
| [The-10-Roles](./The-10-Roles.md) | 10 个角色分别是谁、干什么、怎么选？ | 现行 |
| [Governance-Engine](./Governance-Engine.md) | 治理引擎真实实现到什么程度？ | 现行 |
| [Judge-And-Receipts](./Judge-And-Receipts.md) | 判官怎么工作？SHA 回执是什么？ | 现行 |
| [Install-And-First-Dispatch](./Install-And-First-Dispatch.md) | 怎么装、怎么第一次点名派发？ | 现行 |
| [Moke-Persona-Design](./Moke-Persona-Design.md) | 墨客按文档类型切换什么写作人设？四种讲解技能什么时候用、什么时候不用？ | 现行 |
| [Multi-Repo-Workspace](./Multi-Repo-Workspace.md) | 一个 terminal 怎么管多个仓库？Fleet 和 CLI 怎么分工，谁盯着等待合并的 PR？ | 现行 |

## 诚实边界（母体必须遵守，三端不得突破）

以下每条都以源码为准。写内容时不得越过：

- **npm 已发布（v0.1.0）**：可一条命令安装（`opencode plugin nq.fleet`），也可从 git 安装（`git clone` + `npm install` + `node scripts/install-plugin.mjs`）。registry 还留占位版本 `0.0.0-stage`，待 deprecate。
- **CI 待建**：仓库只有 `ci-workflow.yml.example`，没有 `.github/workflows`。不得写「成熟/稳定」。
- **判官是关键词引擎，不是语义**：`fleet/judge.js` 默认走确定性关键词匹配；语义判官委托给 plugin 层 LLM（`fleet-panguan`），两者之间无代码衔接。不得写「判官能理解语义」。
- **治理引擎有实现、有测试，但运行时只强制判官 `edit: deny`**：权限/预算函数在 `fleet/registry.js` / `fleet/budget.js`，`src/` 里无运行时调用者。不得写「治理已在运行时生效」。
- **意图路由依赖 oh-my-openagent**：nq.fleet 不打包编排器；不装则无自动派发，角色可点名 spawn。不得写「AI 自动按意图派发」而不带前提。
- **merge-watch 只提醒，不合并**：它是 CLI（`tools/nq.fleetcli/merge_watch.py`）里的交付守护进程，不在 Fleet 插件里。`--loop` 退出后没人拉起，`gh` 不可用时会误报「没有待合并」。不得写「自动合并」，不得写「守护进程开箱即用」。

## 与其它项目的边界

nq.fleet 的叙事只讲 nq.fleet 本身。OntoLoom（待开源后）、showcase、具体客户案例是第二步素材，当前不纳入本母体。
