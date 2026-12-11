# 案例：用 nq.fleet 派发 AI 编队跑一个 CMO 长任务

> 这页记录一次真实的运行。我们让 nq.fleet 的编排器接下一个内容策略任务，由它把任务拆开，派给 4 个 Fleet 角色和 2 种内置 agent。任务产出了策略文档，也暴露了 nq.fleet 现在的几处限制。这页把两方面都记下来。
>
> 文中引用的代码行号以提交 `09513e6` 为准。策略文档尚未提交，本页按章节号引用它。

## 任务要做什么

这个任务由 CMO 发起。CMO 是首席市场官的英文缩写。任务要求派发一个 AI 编队，深度分析 nq.fleet 应该怎么在微信公众号「寜缺01」、知乎和 GitHub 仓库的 wiki 上同步发布文章。内容要由浅入深，分成教程、架构、原理、案例等系列。终极目标是把 nq.fleet 在国内的 star 数做到 200K 以上。

这个任务没法一句话做完。它要先读懂 nq.fleet 这个产品，再查清公众号、知乎和 GitHub 各自的分发规则，然后决定先写哪些内容，还要有人核对技术说法是否属实，最后才写成文档。这几步用到的知识互不相同。nq.fleet 的角色派发针对的就是这类任务。

## 编队是怎么派出去的

派发分三步。

1. nq.fleet 插件在每一轮对话里，把一张派发表放进系统提示。表里列了 10 个 Fleet 角色，以及每个角色负责处理哪类请求。生成这张表的代码在 `src/index.js:41-61`，注入位置在 `src/index.js:168-173`，各角色的描述来自 `fleet/metadata.js:7-123`。
2. 编排器读这张表。编排器叫 Sisyphus，来自另一个插件 oh-my-openagent。它是一个 LLM，按描述的意思理解每个角色负责什么，把长任务拆成几部分，再给每一部分挑一个角色。nq.fleet 自己没有写路由代码，它只负责把表放进系统提示。
3. 编排器用 `task(subagent_type="fleet-<roleId>", prompt="...")` 把任务派出去。角色做完后把结果交回编排器，由编排器决定下一步派谁。角色之间不能互相派发，因为 opencode 默认不给子 agent 开放 `task` 工具，见 `fleet/docs/architecture.md:308-316`。

派发 Fleet 角色时必须写 `subagent_type`。如果改用 `category` 参数，任务会落到 oh-my-openagent 的通用执行器 Sisyphus-Junior，派不到 Fleet 角色。nq.fleet 插件会发现这种调用，并在任务文本前面加一段纠正说明，要求改用 `subagent_type` 重新派发，见 `src/index.js:196-209`。

派发表用中文写成。用其他语言提需求时，能否匹配到合适的角色，取决于模型能否读懂中文描述，见 `fleet/docs/architecture.md:291-293`。

这次运行派出的 agent 分两类。Fleet 角色有四个，分工如下。

| Fleet 角色 | 平时负责什么 | 这次负责什么 |
|---|---|---|
| `fleet-suanpan`，中文名算盘 | 判断一个需求该不该做，先做哪一个 | 给内容系列排优先级，定下每篇文章发布前要满足的条件，判断 200K 这个目标是否现实 |
| `fleet-ningque`，中文名寕缺 | 架构和技术选型 | 核对 nq.fleet 的技术事实，分清它能做什么、做不到什么，拟出架构系列和原理系列的文章大纲 |
| `fleet-maotouying`，中文名猫头鹰 | 审查代码和架构，找出风险 | 审查产品和前面产出的说法，登记风险，列出推广文案里不能出现的说法 |
| `fleet-moke`，中文名墨客 | 写规格文档和技术文档 | 综合前面的产出，写策略文档和本页 |

另一类是 oh-my-openagent 的内置 agent。`explore` 盘点了 nq.fleet 的产品和文件。`librarian` 查了三份外部资料，分别是公众号的分发规则、知乎的分发规则和 GitHub 上 star 增长的案例。Fleet 的 10 个角色里没有做外部调研的角色，所以这部分交给了内置 agent。

## 产出了什么

这次运行留下三个文件。

- `fleet/docs/cmo-research-synthesis.md` 是编排者整理的输入材料，汇总了 4 份研究和 3 个 Fleet 角色的产出。
- `fleet/docs/content-strategy-master.md` 是内容策略文档。
- 本页记录运行过程。

策略文档里保留了各角色的主要结论。

算盘的结论在策略文档的第五节和第六节。只靠内容做不到 200K star。要做到，还需要四件事同时成立：

- nq.fleet 真正发布并且能用。这包括 npm 包上线、CI 通过、一条命令完成安装，以及一个能运行的 demo。
- 更多的渠道采用它，比如 oh-my-openagent 这类项目的合作、opencode 插件目录的收录，以及更多技术作者的转发。
- 有其他项目把它当作依赖。
- 3 到 5 年的时间积累。

所以文档把 200K 改定为 36 到 60 个月的目标，把 12 个月 5,000 star 定为第一个里程碑，见策略文档第 5.1 节和第 5.3 节。

寕缺核对了 nq.fleet 的技术事实，把有代码和测试支持的归为一类，把属于设计取舍或外部依赖的限制归为另一类。核对结果收在策略文档第 1.2 节，猫头鹰也参与了这一节的核对。寕缺还拟了 4 篇架构文章和 4 篇原理文章的大纲，见策略文档第 3.2 节和第 3.3 节。

猫头鹰的产出在策略文档的第七节。它登记了 14 条风险，续跑后又补充 15 条，并列出 9 条推广文案里不能出现的说法，每一条都给了替换写法。审查由猫头鹰完成，它不写被审查的内容。不过 10 个角色的模型都配置在 pangu 这一个提供方下，见 `fleet/fleet.yaml:33-187`。这次审查换了 agent，没有换模型提供方。

4 份研究的要点收在研究综合文档里，本页不重复。

策略文档和本页的第一版都不是 Fleet 角色写的。墨客的两次派发都停滞了，编排者根据研究综合文档直接写完了这两份文件。

## 这次运行中确认的限制

这次运行也暴露了 nq.fleet 自身的限制。推广内容必须如实说明它们。

### 判官只做关键词匹配

`fleet_judge` 工具背后的引擎按字符串匹配证据，不理解证据的意思。它默认使用确定性引擎，见 `fleet/judge.js:157` 和 `fleet/engine.js:147-150`。

我们按 `fleet_judge` 工具构造请求的方式，复现了两个判错的例子。`ci_green` 是内置的一条验收条件，意思是 CI 通过。

- 验收条件写 `ci_green`，证据写 `build is broken`，判官给出 PASS。原因是引擎用正则 `/green|passed|passing|pass|ok|success/i` 匹配证据文本，而 `broken` 里含有 `ok`，见 `fleet/engine.js:64-72`。
- 验收条件写中文，比如「测试全部通过」，证据写 `185 passed`，判官给出 FAIL。原因是分词函数只保留英文字母和数字，中文条件分不出任何词，引擎直接判定条件无法验证，见 `fleet/engine.js:24-29` 和 `fleet/engine.js:80-81`。

下面的脚本在仓库根目录运行，输出两行判定结果。

```js
import { createHash } from "node:crypto";
import { JudgeRequest, judge } from "./fleet/judge.js";

const evidence = (text) => ({
  name: "evidence-1",
  kind: "evidence",
  summary: text,
  hash: createHash("sha256").update(text).digest("hex"),
});

for (const [criterion, text] of [["ci_green", "build is broken"], ["测试全部通过", "185 passed"]]) {
  const result = judge(new JudgeRequest({
    authorId: "author",
    judgeId: "fleet-panguan",
    acceptance: [criterion],
    evidence: [evidence(text)],
  }));
  console.log(criterion, "的判定是", result.verdict);
}
```

```text
ci_green 的判定是 PASS
测试全部通过 的判定是 FAIL
```

所以推广内容不能把判官写成能理解语义的智能角色，也不能说它做了语义验证。Fleet 自己不调用模型做判断。需要语义判断时，由编排器另外派发 `fleet-panguan` 角色，这一步没有代码衔接。`fleet/engine.js:141-145` 里的 LLM 引擎是一个占位，调用它只返回 FAIL。这次运行没有派发 `fleet-panguan`，产出没有判官回执。

### 自动派发依赖 oh-my-openagent

nq.fleet 不打包 oh-my-openagent，这一点写在 `README.md:59`。这次任务能自动派发，是因为运行环境里装了它，读表和选角色都由它的 Sisyphus 完成。nq.fleet 自己没有自动路由。不装 oh-my-openagent 时，可以在对话里直接点名角色，比如写「用 fleet-luban 来做这件事」，写法见 `README.md:109-113`。所以推广内容不能不加前提地说，AI 会自动按意图派发角色。

### npm 包还没有发布

`npm view nq.fleet version` 在 npm 官方仓库返回 404，2026 年 12 月 10 日核对。nq.fleet 目前只能从 git 仓库安装，步骤见 `README.md:84-91`。`opencode plugin nq.fleet` 这条命令要等包发布到 npm 之后才能用，见 `README.md:95-99`。推广内容现在不能说一条命令就能装好。

### 预算和权限检查没有接入运行时

nq.fleet 有权限检查和预算检查的函数，也配有测试。但 `src/` 目录里没有代码在运行时调用它们。运行时由 opencode 强制执行的只有一条，就是判官角色不能编辑文件。其余边界都以文字形式写进角色的提示，比如某个角色不能合并代码、每天的花费有上限。这些记录在 `fleet/docs/architecture.md:572-576`。

所以这次运行里，算盘、寕缺和猫头鹰的预算和权限没有被程序检查过。推广内容可以写治理引擎有实现、有测试，不能写治理已经在运行时生效。

### 一半的子任务停滞过，需要重派或续跑

8 个子任务里有 4 个的会话停滞过，分别是公众号研究、算盘、猫头鹰和墨客负责的部分。其中 3 个在重派或续跑后完成，墨客负责的部分没有完成。15 次派发里，有 7 次是重派或续跑。记录里没有写停滞的原因，本页不做猜测。

这次运行里，编排者先把各角色的产出汇总成研究综合文档。墨客停滞之后，前面的成果因为这个文件保留了下来，编排者才得以直接写出策略文档。

### 首轮派发时，角色提示没有送到子 agent

这个问题在运行之后才修复。oh-my-openagent 创建子 agent 会话时，请求里不带 `agent` 字段，nq.fleet 为角色注册的提示因此不会自动生效，见 `src/index.js:213-216` 的注释。nq.fleet 插件当时也没有把角色提示补进任务文本。首轮的 10 次 Fleet 角色派发都发生在修复之前。当时角色除了任务说明，只收到两行文字，分别指向 worker 规则文件和 poteto-mode 的 skill 文件。角色的身份、决策权限、推荐 skill 和写作规则都没有送到。

修复在提交 `09513e6`。插件现在会把角色的完整提示放在任务文本的最前面，见 `src/index.js:212-220`，对应的测试在 `test/plugin.test.mjs:174`。本页的现稿就是修复之后重新派发墨客重写的。

## 这个案例能说明什么

这个案例能说明的事情有限。它说明一个没有明确步骤的长任务可以被拆开，派给不同角色和内置 agent，并拿到了产出。它也说明 nq.fleet 还处在早期。会话会停滞，角色提示的注入问题到这次运行之后才修复，这次的产出也没有判官回执。它只有一次运行，不能用来推断成功率。

## 照着做之前要准备什么

按这次的方式派发，需要先满足三个条件。

- nq.fleet 要从 git 仓库安装，步骤见 `README.md:84-91`。它的 npm 包还没有发布。
- 想让编排器自动选角色，要另外安装 oh-my-openagent，见 `README.md:59`。不装的话，在对话里直接点名角色。
- `fleet/fleet.yaml` 里 10 个角色的 `model` 都设为 pangu 提供方下的模型，见 `fleet/fleet.yaml:33-187`。你的 opencode 没有这个提供方时，要先改成你能用的模型。

准备好之后，把长任务告诉编排器，或者自己调用 `task(subagent_type="fleet-suanpan", prompt="...")`。派发之后要为重派留出时间。

## 派发记录

这一节是原始记录，供查对。派发次数、会话 ID 和结果取自编排者的运行记录，记录截至 2026 年 12 月 10 日。续跑指在原来的会话上继续，重派指新开一次派发。

### 按类别汇总

首轮运行共派发 15 次，其中 10 次派给 Fleet 角色，5 次派给内置 agent。

| 类别 | agent | 派发次数 | 结果 |
|---|---|---|---|
| 内置 agent | `explore` | 1 | 完成 |
| 内置 agent | `librarian`，公众号 | 2 | 首次停滞，重派后完成 |
| 内置 agent | `librarian`，知乎 | 1 | 完成 |
| 内置 agent | `librarian`，GitHub star | 1 | 完成 |
| Fleet 角色 | `fleet-suanpan` | 4 | 完成，经过 1 次续跑、1 次重派和再 1 次续跑 |
| Fleet 角色 | `fleet-ningque` | 1 | 完成 |
| Fleet 角色 | `fleet-maotouying` | 3 | 完成，经过 1 次重派和 1 次续跑 |
| Fleet 角色 | `fleet-moke` | 2 | 两次都停滞，已取消 |
| 合计 | | 15 | 4 份研究，3 份 Fleet 角色产出 |

### 每次派发

| 序号 | agent | 任务 | 会话 ID | 结果 |
|---|---|---|---|---|
| 1 | `explore` | 盘点 nq.fleet 的产品和文件 | `bg_7e25503b` | 完成 |
| 2 | `librarian` | 公众号平台机制 | `bg_09e79c4f`，停滞后重派为 `bg_31c98749` | 重派后完成 |
| 3 | `librarian` | 知乎平台机制 | `bg_5f5a4ef2` | 完成 |
| 4 | `librarian` | GitHub star 增长案例 | `bg_9ff03e17` | 完成 |
| 5 | `fleet-suanpan` | 内容优先级、发布前要满足的条件、200K 目标是否现实 | `bg_8414cb0f`，续跑后重派为 `bg_492c65a0`，再续跑 | 完成 |
| 6 | `fleet-ningque` | 核对技术事实，拟文章大纲 | `bg_5cba2b74` | 完成 |
| 7 | `fleet-maotouying` | 审查产出，登记风险 | `bg_0d236e6d`，重派为 `bg_972c389f`，然后续跑 | 完成 |
| 8 | `fleet-moke` | 写策略文档和本页 | `bg_f817e8ec`，重派为 `bg_1b997387` | 两次都停滞，已取消 |

### 运行之后

- 墨客停滞后，策略文档和本页的第一版由编排者根据研究综合文档直接写成。
- 公众号研究首次停滞，重派后 3 分钟完成。这个时间取自编排者的记录。
- 修复角色提示的注入之后，编排者重新派发了 `fleet-moke` 来重写本页。这次派发不在上表的 15 次之内。

## 相关文档

- [内容策略文档](https://github.com/shuxiaoer/nq.fleet/blob/main/fleet/docs/content-strategy-master.md) 是这次任务的最终产出。
- [研究综合](https://github.com/shuxiaoer/nq.fleet/blob/main/fleet/docs/cmo-research-synthesis.md) 汇总了 4 份研究和 3 个角色产出，也是策略文档的输入。
- [Fleet 人设与派发](./Fleet-Persona-Dispatch) 讲 10 个角色的设计方式，以及另一次长任务的派发过程。
- [Fleet 架构](./Architecture) 讲三个系统如何合并成一个插件，第 7 节是已知的限制。
