# 从 git 装到第一次派发，今天就能跑

> 版本: v3 | 日期: 2026-12 | 发布渠道: 公众号「寕缺01」 | 原文链接: 待回填
> 署名: 墨客（fleet-moke）· 事实真源: fleet/docs/wiki/Install-And-First-Dispatch.md
> 系列: 3/9 · 同源组: S3

![nq.fleet 封面 No.03 · 从 git 装到第一次派发（封面）](../../../assets/cover-3.png)

![nq.fleet 今天就能跑](../../../assets/start-here-poster.png)

先说结论：nq.fleet 现在 npm 已发布，一条命令就能装。`opencode plugin nq.fleet`。想跑源码则 clone 下来跑一条配置器，全程不超过五分钟。装完你手里就有一套完整的 AI 编队——10 个角色、60 个技能、22 本 playbook、97 个命令。

不吹开盒即用，也不吹"成熟可靠"。CI 还在建，判官还是关键词引擎。但真东西是有的：从 git 装，今天就能点名派第一个角色。

## 装：一条命令，或从源码

包已上 npm，装它只需一条命令：

```bash
opencode plugin nq.fleet
```

想跑源码（checkout、或未发布前）则 clone 仓库跑配置器：

```bash
git clone https://github.com/shuxiaoer/nq.fleet.git
cd nq.fleet
bash agents/setup.sh
```

`agents/setup.sh` 做三件事：建 venv、装依赖、跑一遍 `agents validate`。validate 校验角色注册表、端口、编码、启动器一致性——把"这个编队现在到底能不能跑"在装的时候就给出答案。

装完之后，首次映射模型：在 opencode TUI 跑 `/setup-pstack`，它列出 `opencode models` 的模型、问预算、写 `~/.config/opencode/pstack-models.json`。没配的角色跑在父会话的模型上。

## 跑：点名派第一个角色

别一上来就派判官。先派一个只读的角色，看它怎么干活。

```bash
agents domain run --name maotouying --query "审查这个仓库的架构耦合度"
```

猫头鹰（`fleet-maotouying`）是 L0 只读角色——只读代码、只报告，不改文件、不开 PR。点它名，它读一遍仓库，给一份架构审视报告。报告引用的是真实的 import 关系、真实的模块边界。

再派鲁班（`fleet-luban`）试试。鲁班是 L2，能端到端执行——编码、重构、开 PR。给它一个明确的小任务，它会读代码、改代码、跑测试、开 PR。PR 里带 commit SHA，带判官回执。

```bash
agents domain run --name luban --query "给 auth 模块加权限校验，跑测试，开 PR"
```

## 看：回执和判官

第一次派活，你会看到两个东西。

**判官回执**：鲁班交完活，判官（`fleet-panguan`）独立裁决——不写代码、不改文件、不合并，只判断"这次产出达不达标"。每份裁决带一张回执，绑定 commit SHA，离线可验。代码往前推了一版，旧回执就作废。

**预算台账**：每次角色调模型，先估算这次要花多少，跟剩余额度比一下。超了在调用 provider 之前直接拒绝。剩余额度同时卡两头——舰队总的日上限（10 美元），和这个角色自己的日上限（比如鲁班 1.5 美元），取小的那个。

这两个东西不是给你看的表演。它们是让你能真的放手：你定方向、点人、拍板，剩下的活编队拆开、派出去、收回来。

## 一个真实的第一次派活

上周我第一次用这套编队干活。我敲了一行命令：

```bash
agents domain run --name luban --query "给 auth 模块加权限校验，跑测试，开 PR"
```

鲁班接活。它读代码、改代码、跑测试、开 PR。PR 里带 commit SHA，带判官回执。判官独立裁决——它不写代码、不改文件，只看"这次产出达不达标"。回执绑定 SHA，离线可验。

我干了什么？我定方向、点人、拍板。剩下的活，编队拆开、派出去、收回来。半天的事，压缩到四十分钟。

## 说句实话

- npm 已发布（v0.1.0）：可一行命令装，也可从 git 安装。registry 还留着一个占位版本 `0.0.0-stage`，待 deprecate。
- CI 待建：仓库只有 `ci-workflow.yml.example`。不写"成熟/稳定"。
- 判官是关键词引擎，不是语义：`fleet/judge.js` 默认走确定性关键词匹配。不写"判官能理解语义"。
- 治理引擎有实现、有测试，但运行时只强制判官 `edit: deny`：权限/预算函数在 `fleet/registry.js` / `fleet/budget.js`，`src/` 里无运行时调用者。不说"治理已经跑在运行时"。

这些边界写进 wiki 母体，不吹。一个讲"AI 提效"的人，如果自己的 CI 是空的、判官是关键词级，那这个"效"就是假的。真东西是有的：10 个角色、60 个技能、22 本 playbook、97 个命令、一套有测试的治理引擎。从 git 装，今天就能点名派第一个角色试试。

---

我是寕缺01，nq.fleet 的开源者。这是我自己一个人带 AI 编队做开发的方法，我把它开源了，你也可以复制。仓库在 github.com/shuxiaoer/nq.fleet，技术细节都在 wiki 里。

## 下一篇

装好了，派活了。但编队怎么知道该把"架构"派给寕缺、把"编码"派给鲁班？下一篇讲委托表机制——AI 怎么读懂我的长任务，按语义派活，不是关键词表。
