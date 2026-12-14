# Multi-Repo Workspace

> 回答：一个 terminal 怎么管多个仓库而不混淆、不越权？
> 署名: 鲁班（fleet-luban）· 事实真源: tools/nq.fleetcli/nq.fleetcli.py / nq.fleetcli.zsh / workspace.example.yaml / merge_watch.py / pr_explain.py
> 同源组: S11
> 事实基线：本页数字/机制可回溯 `tools/nq.fleetcli/nq.fleetcli.py` 的护栏常量（`WRITE_VERBS` / `IRREVERSIBLE_RULES` / `READONLY_MODES` / `push_guard`）与 `tools/nq.fleetcli/workspace.example.yaml`；交付守护进程的数字/机制可回溯 `tools/nq.fleetcli/merge_watch.py`（`BACKOFF_FRESH` / `BACKOFF_STALE`、`plan_merge_push`、`run_merge_watch`）。源码改了本页跟着改。

## 一句话

多仓工作区的真问题是"打开之后不混淆"，不是"能不能打开"。`nq.fleetcli` 把跨仓变成一张路由表 + 三层护栏：你报仓库 `id`，它解析路径、注入共享运行时、按 `mode` 拦写、按分类拦不可逆、按 `classification` 告警推送泄露。权限按**动作**判，不按**仓库**判——读和跑测试在 11 个仓都不弹确认，只有真正不可逆的动作才要人点头。它还带一个交付守护进程 merge-watch：盯着各仓等待合并的 PR，按时提醒人，只提醒不合并。

## 痛点

一个 AI 会话被绑在单个仓库目录里。让它碰另一个仓，要么你手动报绝对路径，要么它自己猜目录——猜错就写错地方。多仓并行时，"哪个仓能写、哪个仓只读、哪个仓是第三方引用"这件事没有单一真源，全靠人脑记。

## 三层护栏（互不替代）

| 层 | 判定依据（`nq.fleetcli.py` 常量） | 动作 |
|---|---|---|
| 写判定 | `mode ∈ {reference-readonly, snapshot-readonly}` 命中写动作（`WRITE_VERBS` / `WRITE_GIT_SUBCMDS` / `WRITE_SUBCMDS` / 重定向 / 编辑器） | **阻断**，退出码 2；只读仓跑 `ls`/`git log` 照常放行 |
| 不可逆判定 | `IRREVERSIBLE_RULES`：force-push、`rm -rf`、`git reset --hard`、DROP/TRUNCATE、无 WHERE 的 DELETE、schema migrate、`npm publish`、`docker push`、deploy、密钥轮换、`curl -X POST` | 要人类批准；非交互（`CI=1` 或无 tty）必须显式 `--yes`，否则拒绝，退出码 3 |
| 推送告警 | `push_guard`：`company-internal`/`company-upstream` 却推个人公开远端、`classification=external`、note 写 `never CodeHub` | **只警告不阻断**（推私有远端合法，硬拦逼你绕开工具） |

不可逆判定对齐 nq.fleet 的 `HUMAN_ONLY` 九个人类专属动作（merge / publish / deploy / delete_data / migrate_data / rotate_secret / …）：AI 可以提议、准备、检查，最后那一下必须人来按。

## 路由表与环境注入

`workspace.yaml` 是唯一真源，四个分组结构一致，摊平成 `id → 记录`：

- `repos`（可编辑源仓）、`product_repos`（独立产品仓）、`reference_repos`（第三方只读）、`local_access_points`（个人接入点）。
- 每条含 `id / local / github / role / classification / mode / note`。
- `local` 支持嵌套子模块路径（如 `watchface/niuma-box`）。

`interpreter` 的 `venv/bin` 注入 `PATH` 头部，`pythonpath` 条目注入 `PYTHONPATH`——所以 A 仓直接 `import` 得了 B 仓的 `src`，跨仓联调不需要手工设环境。`--no-env` 可关掉注入做对照。

## 为什么按动作判，不按仓库判

按仓库判 = 每进一个仓就要一次"允许访问？"，11 个仓 11 次确认，人会被逼疯，最后干脆全放行。按动作判 = 读/跑测试/查状态一律放行（这些不改变任何东西），只有写只读仓、做不可逆动作时才拦。确认次数从"每仓每次"降到"每次真正危险"。

## 诚实边界（本页必须带，三端不得删）

- **拦的是命令行表面**：`bash -c 'python x.py'` 里脚本自己写文件，`nq.fleetcli` 看不见。真隔离只读仓要靠文件系统权限（只读挂载或 `chmod -R a-w`）。`nq.fleetcli` 是路由表 + 护栏，不是沙箱。
- **只保护走 `nq.fleetcli` 的路径**：绕过它直接跑原始 `git`/`rm` 就不受保护。配套的 agent 规则（跨仓必须走 `nq.fleetcli`）才是完整闭环，否则工具等于没有。
- **当前配置没有活的只读目标**：示例/个人 `workspace.yaml` 里唯一的 `reference-readonly`（`nexent`）常常没在本地检出，其余仓多为 `mode: source`。所以写护栏日常不一定触发，它防的是"误把只读仓当源仓写"。
- **选项解析只认 `id` 之前**：`id` 之后的 token 原样透传，否则 `git push --force` 的 `--force` 会被吃掉、命令被静默改写——护栏基于被篡改的命令判定就漏判。这是实现里真实踩过并修掉的 bug。
- **merge-watch 只提醒，不合并**：合并是九个人类专属动作之一（`merge_main`），最后那一下要人来按。不得写「merge-watch 会自动合并」。
- **`gh` 不可用时会误报"没有待合并"**：`merge-status` 照样返回 `ok: true` 和空列表，终端上写 `no open PRs awaiting merge (or gh unavailable)`。一轮 sweep 会报 `all clear`，并把台账里记着的 PR 全部删掉。`plan_merge_push()` 有 `trustworthy=False` 时不删账的分支，目前没有调用方传 `False`。
- **`--loop` 退出后没人拉起**：它是单个进程里的循环，仓库没有附带 launchd 任务。不得写「守护进程开箱即用」。
- **推送依赖飞书自定义机器人**：没配 `FEISHU_WEBHOOK_URL` 就发不出去。卡片最多列 6 个 PR。

## 与 Fleet 治理层的关系

nq.fleet 有两个运行时，各管一件事：

| | Fleet（`fleet/`） | CLI（`tools/nq.fleetcli/`） |
|---|---|---|
| 管什么 | 谁能做什么、上限多少：角色、权限、预算、判官 | 命令在哪个仓跑、怎么拦；哪些 PR 在等人合并 |
| 怎么跑 | opencode 插件里的 Node 模块，会话开着才存在 | Python 进程，终端或调度器启动 |
| 读写什么 | `.fleet/` 下的账本、`fleet.yaml`、回执 | `workspace.yaml`、各仓的 `git` 和 `gh`、飞书 webhook |
| 能不能合并 | 不能。`merge_main` 是人类专属动作 | 不能。merge-watch 只报告，CLI 没有合并命令 |

记法：Fleet 是脑子，CLI 是手。merge-watch 这类"会话关了也要跑、要连 `gh` 和聊天机器人"的活放在 CLI，和已有的路由表、护栏在一起。治理层留在插件里。日报 `fleet/report.js` 不再自己调 `gh`，仓库相关的事实都向 CLI 要（见下文「两条接缝命令」）。

两边共用一条规则：最后那一下必须人来按。Fleet 用九个 `HUMAN_ONLY` 动作表达，CLI 用不可逆判定表达。依赖只有一个方向：Fleet 调 CLI，CLI 不 import Fleet。

## 交付守护进程（merge-watch）

AI 可以开 PR，合并必须人来按。从"开出来"到"合并"之间，原来没有人盯着。`merge-watch` 补的就是这一段：它按时扫描各仓等待合并的 PR，推一张卡片给人，并记下每个 PR 上次提醒的时间。

```sh
nq.fleetcli merge-watch --once    # 跑一轮就退出
nq.fleetcli merge-watch --loop    # 每轮之间睡 15 分钟，一直跑
```

| 选项 | 作用 |
|---|---|
| `--dry-run` | 照常生成卡片、推进台账，但不发送 |
| `--ack-path PATH` | 台账文件。不写则读环境变量 `MERGE_ACK_PATH`，再不行用 `~/.ontonexus-auto/merge-ack.json` |
| `--json` | 把本轮结果按 JSON 打印：`status`、`detail`、`outstanding`、`pushed`、`push_ok` |

扫描范围是 `workspace.yaml` 里的全部仓库；设了环境变量 `NF_ROOTS`（逗号分隔的路径）就只扫这些路径。一轮分四步：

1. 收集。在每个仓跑 `gh pr list --state open --limit 100`，跳过 draft 和 `dependabot/*` 分支。GitHub 给出的结果是 `CONFLICTING`（记为 `BLOCKED`）或 `MERGEABLE`（记为 `READY`）。结果为 `UNKNOWN` 时最多再问 3 次，间隔 2 秒；仍是 `UNKNOWN` 就沿用台账里上次的值；还没有值的，这一轮先不列。输出把 `BLOCKED` 排在前面，其余按等待时间从长到短。
2. 计划。新 PR 立即推。从 `READY` 变成 `BLOCKED` 的 PR 立即推。其余 PR 在开出来不到 1 小时内每 15 分钟提醒一次，之后每小时一次。
3. 推送。生成一张飞书卡片，最多列 6 个 PR，多出的折成一行"+N 篇"。每个 PR 写四样：一句话摘要（PR 标题加 `## Why` 段的第一句）、前 4 个改动文件、按 commit 列表给出的合并建议、链接。发送需要 `FEISHU_WEBHOOK_URL`；`FEISHU_AT_OPEN_ID`、`FEISHU_AT_NAME`、`FEISHU_AT_ALL` 控制 @ 谁。
4. 记账。台账按 `<repo>#<number>` 记一条：`first_seen`、`last_notified`、`reminded`、`priority`、`last_mergeable`、`repo`。PR 合并或关闭后，下一轮自动删掉这条记录。推送失败时 `last_notified` 不动，下一轮立刻重试。

合并建议是固定规则，不调用模型：1 个 commit 写"直接合并"；多个 commit 且含 `fixup!`、`squash!`、`wip`、`temp` 等标记写"squash 合并"；其余多个 commit 写"rebase 合并"。PR 讲解的代码在 `tools/nq.fleetcli/pr_explain.py`。

`--loop` 没有人守护：它是一个进程里的循环，退出后没有人重新拉起。仓库里的 `scripts/fleet_sentinel.mjs` 是给调度器用的入口，每次运行调用 `auto-backlog --json` 和 `merge-watch --once --json`，把 `sentinel.json` 和心跳文件写到 `~/.ontonexus-auto/`。仓库没有附带 launchd 任务，触发周期要自己配。

装过旧版 `nq.fleetcli` 的，升级后重跑一次 `node scripts/install-cli.mjs`，否则 `PATH` 上那份旧文件不认识这三条子命令。

## 两条接缝命令

治理层的日报（`fleet/report.js`）有两节需要仓库里的事实：③ 需求闸和 ④ 合并队列。它不自己调 `gh`，改成运行 CLI 的两条命令、读 JSON：

| 日报小节 | 命令 | 读的字段 |
|---|---|---|
| ③ 需求闸 | `nq.fleetcli auto-backlog --json` | `ok`、`writer_allowed`、`reason_code`、`backlog`、`stale` |
| ④ 合并队列 | `nq.fleetcli merge-status --json` | `ok`、`prs[]`（`number`、`title`、`branch`、`repo`、`url`、`mergeable`、`priority`、`age_hours`） |

- `auto-backlog`：数各仓开着的 `auto/*` PR。超过 2 个就关闸（`BACKLOG_GATE`），否则放行（`ALLOWED`）。等待满 72 小时的 PR 另计入 `stale`。
- `merge-status`：和 merge-watch 第一步收集的内容相同，只查询，不推送，不记账。`--repos id1,id2` 可以只查指定仓库。

`report.js` 依次尝试 `PATH` 上的 `nq.fleetcli`、`nf`，最后用 `python3` 运行包内的 `tools/nq.fleetcli/nq.fleetcli.py`，每次限时 30 秒。三处都失败时，③ 显示 `UNKNOWN (cli unavailable)`，④ 显示为空。所以 ④ 分不清"队列是空的"和"没查到"。

## 来源

- 调度器：`tools/nq.fleetcli/nq.fleetcli.py`（含 `merge-status` / `auto-backlog` / `merge-watch` 三条子命令）
- shell 入口：`tools/nq.fleetcli/nq.fleetcli.zsh`
- 路由表模板：`tools/nq.fleetcli/workspace.example.yaml`
- 使用说明：`tools/nq.fleetcli/README.md`
- 交付守护进程：`tools/nq.fleetcli/merge_watch.py`（`collect_merge_needed` / `plan_merge_push` / `run_merge_watch`）
- PR 讲解与卡片：`tools/nq.fleetcli/pr_explain.py`
- 日报与接缝：`fleet/report.js`
