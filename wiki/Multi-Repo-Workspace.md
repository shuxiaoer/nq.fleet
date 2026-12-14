# 多仓工作区（nq.fleetcli）

> nq.fleet 的基础方案：一个 terminal 管多个仓库，报 `id` 不拼路径，写保护按 `mode`、不可逆按分类；交付守护进程 merge-watch 也在这里。

## 1. 它解决什么

一个 AI 会话默认被绑在单个仓库目录。让它碰另一个仓，要么人肉报绝对路径，要么它自己猜目录——猜错就写错地方。多仓并行时，"哪个仓能写、哪个只读、哪个是第三方引用"没有单一真源。

`nq.fleetcli` 把跨仓变成一张路由表 + 三层护栏。它读你已有的 `workspace.yaml`，把 `repos` / `product_repos` / `reference_repos` / `local_access_points` 四个分组摊平成 `id → 路径 / mode / classification / role`，然后：

1. 把 `id` 解析成绝对路径，在 `<root>/<local>` 下执行命令；
2. 注入共享运行时（`interpreter` 的 `venv/bin` 进 `PATH` 头部，`pythonpath` 进 `PYTHONPATH`）；
3. 按 `mode` 拦写、按分类拦不可逆、按 `classification` 告警推送泄露。

关键设计：**权限按动作判，不按仓库判**。读、跑测试、查状态在 11 个仓都不弹确认（这些不改变任何东西），只有写只读仓、做不可逆动作时才拦。确认次数从"每仓每次"降到"每次真正危险"。

路由和护栏之外，`nq.fleetcli` 还带一个交付守护进程 merge-watch：它盯着各仓等待合并的 PR，按时提醒人（第 7 节）。

## 2. 路由表

`workspace.yaml` 是唯一真源（模板见 `tools/nq.fleetcli/workspace.example.yaml`）：

```yaml
version: "1"
root: /Users/you/codebase
interpreter: ontonexus/.venv/bin/python
pythonpath: [ontonexus/src, ningque/src]

repos:
  - id: ontonexus
    local: ontonexus
    github: you/ontonexus
    role: kernel
    classification: company-upstream
    mode: source
  - id: nexent
    local: nexent
    github: ModelEngine-Group/nexent
    role: reference
    classification: external
    mode: reference-readonly
```

- `local` 相对 `root`，支持嵌套子模块（如 `watchface/niuma-box`）。
- `mode`：`source`（可写）/ `snapshot-readonly` / `reference-readonly`（只读，命中写即阻断）。
- `classification`：`personal` / `company-internal` / `company-upstream` / `external`，决定推送告警。
- `nq.fleetcli` 从当前目录向上自动发现该文件，也可用 `NF_CONFIG` 指定绝对路径——所以 cwd 在不在根都能用。

## 3. 三层护栏

| 层 | 判定 | 动作 |
|---|---|---|
| 写判定 | `mode` 只读 + 任何写动作（rm / git add / npm install / 重定向 / 编辑器） | **阻断**（exit 2）；只读仓跑 `ls`/`git log` 放行 |
| 不可逆判定 | force-push、`rm -rf`、`git reset --hard`、DROP/TRUNCATE、无 WHERE 的 DELETE、schema migrate、`npm publish`、`docker push`、deploy、密钥轮换、`curl -X POST` | 要人类批准；非交互（`CI=1`/无 tty）必须 `--yes`，否则拒绝（exit 3） |
| 推送告警 | `company-*` 却推个人公开远端、`external`、note 写 `never CodeHub` | **只警告不阻断**（推私有远端合法） |

不可逆判定对齐 nq.fleet 的 `HUMAN_ONLY` 九个人类专属动作：AI 提议、准备、检查，最后那一下人来按。

## 4. 用法

```sh
nq.fleetcli fde-showcase -- pytest -q            # 在 fde-showcase 跑测试
nq.fleetcli ontonexus git status -sb             # "--" 可省
nqc ontonexus                           # 切进该仓目录（同一个 terminal）
nqg ontonexus log --oneline -5        # nq.fleetcli <id> -- git ... 的速写
nq.fleetcli which nexent                         # 看路径与是否只读
nq.fleetcli --dry-run health-suite -- pip install -e .   # 先看会不会被拦
nq.fleetcli --force --yes nexent -- rm -rf .cache        # 逃生舱，非日常
nq.fleetcli merge-status                        # 列出各仓等待合并的 PR，冲突排最前
nq.fleetcli merge-watch --once                  # 盯合并队列：跑一轮（第 7 节）
```

全局选项必须写在 `id` **之前**；`id` 之后的 token 原样透传。否则 `nq.fleetcli ontonexus -- git push --force` 的 `--force` 会被选项解析吃掉、命令被静默改写——护栏基于被篡改的命令判定就漏判。这是实现里真实踩过并修掉的 bug。

退出码：`0` 成功；`2` 参数/配置错误或只读写保护；`3` 不可逆被拒绝；其余原样透传命令退出码。

## 5. 诚实边界

- **拦的是命令行表面**：`bash -c 'python x.py'` 里脚本自己写文件，`nq.fleetcli` 看不见。真隔离只读仓要靠文件系统权限（只读挂载或 `chmod -R a-w`）。`nq.fleetcli` 是路由表 + 护栏，不是沙箱。
- **只保护走 `nq.fleetcli` 的路径**：绕过它直接跑原始命令就不受保护。配套 agent 规则（跨仓必须走 `nq.fleetcli`）才是完整闭环。
- **当前配置没有活的只读目标**：个人 `workspace.yaml` 里唯一的 `reference-readonly`（`nexent`）常常没在本地检出，其余仓多为 `mode: source`。写护栏日常不一定触发，它防的是"误把只读仓当源仓写"。
- **merge-watch 只提醒，不合并**：合并是九个人类专属动作之一（`merge_main`），最后那一下要人来按。
- **`gh` 不可用时会误报"没有待合并"**：`merge-status` 照样返回 `ok: true` 和空列表，终端上写 `no open PRs awaiting merge (or gh unavailable)`。一轮 sweep 会报 `all clear`，并把台账里记着的 PR 全部删掉。`plan_merge_push()` 有 `trustworthy=False` 时不删账的分支，目前没有调用方传 `False`。
- **`--loop` 退出后没人拉起**：它是单个进程里的循环，仓库没有附带 launchd 任务。
- **推送依赖飞书自定义机器人**：没配 `FEISHU_WEBHOOK_URL` 就发不出去。卡片最多列 6 个 PR。

## 6. 与 Fleet 治理层的关系

nq.fleet 有两个运行时，各管一件事：

| | Fleet（`fleet/`） | CLI（`tools/nq.fleetcli/`） |
|---|---|---|
| 管什么 | 谁能做什么、上限多少：角色、权限、预算、判官 | 命令在哪个仓跑、怎么拦；哪些 PR 在等人合并 |
| 怎么跑 | opencode 插件里的 Node 模块，会话开着才存在 | Python 进程，终端或调度器启动 |
| 读写什么 | `.fleet/` 下的账本、`fleet.yaml`、回执 | `workspace.yaml`、各仓的 `git` 和 `gh`、飞书 webhook |
| 能不能合并 | 不能。`merge_main` 是人类专属动作 | 不能。merge-watch 只报告，CLI 没有合并命令 |

记法：Fleet 是脑子，CLI 是手。merge-watch 这类"会话关了也要跑、要连 `gh` 和聊天机器人"的活放在 CLI，和已有的路由表、护栏在一起。治理层留在插件里。日报 `fleet/report.js` 不再自己调 `gh`，仓库相关的事实都向 CLI 要（第 8 节）。

两边共用一条规则：最后那一下必须人来按。Fleet 用九个 `HUMAN_ONLY` 动作表达，CLI 用不可逆判定表达。依赖只有一个方向：Fleet 调 CLI，CLI 不 import Fleet。

## 7. 交付守护进程：merge-watch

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

## 8. 两条接缝命令

治理层的日报（`fleet/report.js`）有两节需要仓库里的事实：③ 需求闸和 ④ 合并队列。它不自己调 `gh`，改成运行 CLI 的两条命令、读 JSON：

| 日报小节 | 命令 | 读的字段 |
|---|---|---|
| ③ 需求闸 | `nq.fleetcli auto-backlog --json` | `ok`、`writer_allowed`、`reason_code`、`backlog`、`stale` |
| ④ 合并队列 | `nq.fleetcli merge-status --json` | `ok`、`prs[]`（`number`、`title`、`branch`、`repo`、`url`、`mergeable`、`priority`、`age_hours`） |

- `auto-backlog`：数各仓开着的 `auto/*` PR。超过 2 个就关闸（`BACKLOG_GATE`），否则放行（`ALLOWED`）。等待满 72 小时的 PR 另计入 `stale`。
- `merge-status`：和 merge-watch 第一步收集的内容相同，只查询，不推送，不记账。`--repos id1,id2` 可以只查指定仓库。

`report.js` 依次尝试 `PATH` 上的 `nq.fleetcli`、`nf`，最后用 `python3` 运行包内的 `tools/nq.fleetcli/nq.fleetcli.py`，每次限时 30 秒。三处都失败时，③ 显示 `UNKNOWN (cli unavailable)`，④ 显示为空。所以 ④ 分不清"队列是空的"和"没查到"。

## 来源

- `tools/nq.fleetcli/nq.fleetcli.py`（调度器，含 `merge-status` / `auto-backlog` / `merge-watch` 三条子命令）、`tools/nq.fleetcli/nq.fleetcli.zsh`（shell 入口）、`tools/nq.fleetcli/workspace.example.yaml`（路由表模板）、`tools/nq.fleetcli/README.md`
- `tools/nq.fleetcli/merge_watch.py`（merge-watch：`collect_merge_needed` / `plan_merge_push` / `run_merge_watch`）、`tools/nq.fleetcli/pr_explain.py`（PR 讲解与卡片）
- `fleet/report.js`（日报，调用上面两条接缝命令）
