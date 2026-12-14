# nq.fleetcli — nq.fleet CLI（多仓工作区调度 · 基础方案）

> nq.fleet 的第二个能力：一个 terminal 管多个仓库。报仓库 `id`，不拼绝对路径。
> 版本: v1 | 日期: 2026-12 | 署名: 鲁班（fleet-luban）· 事实真源: 本目录 `nq.fleetcli.py` / `nq.fleetcli.zsh`

nq.fleet 有两个能力，装两个工具：

| 能力 | 工具 | 安装 |
|---|---|---|
| AI 编队治理（opencode 插件） | `nq.fleet`（npm 包） | `opencode plugin nq.fleet` |
| 多仓工作区调度（终端 CLI） | `nq.fleetcli`（本目录） | `node scripts/install-cli.mjs` |

`nq.fleetcli` 把"一个 AI 会话 + 一个 terminal 跨多个仓库"变成一张路由表 + 三层护栏。
它不新增配置文件，直接读你已有的 `workspace.yaml`（见 `workspace.example.yaml`），
把 `repos` / `product_repos` / `reference_repos` / `local_access_points` 四个分组摊平成
一张 `id → 路径 / mode / classification` 的表。

它解决的不是"能不能打开多个仓"，是**打开之后不混淆**：

- 你只报 `id`，`nq.fleetcli` 解析成绝对路径，不靠猜目录。
- 跨仓联调的环境（venv `PATH` + `PYTHONPATH`）自动注入，A 仓直接 import 得了 B 仓的 `src`。
- 写保护按 `mode` 拦，不可逆动作按分类拦，推送泄露按 `classification` 告警。
- 权限按**动作**判，不按**仓库**判：读/跑测试/查状态 11 个仓都不弹确认，只有真正不可逆的动作才要人点头。

## 安装

```sh
git clone https://github.com/shuxiaoer/nq.fleet && cd nq.fleet
node scripts/install-cli.mjs          # 装 nq.fleetcli + nf 软链 + nq.fleetcli.zsh 到 ~/.local/bin
printf '\nsource ~/.local/bin/nq.fleetcli.zsh\n' >> ~/.zshrc   # nq.fleetcli / nqc / nqg / 补全
export NF_CONFIG=/绝对路径/workspace.yaml                  # 写进 ~/.zshrc（可选：不设则从 cwd 向上自动发现）
```

`nq.fleetcli list` 应打印全部仓库 id；`nqc <id>` 直接切进该仓目录；`nqg <id> …` 是
`nq.fleetcli <id> -- git …` 的速写；`nf` 是 `nq.fleetcli` 的短别名软链。

## 用法

```sh
nq.fleetcli fde-showcase -- pytest -q        # 在 fde-showcase 跑测试
nq.fleetcli ontonexus git status -sb         # "--" 可省
nf ontonexus git status -sb              # nf 是短别名
nqc ontonexus                            # 切进该仓目录
nqg ontonexus log --oneline -5           # nq.fleetcli <id> -- git ... 的速写
nq.fleetcli which nexent                     # 看 id 解析到的路径与是否只读
nq.fleetcli --dry-run health-suite -- pip install -e .   # 先看会不会被护栏拦
nq.fleetcli --force --yes nexent -- rm -rf .cache        # 明确强写只读仓（逃生舱，非日常）
```

全局选项必须写在 `id` **之前**；`id` 之后的 token 一律原样透传。否则
`nq.fleetcli ontonexus -- git push --force` 里的 `--force` 会被选项解析吃掉，命令被静默改写
——护栏基于"被篡改后的命令"判定就等于漏判。这是实现里真实踩过并修掉的 bug。

## 交付守护进程（merge-watch / PR 解释）

`nq.fleetcli` 还接管了 fleet 的交付守护进程——merge-watch 的扫描、推送、销账，
以及 PR 解释（合并卡 / GitHub 评论 / HTML）。这些是"手"的活：跑 gh、写卡片、记台账，
不涉及 AI 编队决策，所以从 fleet（Node 插件）搬到了 CLI（独立进程）。

```sh
nq.fleetcli merge-status [--json] [--repos id1,id2]   # 待合并 PR 队列（report.js 的接缝命令）
nq.fleetcli auto-backlog [--json]                      # auto/* 积压 + 写闸（report.js 的接缝命令）
nq.fleetcli merge-watch [--dry-run] [--once] [--loop] [--ack-path p]  # 交付守护进程
```

- `merge-status` / `auto-backlog` 是 `fleet/report.js` 的接缝：report 不再自己跑 gh，
  shell out 到这两条命令取 JSON。CLI 不可用时 report 降级为 `UNKNOWN`，不静默吞错。
- `merge-watch` 是原 `fleet/mergeWatch.js` 的守护进程形态：扫描待合并 PR → 推送合并卡 →
  合并后销账。台账 `~/.ontonexus-auto/merge-ack.json`（`MERGE_ACK_PATH` 可覆盖）。
  `--once` 跑一轮，`--loop` 每 15 分钟一轮（systemd/launchd 常驻）。
- PR 解释（`build_merge_card` / `build_pr_comment` / `build_pr_html`）在
  `tools/nq.fleetcli/pr_explain.py`，原 `fleet/prExplain.js` 已删。

## 护栏语义（三层，互不替代）

| 层 | 判定 | 动作 |
|---|---|---|
| 写判定 | `mode=reference-readonly`/`snapshot-readonly` 命中任何写动作（rm、git add、npm install、重定向、编辑器） | **阻断**（只读仓跑 ls/git log 照常放行） |
| 不可逆判定 | force-push、`rm -rf`、`git reset --hard`、DROP/TRUNCATE、无 WHERE 的 DELETE、schema migrate、`npm publish`、`docker push`、deploy、密钥轮换、`curl -X POST` | 要人类批准；非交互（`CI=1` 或无 tty）必须显式 `--yes`，否则拒绝 |
| 推送告警 | `company-internal`/`company-upstream` 却推个人公开远端、`classification=external`、note 写了 `never CodeHub` | **只警告不阻断**（推私有远端是合法动作，硬拦只会逼你绕开工具） |

不可逆判定对齐 nq.fleet 的 `HUMAN_ONLY` 九个人类专属动作（merge/publish/deploy/delete_data/
migrate_data/rotate_secret/…）：AI 可以提议、准备、检查，最后那一下必须人来按。

退出码：`0` 成功；`2` 参数/配置错误或只读写保护触发；`3` 不可逆动作被拒绝；其余原样透传命令退出码。

## 已知边界（别把它当沙箱）

- 它拦的是**命令行表面**。`bash -c 'python x.py'` 里脚本自己写文件，`nq.fleetcli` 看不见。
  要真隔离只读仓，得配合文件系统权限（只读挂载或 `chmod -R a-w`）。
- 重定向/管道判定是启发式的，拿不准就 `--dry-run` 先看判定结果。
- `nq.fleetcli` 是路由表 + 护栏，不是沙箱；它约束的是"走 `nq.fleetcli` 的那条路径"，绕过它直接跑原始命令就不受保护。
  所以配套的 agent 规则（跨仓必须走 `nq.fleetcli`）才是完整闭环，见仓库 AGENTS.md 的多仓工作区片段。

## 与 nq.fleet 治理层的关系

nq.fleet 的 Fleet 层管"谁能做什么"（角色权限、预算、判官）；`nq.fleetcli` 管"命令在哪个仓、以什么权限跑"。
两者都把"不可逆动作必须人来按"写成了函数而不是口号，是同一套治理哲学在两个层面的落地。
