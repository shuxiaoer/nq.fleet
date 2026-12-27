# nq.fleet 完整教程：从空机器到第一次派活

> 版本: v1 | 日期: 2026-12 | 发布渠道: 公众号「寕缺01」 | 原文链接: 待回填
> 署名: 墨客（fleet-moke）· 事实真源: tutorial/tutorial.md (+ Install-And-First-Dispatch.md)
> 系列: 14 · 同源组: S14

![nq.fleet 封面 No.14 · 完整教程（封面）](../../../assets/cover-14.png)

![nq.fleet 教程流程：装插件、装命令行工具、写路由表、日常使用、两边接起来](../../../assets/tutorial-workflow.png)

让 AI 碰多个仓库，我最怕两个瞬间。一个是它在一个只读的参考仓里动了手，我还不知道。一个是它把公司内部的代码推到了个人的公开远端。

这篇教程就围绕这两个瞬间。我拿三个仓库做例子，从一台空机器走到第一次派活。安装的每一步都在 macOS 上跑过：zsh，Node 26，Python 3 带 PyYAML。退出码是断言出来的，没有靠猜。

先说结论。整个过程五步。装治理插件。装多仓命令行工具。写一张路由表。学会几个日常命令。再把两边接起来。装完之后，AI 能在你的仓库里读代码、改代码、开 PR。它仍然不能合并，不能发布，不能删数据。这些永远留给人。

上面那张图是全程。下面一步一步走。

## 先弄清楚：要装的是两个东西

nq.fleet 一个仓库里装着两个能力。它们分开安装，回答不同的问题。

| 能力 | 工具 | 回答的问题 |
|---|---|---|
| AI 编队治理 | `nq.fleet`，npm 包，opencode 插件 | 谁能做什么，预算多少，谁来验证 |
| 多仓工作区命令行 | `nq.fleetcli`，Python 加 zsh | 我在动哪个仓库，这条命令在这里允许吗 |

插件是纯 Node，发在 npm 上。命令行工具是一个 Python 调度器加一个 zsh 入口文件，从 clone 安装。

为什么要分成两个？因为它们活的时段不一样。插件在 opencode 打开的时候工作，管的是 AI 角色。命令行工具在终端里工作，管的是仓库和命令。你不开 opencode，只想在几个仓库之间跑测试，命令行工具一个人就够。

开头那两个瞬间，都归命令行工具管。AI 角色的规矩，归插件管。

## 第一步：装治理插件

两条路，选一条。

**从 npm 装。** 终端里运行 `opencode plugin nq.fleet`。当前发布版本是 `nq.fleet@0.2.0`。装完重启 opencode。

**从源码装。** 想跑仓库自己的代码，走这条路。

- `git clone https://github.com/shuxiaoer/nq.fleet`
- `cd nq.fleet`
- `npm install`
- `node scripts/install-plugin.mjs`，只给这个项目配
- `node scripts/install-plugin.mjs --global`，给所有项目配

配置器做两件事。往 `opencode.json` 写一个绝对的 `file://` 入口。把原文件备份成 `.bak`。重复运行是安全的。想手写也可以，内容是一行：`{ "plugin": ["file:///绝对路径到/nq.fleet/src/plugin.js"] }`。

**验证。** 运行 `opencode run /pstack-doctor`，看插件加载了什么。健康的加载会注册 103 个命令、12 个基础 agent，还有一组 `pstack_*` 和 `fleet_*` 工具。12 个基础 agent 是 `poteto-agent`、`comment-sicko`，加 10 个 `fleet-<roleId>`。103 个命令里，97 个来自 pstack，6 个来自 Fleet 自带的技能。

为什么要重启 opencode？agent 和角色 prompt 都在插件加载的那一刻构建。装完不重启，opencode 还在用旧的那份。

**给角色配模型。** 这一步做一次就行。在 opencode 的 TUI 里运行 `/setup-pstack`。它列出 `opencode models` 打印的模型，逐个角色问你预算，然后写 `~/.config/opencode/pstack-models.json`。跳过的角色，用父会话的模型。

为什么要多这一步？opencode 的 `task` 工具在调用时不能指定模型。一个角色用哪个模型，只能在注册 agent 时定下来。`/setup-pstack` 做的就是这件事。每配一个角色，opencode 里就多一个 agent，名字像 `pstack-agent-bug-fix`、`pstack-agent-judgment`。

## 第二步：装多仓命令行工具

命令行工具本身是 Python 3 和 zsh。安装器需要 Node。

- `git clone https://github.com/shuxiaoer/nq.fleet`，上一步 clone 过就跳过
- `cd nq.fleet`
- `node scripts/install-cli.mjs`

安装器往 `~/.local/bin` 放三个文件。想换目录，设 `NF_BIN_DIR`。

| 文件 | 作用 |
|---|---|
| `nq.fleetcli` | 调度器，Python，权限 755 |
| `nf` | 短别名，指向同一个调度器 |
| `nq.fleetcli.zsh` | shell 入口：`nq.fleetcli`、`nqc` 进目录、`nqg` 跑 git、自动补全 |

然后往 `~/.zshrc` 加两行：`source ~/.local/bin/nq.fleetcli.zsh` 和 `export NF_CONFIG=$HOME/workspace.yaml`。

安装器不会替你改 `~/.zshrc`，它只把这两行打印出来。`NF_CONFIG` 可以不设。不设的话，工具从当前目录往上找 `workspace.yaml`。

验证：`nq.fleetcli --help` 打印用法。`nf --help` 解析到同一个调度器。

## 第三步：让向导写路由表

`workspace.yaml` 是命令行工具的唯一真源。不要手写。先让向导生成，再改。

运行 `node scripts/install-cli.mjs --init --root /你的代码目录的绝对路径`。

`--init` 做四件事。在根目录下找所有含 `.git` 的目录，嵌套的 clone 也算。有 `ontonexus/.venv/bin/python` 就用它做解释器。把所有带 `src/` 包的仓库收进 `pythonpath`。写出文件。已有的配置不会被覆盖，除非加 `--force`。

拿开头的三个仓库做例子。生成的工作区，顶上几个字段长这样。

| 字段 | 值 | 说明 |
|---|---|---|
| `root` | `/Users/you/codebase` | 所有相对路径的起点 |
| `interpreter` | `ontonexus/.venv/bin/python` | 跨仓跑 Python 用的解释器 |
| `pythonpath` | `ontonexus/src` 和 `ningque/src` | 跨仓 import 要用的路径。`ningque` 是例子工作区里的另一个仓库 |

每个仓库一条记录。三条记录的关键字段如下。

| 仓库 id | 角色 | 分类 classification | 模式 mode |
|---|---|---|---|
| `ontonexus` | kernel，内核 | company-upstream | source，可写 |
| `health-suite` | industry-project，行业项目 | company-internal | source，可写 |
| `nexent` | reference，参考 | external | reference-readonly，只读 |

仓库可以放在四个分组里。工具把它们摊平成一张表，id 对应路径、模式、分类。

| 分组 | 放什么 |
|---|---|
| `repos` | 可编辑的源码副本 |
| `product_repos` | 独立的产品仓 |
| `reference_repos` | 第三方只读参考 |
| `local_access_points` | 不是 git 仓的个人入口 |

三个字段最要紧。

| 字段 | 取值 | 管什么 |
|---|---|---|
| `mode` | `source` 可写。`reference-readonly` 和 `snapshot-readonly` 只读 | 只读仓里的写操作会被拦下 |
| `classification` | `personal`、`company-internal`、`company-upstream`、`external` | 推送泄露的警告。只警告，不硬拦 |
| `local` | 相对 `root` 的路径。可以嵌套，比如 `watchface/niuma-box` | 仓库在哪 |

开头怕的第一个瞬间，靠 `mode` 这个字段挡住。第二个瞬间，靠 `classification` 提醒你。

### 向导没扫到某个仓库怎么办

先对照三条扫描规则。目录里要有 `.git`，没有的不会出现在表里。嵌套的目录会扫到，所以 `watchface/niuma-box` 这种放在子目录里的仓库也算。只有带 `src/` 包的仓库才会进 `pythonpath`，一个纯文档仓不进，这是对的。

三条都对上了还是没有，就手工往 `workspace.yaml` 加一条记录。向导只负责生成第一版，之后的维护靠人。改完跑 `nq.fleetcli list`，新 id 出现就对了。

为什么要用 id，不直接写路径？因为一个 id 背后挂着三样东西：路径、模式、分类。你报 id，工具替你查另外两样。仓库搬了家，改表里的 `local` 一行就行，所有用这个 id 的命令不用动。角色的 prompt 里也规定，跨仓工作报 id，不报路径。这样人和 AI 说的是同一个名字。

## 第四步：日常命令和三条护栏

### 几个命令就够

| 命令 | 做什么 |
|---|---|
| `nq.fleetcli list` | 列出所有 id，带分组、角色、模式、分类 |
| `nq.fleetcli show` | 完整表，带远端和备注 |
| `nq.fleetcli which health-suite` | 解析出的路径，以及它是不是只读 |
| `nq.fleetcli health-suite -- pytest -q` | 在那个仓库里跑测试 |
| `nf ontonexus git status -sb` | 短别名。`--` 可以省 |

还有两个简写。`nqc ningque` 进入仓库目录。`nqg ontonexus log --oneline -5` 等于 `nq.fleetcli ontonexus -- git log --oneline -5`。

拿不准的时候，先加 `--dry-run`。`nq.fleetcli --dry-run health-suite -- pip install -e .` 先给出判定，不真跑。

两条规则要记住。全局选项放在 id 前面。id 后面的内容原样交给命令。所以 `nq.fleetcli ontonexus -- git push --force` 里的 `--force` 会保留，也仍然被识别为强推。

**环境注入。** `interpreter` 指定的虚拟环境，它的 `bin` 放到 `PATH` 最前面。`pythonpath` 里的每一项加进 `PYTHONPATH`。仓库 A 能 import 仓库 B 的 `src`，靠的就是这个，不用手动设环境变量。重复的路径只加一次。想关掉做对比，加 `--no-env`。

### 一条命令进来，工具按这个顺序处理

知道顺序，你就知道它什么时候会停下来。

| 顺序 | 工具做什么 | 过不去会怎样 |
|---|---|---|
| 1 | 解析 id 前面的全局选项。id 后面的内容整段留给命令 | id 不在表里，报 `未知仓库 id`，退出码 2 |
| 2 | 按 `local` 找到仓库目录 | 目录不存在，报 `仓库目录不存在`，退出码 2 |
| 3 | 看命令行文字，判断这条命令写不写文件 | 只判断，不停 |
| 4 | 护栏 A。仓库是只读模式，命令又写 | 拦下，退出码 2。除非同时给了 `--force` 和 `--yes` |
| 5 | 护栏 B。命令在不可逆清单上 | 要人确认。没有终端或在 CI 里，退出码 3 |
| 6 | 护栏 C。公司仓推到个人公开远端 | 只在错误输出里警告 |
| 7 | 注入 `PATH` 和 `PYTHONPATH` | 加了 `--no-env` 就跳过 |
| 8 | 加了 `--dry-run`，到这里打印判定，退出，退出码 0 | 不往下走 |
| 9 | 真跑。命令的退出码原样返回 | 命令自己的退出码 |

第 1 步有个讲究。`-n` 是 `--dry-run` 的简写，`-y` 是 `--yes` 的简写。它们必须放在 id 前面才算工具自己的选项。放在 id 后面，就原样传给命令。源码的注释里记着这个顺序早期出过的 bug。`git push --force` 里的 `--force` 被工具当成自己的选项吃掉。命令被悄悄改写。现在不会了。

第 3 步是整条护栏的地基。工具看的是你敲的那几个词。`rm`、`git add`、`npm install`、`>` 重定向、打开编辑器，这些它都认。它不看命令跑起来之后发生了什么。这条限制后面"诚实边界"里还会说。

### 看懂 --dry-run 打印的五行

加了 `--dry-run`，工具把判定打印出来。它什么都不跑，退出码 0。

| 打印的行 | 告诉你什么 |
|---|---|
| `[dry-run] id=... mode=...` | 命令会落在哪个仓库，这个仓库是什么模式 |
| `[dry-run] cwd=...` | 实际的工作目录 |
| `[dry-run] PYTHONPATH=...` | 会注入哪些路径。没注入就显示 `(未注入)` |
| `[dry-run] cmd=...` | 真正要执行的命令 |
| `[dry-run] 写判定=... 不可逆=...` | 这条命令算不算写操作，算不算不可逆动作 |

有一个例外要知道。`--dry-run` 排在三道护栏后面。只读仓里的写操作，加了 `--dry-run` 照样被拦下，退出码 2。你看到的是拒绝信息，没有这五行。不可逆动作，加了 `--dry-run` 照样会停下来问你。

第 5 行最有用。在一个可写仓里试，看写判定和不可逆两栏。写判定是 true 的命令，拿到只读仓里就会被拦。不可逆一栏有内容的命令，真跑时工具会停下来问你。

### 拿三个仓库走一遍

现在用开头的例子，把日常走一遍。下面四个动作是演示。结果来自工具的护栏规则。

我在 `health-suite` 里改了一个函数，它 import 了 `ontonexus` 的 `src`。我在任意目录运行 `nq.fleetcli health-suite -- pytest -q`。工具在 `health-suite` 里跑命令，把 `ontonexus/.venv/bin` 放到 `PATH` 前面，把两个 `src` 加进 `PYTHONPATH`，然后跑测试。

我想在参考仓 `nexent` 里装个包试试。先 `nq.fleetcli --dry-run nexent -- pip install -e .`。工具直接拒绝，退出码 2。`nexent` 的模式是 `reference-readonly`，`pip install` 是写操作。`--dry-run` 不会让这一步放行。

我要把 `ontonexus` 的一次提交强推到远端。`nq.fleetcli ontonexus -- git push --force`。工具停下来要人确认。没有终端，或者在 CI 里，必须加 `--yes`，否则退出码 3。

我把 `health-suite` 推到了一个个人的公开远端。它的分类是 `company-internal`。工具给一个推送泄露的警告，命令照跑。这一条只警告。

四个动作，四种结果。这就是路由表加三条护栏在干活。

还有一个小习惯。进一个不熟的仓库之前，先 `nq.fleetcli which nexent`。它告诉你解析出来的路径，还有这个仓是不是只读。一眼看完，再决定要不要在里面动手。

怀疑结果受环境影响的时候，加 `--no-env` 再跑一次。两次结果不一样，问题就出在注入的 `PATH` 或 `PYTHONPATH` 上。

### 三条护栏

命令行工具守三条线。

| 护栏 | 什么时候触发 | 结果 |
|---|---|---|
| 只读仓写入 | `mode` 是只读，命令里有写操作。`rm`、`git add`、`npm install`、重定向、编辑器 | 拦下，退出码 2 |
| 不可逆动作 | 强推、`rm -rf`、`git reset --hard`、`DROP`、`TRUNCATE`、不带 `WHERE` 的 `DELETE FROM`、schema 迁移、`npm publish`、`docker push`、部署、密钥轮换、`curl -X POST` | 需要人确认。CI 或没有终端时要加 `--yes`，否则退出码 3 |
| 推送泄露 | `company-*` 推到个人公开远端。`classification: external`。备注写着 never CodeHub | 只警告，不拦 |

退出码有约定。0 成功。2 是用法或配置错误，或者只读拦截。3 是不可逆动作被拒。其他数字是命令自己的退出码。

## 第五步：第一次派活，再把两边接起来

### 先派只读的

两个东西装好了。派第一个角色。

我的建议：别一上来就派判官。先派一个只读的角色，看它怎么干活。

在 opencode 对话里点名：用 fleet-maotouying 审查这个仓库的架构耦合度。猫头鹰是 L0，只读代码，只出报告。它不改文件，不开 PR。它会读一遍仓库，给你一份架构审视报告。报告引用真实的 import 关系和模块边界。

再派鲁班试试。鲁班是 L2，能从头做到尾：读代码，改代码，跑测试，开 PR。给它一个明确的小任务。PR 里带着 commit SHA 和判官回执。

交完活，你会看到两样东西。

**判官回执。** 判官（fleet-panguan）独立裁决。它不写代码，不改文件，不合并，只判断这次产出达不达标。每份裁决带一张回执，绑定 commit SHA，离线可验。代码往前推了一版，旧回执就作废。

**预算台账。** `fleet/fleet.yaml` 里写着每个角色一天的预算上限。鲁班 1 美元，判官 0.8 美元，猫头鹰 0.3 美元。整个舰队一天 10 美元，常驻角色加起来不超过 6 美元。`/fleet-budget` 打印剩余额度和每个角色的花费。

### 把两边接起来

两个能力有一条共同的底线：不可逆的动作留给人。

Fleet 这边，底线写在 `fleet/registry.js` 的 HUMAN_ONLY 清单里。9 项：`merge_main`、`publish_external`、`deploy_prod`、`delete_data`、`migrate_data`、`rotate_secret`、`raise_budget`、`edit_guardlist`、`release`。命令行这边，底线是不可逆命令规则。两边各写各的，说的是同一件事。

每个角色的 prompt 里都带着一段跨仓工作的规定。四句话：报仓库 id，不报路径。只读投影仓不写。不可逆动作先问人。拿不准就先 `--dry-run`。

验证它加载了：`opencode run /fleet-status`。三个命令，各回答一个问题。

| 命令 | 回答什么 |
|---|---|
| `/fleet-status` | 现在有哪些角色，注册表有没有校验错误 |
| `/fleet-budget` | 额度还剩多少，每个角色花了多少 |
| `/fleet-report` | 今天有哪些事等人来决定 |

### 出错了看这里

| 现象 | 原因和办法 |
|---|---|
| `nq.fleetcli: 未找到 workspace.yaml` | 没找到配置。设 `NF_CONFIG`，加 `--config`，或者跑 `--init` |
| `未知仓库 id` | id 不在表里。`nq.fleetcli list` 看有哪些 |
| `仓库目录不存在` | `local` 指向的路径不存在。`nq.fleetcli which <id>` 查一下 |
| `只读仓 ... 拒绝写操作` | 只读投影仓的正常行为。改上游源仓，或者明确加 `--force --yes` |
| `非交互环境且未加 --yes` | CI 里的不可逆动作。人批准之后加 `--yes` |
| `nqc: command not found` | `~/.zshrc` 没重新加载。`exec zsh`，或者开一个新终端 |
| 插件命令找不到 | `opencode.json` 里没有 `file://` 入口，或者 opencode 没重启 |

## 装完之后，机器上多了什么

走完五步，对照一下这张表。少一样，回到对应的步骤。

| 东西 | 在哪 | 哪一步留下的 |
|---|---|---|
| 插件入口 | opencode 配置里的 `plugin` 条目。npm 装的是包名 `nq.fleet`，源码装的是 `file://` 入口 | 第一步 |
| 角色和模型的对应 | `~/.config/opencode/pstack-models.json` | 第一步，跑过 `/setup-pstack` 才有 |
| 三个命令行文件 | `~/.local/bin/` 下的 `nq.fleetcli`、`nf`、`nq.fleetcli.zsh` | 第二步 |
| 两行 shell 配置 | `~/.zshrc` | 第二步 |
| 路由表 | `workspace.yaml`，位置由 `NF_CONFIG` 指定，或者放在代码目录里 | 第三步 |

## 几个词

这篇教程反复用了几个词。意思都写在仓库里，这里对一遍。

| 词 | 意思 |
|---|---|
| id | 仓库在路由表里的名字。报 id，不报路径 |
| 投影仓 | 只读的副本。`mode` 是 `reference-readonly` 或 `snapshot-readonly`。改动要回上游源仓 |
| mode | 仓库的可写性。`source` 可写，两个 readonly 只读 |
| classification | 仓库的归属。个人、公司内部、公司上游、外部。只影响警告 |
| HUMAN_ONLY | 9 个永远留给人的动作。合并、发布、部署、删数据都在里面 |
| L0、L1、L2 | 角色的自治上限。L0 只能看，L1 可以提方案，L2 可以在边界内从头做到尾 |
| 回执 | 判官每次裁决发的记录。绑定 commit SHA，离线可验 |

## 诚实边界

- 命令行工具检查的是命令行文字，不看文件系统。`bash -c 'python x.py'` 里脚本写了文件，它看不见。只读仓要真正隔离，靠文件系统权限：只读挂载，或者 `chmod -R a-w`。
- 它只保护经过它的路径。你自己直接敲 `git`、`rm`，没有任何保护。角色 prompt 里规定跨仓工作必须走这个工具，原因就在这。
- 只读保护可以绕过。同时给 `--force` 和 `--yes`，工具放行，只在错误输出里留一句话。护栏拦得住手滑，拦不住下决心要绕的人。
- 预算和权限的引擎有实现，有测试。在这个仓库里，它们没有运行时的调用者。运行时 opencode 强制的只有判官的 `edit: deny`。
- 判官默认是关键词引擎。它拿验收标准的关键词去对证据。标准写得含糊，回执就不可靠。
- 意图派发依赖 oh-my-openagent。不装它，可以在对话里点名角色，没有自动派发。
- 全部角色绑定 pangu provider。没有这个 provider，要自己改 `fleet.yaml` 里的 `model`。这个文件在约束平面里，角色改不了，人可以改。
- 仓库只有一个 CI 工作流示例文件 `ci-workflow.yml.example`，要手工放进 `.github/workflows/`。

## 结尾

三个仓库，两个工具，一张路由表。装完这一趟，AI 能在你的仓库里干活，会在只读仓前面停下来，会把不可逆的动作交回给你。

它做不到的，这篇也写了。装之前看一遍诚实边界，比装完再发现要好。

上一篇讲这栋楼是怎么盖的。这一篇讲怎么住进去。

---

我是寕缺01，nq.fleet 的开源者。仓库在 github.com/shuxiaoer/nq.fleet。安装的每一步、路由表的每个字段，都在仓库的 `tutorial/tutorial.md` 里。
