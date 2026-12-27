# 一个 terminal 管 11 个仓库：不靠记性，靠张表

> 版本: v1 | 日期: 2026-12 | 发布渠道: 公众号「寕缺01」 | 原文链接: 待回填
> 署名: 鲁班（fleet-luban）· 事实真源: fleet/docs/wiki/Multi-Repo-Workspace.md
> 系列: 11 · 同源组: S11

![nq.fleet 封面 No.11 · 一个 terminal 管 11 个仓库（封面）](../../../assets/cover-11.png)

![多仓工作区：路由表 + 三层护栏（写判定 / 不可逆判定 / 推送告警）](../../../assets/multi-repo-workspace.png)

我手上平铺着 11 个仓库：内核、产品、行业包、个人仓、第三方只读引用，全在同一个父目录下。一个 terminal 开在那儿，本来就该想摸哪个就摸哪个。

但真去用的时候，AI 每次都要我报一句「现在动 ontonexus 还是 ningque」。它不是在撒娇，是它出生的那一刻被绑在了一个仓库目录里——它看不见隔壁，只能我给路径。

我后来想通了一件事：**terminal 绑定的从来不是「仓库」，是「工作目录」。** 我一直以为的「workspace 根」，其实是个真实存在的父目录，不是那份 `.code-workspace` 清单文件。想通这点，问题就从「它怎么老要我指定」变成「我怎么把路径这件事从人脑里拿掉」。

## 不要让 AI 记路径，给它一张表

我手上本来就有一份 `workspace.yaml`：每个仓库一条，写着 `id`、真实路径、远端、角色、分类、只读还是可写。这本来是给我自己看的清单，我把它当成路由表用了起来。

规则就一条：**报 `id`，不报路径。**

我说「开发 fde-showcase」，工具去表里把 `fde-showcase` 解析成绝对路径，在那儿执行命令。我说「跑 ningque 的测试」，它自动把该仓的 venv 塞进 `PATH` 头部、把两个 `src` 塞进 `PYTHONPATH`——于是在 ningque 目录里，`import` 直接够得着 ontonexus 内核的模块。跨仓联调不用我手工设环境，注入是自动的。

一个 terminal，十几个仓，谁在哪、能不能写，全在那张表里。我不用记，AI 也不用问。

## workspace.yaml 这张表长什么样

上面说的「表」，就是 `workspace.yaml`。它分两块：表头和仓清单。

表头五个字段，管的是整个工作区：`version` 是表结构版本；`root` 是父目录 `/Volumes/codebase`，也就是 terminal 的工作目录；`workspace_file` 指向 `codebase.code-workspace`；`interpreter` 是所有仓共用的解释器 `ontonexus/.venv/bin/python`；`pythonpath` 是跨仓 import 的搜索路径 `[ontonexus/src, ningque/src]`。

仓清单分五类，每类一个列表：

| 列表 | 装什么 | 例子 |
|---|---|---|
| `repos` | 可编辑源仓，11 个 | ontonexus、ningque、ontoloom、health-suite |
| `planned` | 还没检出的计划仓 | fiscal、city |
| `reference_repos` | 第三方只读引用 | nexent |
| `product_repos` | 已发布产品 | nq.fleet |
| `local_access_points` | 非 git 的本地接入点 | pangu |

那 11 个仓，就是 `repos` 里的 11 条。每条七个字段：

| 字段 | 含义 | 例子 |
|---|---|---|
| `id` | 你报的名字，路由表靠它 | `ningque` |
| `local` | 相对 root 的路径 | `ningque` |
| `github` | 远端 | `shuxiaoer/ningque` |
| `role` | 这个仓是什么 | kernel / product / personal / workshop / app / industry-project / bom / template |
| `classification` | 归属，决定推送告警 | company-upstream / company-internal / personal / external |
| `mode` | 可写还是只读，决定写判定 | source / snapshot-readonly / reference-readonly |
| `note` | 备注 | finance / education / niuma; never CodeHub |

`mode` 和 `classification` 是护栏的两个开关。`mode: source` 可写；`mode: snapshot-readonly` 或 `reference-readonly` 只读，写判定直接拦。`classification: company-*` 的仓推个人公开远端，推送告警响；`classification: personal` 推私有远端，不响。

`workspace.yaml` 是给 AI 和 CLI 用的路由表；`codebase.code-workspace` 是给 VS Code 用的工作区文件。两者都指向同一个 `root`。在 VS Code 里 `File → Open Workspace from File…` 选 `codebase.code-workspace`，就打开了这 11 个仓的父目录——terminal 的 cwd 就是 `root`，和你手动开在 `/Volumes/codebase` 的 terminal 是同一个地方。

## 但光有路由不够，得有护栏

能跨仓之后，紧跟着的风险是「混淆」：在只读的第三方引用仓里误改、把不可逆动作自动执行、把公司代码推到个人公开远端。这些不是靠「请小心」能拦的，得写成函数。

我做了三层，互不替代：

| 层 | 拦什么 | 怎么拦 |
|---|---|---|
| 写判定 | 在只读仓（第三方引用、投影）里写 | 命中任何写动作直接阻断；只读仓跑 `ls`、`git log` 照常放行 |
| 不可逆判定 | force-push、`rm -rf`、`reset --hard`、DROP/TRUNCATE、发版、部署、轮换密钥 | 要人点头；无人值守（无 tty / CI）必须显式 `--yes`，否则一律拒绝 |
| 推送告警 | 公司仓却推个人公开远端、第三方代码、标注过「不进内网」的仓 | 只警告，不阻断——推私有远端是合法的，硬拦只会逼你绕开工具 |

中间那层，对齐的是我前面写过的「九个人类专属动作」：合并主分支、对外发布、部署生产、删数据……AI 可以提议、可以准备、可以检查，最后那一下必须人来按。不是不信任它，是让一个团队敢被信任的前提——边界清楚，才敢放手。

## 最关键的设计：按动作判，不按仓库判

如果护栏按仓库判，那每进一个仓就得问一次「允许访问吗？」11 个仓 11 次确认，人会被逼疯，最后干脆全部放行，护栏形同虚设。

所以我把它改成按动作判：**读、跑测试、查状态，在哪个仓都不弹确认**——因为这些不改变任何东西。只有真正会改变世界、又难以撤销的动作，才需要人点头。

确认次数，从「每仓每次」，降到「每次真正危险」。这是「不想频繁确认 11 个仓权限」的唯一正解，不是把确认关掉，是让确认只发生在值得确认的地方。

## 说句实话

我不想把这工具吹成银弹，它有几条硬边界，先讲清楚：

- **它拦的是命令行表面。** `bash -c 'python x.py'` 里，脚本自己写文件，它看不见。要真隔离一个只读仓，得靠文件系统权限（只读挂载或 `chmod -R a-w`）。它是路由表 + 护栏，不是沙箱。
- **它只保护走它的那条路径。** 绕过它直接跑原始 `git`、`rm`，就不受保护。所以真正闭环得配一条 agent 规则：跨仓必须走它，不许自己拼绝对路径猜目录。工具加规则，才完整。
- **眼下没有活的只读目标。** 我表里唯一的第三方只读仓常常没在本地检出，其余大多是可写源仓。所以写护栏日常不一定触发——它防的是「哪天误把只读仓当源仓写」，不是天天在拦。

还有个实现里真踩过的坑，值得说：最初选项解析会把命令自己的参数吃掉。`nq.fleetcli ontonexus -- git push --force` 被静默执行成了 `git push origin main`，`--force` 消失了。这是最危险的一类 bug——护栏基于「被篡改后的命令」去判定，等于漏判。修法是把选项解析限定在 `id` 之前，`id` 之后整段原样透传。

## 为什么这算「基础方案」

一个人带一队 AI 做开发，迟早要碰多个仓。单仓那套方法（权限、预算、判官）管的是「谁能做什么」；多仓这套管的是「命令在哪个仓、以什么权限跑」。同一套治理哲学，两个层面的落地。所以我把它固化进 nq.fleet，作为可复制的基础方案——你不用从零搭，拿 `workspace.yaml` 模板改成自己的仓就能用。

CLI 现在还带着一个交付守护进程，叫 merge-watch。AI 开的 PR 要等人合并，它就按时扫各仓等待合并的 PR，按节奏推一张卡片提醒我。合并仍然是我按的，它只提醒。盯 PR 这件事得在会话关掉以后继续跑，所以它住在 CLI 里，和路由表、护栏做邻居。

---

我是寕缺01，nq.fleet 的开源者。这是我自己一个人带 AI 编队做开发的方法，我把它开源了，你也可以复制。仓库在 github.com/shuxiaoer/nq.fleet，技术细节都在 wiki 里。

## 下一篇

仓管好了，还有一件事要在会话关掉以后继续跑：盯着那些等人合并的 PR。下一篇讲交付守护进程 merge-watch，以及我为什么把它放进 CLI，而不是治理层。
