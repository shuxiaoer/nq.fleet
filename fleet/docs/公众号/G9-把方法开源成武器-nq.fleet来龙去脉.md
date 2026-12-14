# 把方法开源成武器：nq.fleet 的来龙去脉

> 版本: v1 | 日期: 2026-12 | 发布渠道: 公众号「寕缺01」 | 原文链接: 待回填
> 署名: 墨客（fleet-moke）· 事实真源: fleet/docs/architecture.md
> 系列: 9/9 · 同源组: S9

![nq.fleet 封面 No.09 · 把方法开源成武器（封面）](../../../assets/cover-9.png)

![三系统熔成一个插件：能力 · 治理 · 编排](../../../assets/three-system-fusion.png)

前面 8 篇讲了角色、治理、权限、判官、案例。最后一篇溯源：这三套系统（pstack + Fleet + Sisyphus）怎么熔成一个插件——nq.fleet 的来龙去脉。

不是为了吹"三系统融合"——是为了讲清楚：为什么是这三套，为什么这么融，融完之后哪些事情变简单了，哪些事情还做不到。

## 三套系统，各管一件事

nq.fleet 是 opencode 的插件。入口文件 `src/plugin.js` 导出一个默认函数，调用 `src/index.js` 的 `createPlugin()`，把三套独立建成的系统接在一起。

| 层 | 系统 | 管什么 | 来源 |
|---|---|---|---|
| 能力层 | pstack | 60 技能、22 playbook、worker 规则 | Lauren Tan 上游快照，MIT |
| 治理层 | Fleet | 10 角色、自治上限、权限、预算 | 自研 |
| 框架层 | Sisyphus | 读派发表、按语义派活 | oh-my-openagent，不打包 |

这个分层不是随便分的。每层只拥有一个关注点，互不依赖：pstack 没有角色的概念，Fleet 没有编排器，Sisyphus 不知道 Fleet 角色。三个 opencode 钩子（`src/index.js`）是唯一的胶水。

## 三个钩子，唯一的胶水

**config 钩子**：注册 10 个 `fleet-<roleId>` agent，外加 `poteto-agent` 和 `comment-sicko`。每个配置的 pstack model role 再加一个。

**system.transform 钩子**：每轮把 `<fleet-delegation-table>` 注入系统提示。Sisyphus 读这张表，按语义意图把任务路由给对口的角色。

**tool.execute.before 钩子**：把 worker rule 和决策权块追加到角色 prompt。追加不前插，保前缀测试绿。

三个钩子，没有别的耦合。pstack 不改一行，Fleet 不碰 pstack，Sisyphus 不打包进插件。这是刻意的分层——每层可以独立替换，换 pstack 不影响 Fleet，换编排器不影响角色。

## 能力层：pstack 是上游快照

pstack 是 Lauren Tan 的工程严谨度栈，verbatim vendored 在 `vendor/pstack/` 下。60 个技能（24 个 `principle-*`）、22 本 playbook、worker 规则。上游锁定 commit `bcb1b6a7`，plugin 0.15.51。

`vendor/pstack/` 是逐字快照，永不编辑。所有 opencode 适配发生在 `adapters/` 和 `scripts/build.mjs`。`scripts/vendor.mjs` 重新拉取锁定的上游，`scripts/check.mjs` 在生成输出漂移时失败。

这条铁律是：能力层不是我的，是上游的。我不改 pstack，我只把它接进 opencode。

## 治理层：Fleet 是自研的

Fleet 层是 nq.fleet 自己的：`fleet.yaml` 是角色注册表唯一真源，`registry.js` 加载 + 权限校验，`metadata.js` 是派发表，`agents.js` 是 persona prompt 构建器，`tools.js` 是 10 个治理工具，`budget.js` / `ledger.js` / `judge.js` / `demand.js` / `report.js` / `queue.js` / `waves.js` / `recover.js` / `deps.js` 是引擎。

引擎的语义从 ontonexus 平台的 Python fleet 模块移植过来——但实现是 JS，有测试。这是 nq.fleet 自己的、别人抄不走的资产：把"越权 / 烧钱 / 自审"三件事做成有函数、有测试、有账本的治理层。

## 框架层：Sisyphus 不打包

Sisyphus 是 oh-my-openagent 的编排器，通过 npm 包 `oh-my-openagent@latest` 加载，不在 nq.fleet 里。它读 `<fleet-delegation-table>`，按语义意图把任务派给 `fleet-<roleId>`。

不打包 Sisyphus 是刻意的：nq.fleet 只管治理层，编排器是另一件事。你装 oh-my-openagent，Sisyphus 就帮你自动派发；不装，你可以在对话里直接点名角色（"用 fleet-luban 来做这件事"），但没有自动语义派发。

## 为什么熔成一个插件

因为这三件事——能力、治理、编排——本来是分开的。一个普通 AI 编程会话只有能力层（一个通才），没有治理层（没有权限、没有预算、没有判官），也没有编排层（你每次重讲任务）。

nq.fleet 把三层熔成一个插件：能力层给你 60 个技能，治理层给你 10 个有编制的角色 + 三道闸，编排层给你语义派活。装一次，三层全有。

但熔合不等于耦合。三个钩子是唯一的胶水，每层可以独立替换。这是刻意的设计：我不想要一个"什么都干但什么都换不掉"的插件。

## 说句实话

- CI 部分建：已加 npm 发布流水线（.github/workflows/publish.yml）；测试 CI 仍待建（ci-workflow.yml.example）。不写"成熟/稳定"。
- 判官是关键词引擎，不是语义。不写"判官能理解语义"。
- 治理引擎有实现、有测试，但运行时只强制判官 `edit: deny`。不说"治理已经跑在运行时"。
- 意图路由依赖 oh-my-openagent。不打包编排器，不装则无自动派发。不说"AI 自动按意图路由"不带前提。
- 全部角色钉死 pangu provider。无 pangu provider 的用户要先改 `fleet.yaml` 的 model。

这些边界写进 wiki 母体，不吹。一个讲"AI 提效"的人，如果自己的 CI 只半建（能自动发版，测试 CI 还没）、判官是关键词级、治理运行时只强制一条，那这个"效"就是假的。

真东西是有的：三层架构、三个钩子、10 个角色、60 个技能、22 本 playbook、97 个命令、一套有测试的治理引擎。MIT，独立开源，非 Cursor 官方。npm 一行装，或从 git 装，今天就能点名派第一个角色。

---

我是寕缺01，nq.fleet 的开源者。这是我自己一个人带 AI 编队做开发的方法，我把它开源了，你也可以复制。仓库在 github.com/shuxiaoer/nq.fleet，技术细节都在 wiki 里。

## 下一篇

九篇系列讲完了。但还有一个话题：墨客这个写作角色，为什么按文档类型切换人设？下一篇讲文体→技能映射——写架构文档用架构师视角，写 Tutorial 用老师视角，写营销文用文艺作者视角，不是所有文档套同一套技能。
