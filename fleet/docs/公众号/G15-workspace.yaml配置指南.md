# workspace.yaml 配置指南：每个字段管什么，怎么填

> 版本: v1 | 日期: 2026-12 | 发布渠道: 公众号「寕缺01」 | 原文链接: 待回填
> 署名: 墨客（fleet-moke）· 事实真源: tools/nq.fleetcli/workspace.example.yaml + tools/nq.fleetcli/nq.fleetcli.py + scripts/install-cli.mjs + wiki/Multi-Repo-Workspace.md
> 系列: 15 · 同源组: S15

![nq.fleet 封面 No.15 · workspace.yaml 配置指南（封面）](../../../assets/cover-15.png)

![workspace.yaml 结构：表头字段 + 五个分组 + 每条仓记录 + 三层护栏](../../../assets/workspace-yaml.png)

我桌上摊着十几个仓。内核、产品、行业项目、个人项目、第三方参考，全在一个父目录下面。一个 terminal 开在那儿，想动哪个就动哪个。

麻烦在 AI 这边。一个 AI 会话只认一个工作目录，隔壁的仓它看不见。我让它去另一个仓跑测试，它得先知道那个仓在哪。我报绝对路径，它照做。我不报，它只能猜。猜错了，文件就落到别的仓里去了。

我的做法是报仓库名，不报路径。我说「在 health-suite 跑测试」，工具去一张表里查 `health-suite` 对应的目录，到那儿执行。这张表就是 `workspace.yaml`。它回答三个问题。每个仓在哪。哪个仓能写。哪个仓推代码的时候要提醒我。

这篇把这张表拆开讲。表头五个字段，五个分组，每条仓记录七个字段。然后是原理、怎么填、怎么改、怎么用。文末有一份可以直接抄的最小配置。

## 原理：一张表，三层护栏

`workspace.yaml` 不是配置文件，是路由表。它把 `repos`、`product_repos`、`reference_repos`、`local_access_points` 四个分组摊平，每条仓记录变成一行 `id → 路径 / mode / classification / role`。

工具读到这张表，做三件事。

1. **解析。** 你报 `health-suite`，它去表里查到 `local: health-suite`，拼成 `<root>/health-suite`，cd 进去。
2. **注入。** 把 `interpreter` 所在的 `venv/bin` 放到 `PATH` 最前面，把 `pythonpath` 每一项加进 `PYTHONPATH`。跨仓 import 不用你手工 export。
3. **护栏。** 按 `mode` 拦写，按 `classification` 拦不可逆，按 `classification` 告警推送泄露。

关键设计是**权限按动作判，不按仓库判**。读、跑测试、查状态，在哪个仓都不弹确认——这些不改变任何东西。只有写只读仓、做不可逆动作时才拦。确认次数从「每仓每次」降到「每次真正危险」。

为什么是表不是代码？因为加一个仓、改一个仓的只读/可写，改一行配置就够了，不用改代码、不用重新部署。表是给人看的清单，也是给机器读的路由。

## 表头：五个字段，管整个工作区

| 字段 | 管什么 | 例子 |
|---|---|---|
| `version` | 表结构版本，现在填 `"1"` | `"1"` |
| `root` | 所有 `local` 相对路径的父目录，填绝对路径。terminal 的工作目录也是它 | `/Volumes/codebase` |
| `workspace_file` | VS Code 的工作区文件，比如 `codebase.code-workspace`。它打开的目录就是 `root` | `codebase.code-workspace` |
| `interpreter` | 解释器的路径，相对 `root`。它所在的 `venv/bin` 会放到 `PATH` 最前面 | `ontonexus/.venv/bin/python` |
| `pythonpath` | 一个列表，每项相对 `root`。每一项加进 `PYTHONPATH`，跨仓 import 靠它 | `[ontonexus/src, ningque/src]` |

## 五个分组

| 分组 | 装什么 | 例子 |
|---|---|---|
| `repos` | 可编辑的源仓，主力 | ontonexus、ningque、health-suite |
| `product_repos` | 已经发布的独立产品仓 | nq.fleet |
| `reference_repos` | 第三方只读引用 | nexent |
| `local_access_points` | 不是 git 仓的本地接入点 | pangu |
| `planned` | 还没检出的计划仓。只做规划，不参与路由和护栏 | fiscal、city |

## 每条仓记录：七个字段

| 字段 | 管什么 | 例子 |
|---|---|---|
| `id` | 你报的名字，路由表靠它。必填 | `ningque` |
| `local` | 仓目录，相对 `root`。可以嵌套。省略时默认等于 `id` | `watchface/niuma-box` |
| `github` | 远端 | `shuxiaoer/ningque` |
| `role` | 这个仓是什么。取值有 kernel、product、personal、workshop、app、industry-project、bom、template、reference、personal-gateway | `app` |
| `classification` | 归属，决定推送告警。取值有 personal、company-internal、company-upstream、external | `personal` |
| `mode` | 可写还是只读，决定写判定 | `source` |
| `note` | 备注，写给人看的 | finance / education; never CodeHub |

## mode：这个仓能不能写

| 取值 | 意思 |
|---|---|
| `source` | 可编辑的源副本，能写 |
| `snapshot-readonly` | 只读投影。要改，回上游源仓改 |
| `reference-readonly` | 第三方只读引用 |

后两种是只读模式。只读仓里命中任何写动作，直接拦下，退出码 2。`ls`、`git log` 这类不写东西的命令照常放行。

## classification：推代码的时候提不提醒

| 取值 | 意思 | 推送告警（只警告，不阻断） |
|---|---|---|
| `personal` | 个人仓 | 推私有远端不告警 |
| `company-internal` | 公司内部仓 | 推个人公开远端会告警 |
| `company-upstream` | 公司上游仓 | 推个人公开远端会告警 |
| `external` | 第三方仓 | 推自己的远端也告警 |

## 配置文件放在哪

工具按这个顺序找配置，前面的优先。所以 terminal 开在根目录还是开在子目录，都一样能用。

| 顺序 | 从哪找 |
|---|---|
| 1 | `--config` 指定的文件 |
| 2 | 环境变量 `NF_CONFIG` 指定的文件 |
| 3 | 从当前目录往上逐级找。`workspace.yaml` 和 `workspace.yml` 都认 |
| 4 | HOME 目录 |

## 怎么填

推荐先让向导生成，再手工改。生成用这条命令。

```sh
node scripts/install-cli.mjs --init --root /你的代码目录的绝对路径
```

`--root` 和 `--force` 都可以不写。向导做四件事。

1. 扫描 `root` 下所有含 `.git` 的目录。嵌套的目录也算。跳过 `node_modules`、`.git`、`.venv` 这三个目录。
2. 选解释器。有 `ontonexus/.venv/bin/python` 就用它。没有就用任意一个 `.venv`。
3. 把带 `src/` 的仓收进 `pythonpath`，写成 `<local>/src`。
4. 写出文件。表头写 `version`、`root`、`interpreter`、`pythonpath`。每个仓写一条 `repos` 记录，带 `id`、`local`、`role`、`classification`、`mode`。

记录里的默认值要知道。仓叫 `ontonexus` 时 `role` 写 `kernel`，其余仓写 `repo`。`classification` 一律写 `company-internal`。`mode` 一律写 `source`。

文件写到哪里，看 `NF_CONFIG`。设了，写它指的文件。没设，写 `~/workspace.yaml`。已有的配置不覆盖，除非加 `--force`。

向导写完，几件事要人来。

- 第三方仓的 `mode` 改成 `reference-readonly`。
- 按实际归属改 `classification`。
- 补上 `planned`、`reference_repos`、`product_repos`、`local_access_points`。

改完跑 `nq.fleetcli list`。新的 id 出现，配置就生效了。

不想用向导，把 `tools/nq.fleetcli/workspace.example.yaml` 复制成 `~/workspace.yaml`，或者放到项目根目录叫 `workspace.yaml`，再按下面的例子改。

## 如何修改：改哪几行、怎么验证

表是给人改的。日常就四种改法。

**改只读/可写。** 把某条记录的 `mode` 从 `source` 改成 `reference-readonly`，这个仓就只读了。反过来改回 `source`，恢复可写。只读仓里命中任何写动作，直接拦下，退出码 2。

**改归属。** 改 `classification`。`personal` 推私有远端不告警；`company-*` 推个人公开远端会告警；`external` 推自己的远端也告警。

**加一个仓。** 在对应分组里加一条记录，写 `id`、`local`、`github`、`role`、`classification`、`mode`。`local` 相对 `root`，可以嵌套，比如 `watchface/niuma-box`。`id` 是你报的名字，别写中文、别带空格。

**挪仓/改路径。** 只改 `local`，`id` 不用动。命令里的 id 不变，路径变了照样找得到。

改完验证三步。

```sh
nq.fleetcli list              # 新 id 出现，说明配置生效
nq.fleetcli which nexent      # 看它解析到哪个路径、是不是只读
nq.fleetcli --dry-run nexent -- pip install -e .   # 先看会不会被拦，不真跑
```

`list` 看 id 在不在，`which` 看路径和模式对不对，`--dry-run` 看护栏会不会拦。三步都过，再真跑。

## 一份可以直接抄的最小配置

```yaml
version: "1"
root: /Users/you/codebase
workspace_file: codebase.code-workspace
interpreter: ontonexus/.venv/bin/python
pythonpath: [ontonexus/src, ningque/src]

repos:
  - id: ontonexus
    local: ontonexus
    github: you/ontonexus
    role: kernel
    classification: company-upstream
    mode: source
  - id: ningque
    local: ningque
    github: you/ningque
    role: personal
    classification: personal
    mode: source
    note: finance / education; never CodeHub
  - id: niuma-box
    local: watchface/niuma-box
    github: you/niuma-box
    role: app
    classification: personal
    mode: source

reference_repos:
  - id: nexent
    local: nexent
    github: ModelEngine-Group/nexent
    role: reference
    classification: external
    mode: reference-readonly
```

四条仓。`niuma-box` 放在 `watchface/` 子目录里，`local` 写成 `watchface/niuma-box`。`nexent` 是第三方仓，放进 `reference_repos`，`mode` 写 `reference-readonly`。

## 日常怎么用

表写好了，先跑 `nq.fleetcli list` 确认新 id 都在。之后每天就是「报 id，不报路径」。四个动作覆盖大部分场景。

**在某个仓里跑命令。** 我在 health-suite 里改了个函数，它 import 了 ontonexus 的模块。我敲：

```sh
nq.fleetcli health-suite -- pytest -q
```

工具去表里把 `health-suite` 解析成 `/Volumes/codebase/health-suite`，cd 进去，把 `ontonexus/.venv/bin` 放到 `PATH` 最前面，把 `ontonexus/src` 和 `ningque/src` 加进 `PYTHONPATH`，然后跑 pytest。测试能 import 到 ontonexus 的模块，不用我 export 任何东西。

**在只读仓里动手，先看判定。** 我想在 nexent 里装个包试试。先加 `--dry-run`：

```sh
nq.fleetcli --dry-run nexent -- pip install -e .
```

工具判定：`nexent` 是 `reference-readonly`，`pip install` 是写操作。拦下，退出码 2。`--dry-run` 也不放行。要装，回上游源仓装，或者明确加 `--force --yes`。

**不可逆动作，停下来问人。** 我要把 ontonexus 的一次提交强推：

```sh
nq.fleetcli ontonexus -- git push --force
```

工具停下来要人确认。没有终端，或者在 CI 里，必须加 `--yes`，否则退出码 3。

**推代码前，看告警。** 我把 health-suite 推到个人公开远端。它的分类是 `company-internal`。工具给一个推送泄露的警告，命令照跑。这一条只警告，不拦。

进目录、跑 git 有两个简写。`nqc ningque` 切进 ningque 目录，还在同一个 terminal 里。`nqg ontonexus log --oneline -5` 等于 `nq.fleetcli ontonexus -- git log --oneline -5`。拿不准一个 id 指向哪、是不是只读，先 `nq.fleetcli which nexent`。拿不准结果先 `--dry-run`，怀疑环境加 `--no-env` 再跑一次。退出码有约定。0 成功。2 是用法或配置错误，或者只读拦截。3 是不可逆动作被拒。其余是命令自己的退出码。

## 说句实话

- **它看的是命令行上的几个词。** `bash -c 'python x.py'` 里脚本自己写文件，它看不见。它不检查文件系统。
- **它只管走 `nq.fleetcli` 的命令。** 绕过它直接敲 `git`、`rm`，没有任何保护。
- **`mode` 写了只读，目录不会真的变只读。** 要真隔离，靠文件系统权限。只读挂载，或者 `chmod -R a-w`。
- **`--force --yes` 是逃生舱。** 两个一起给，只读拦截放行。日常别用。

配置和使用就这些。向导生成第一版，人改分类和只读，`nq.fleetcli list` 验证。之后每天报 id 跑命令。仓库换了目录，只改那条记录的 `local`，命令里的 id 不用动。

## 下一篇

这张表的字段多，填的时候记不全很正常。下一篇把它压成一页速查。表头五个字段、仓记录七个字段、六条常用命令，打印出来贴在终端旁边，不用再翻教程。

---

我是寕缺01，nq.fleet 的开源者。仓库在 github.com/shuxiaoer/nq.fleet，技术细节都在 wiki 里。
