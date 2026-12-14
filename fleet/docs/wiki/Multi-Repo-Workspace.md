# Multi-Repo Workspace

> 回答：一个 terminal 怎么管多个仓库而不混淆、不越权？
> 署名: 鲁班（fleet-luban）· 事实真源: tools/nq.fleetcli/nq.fleetcli.py / nq.fleetcli.zsh / workspace.example.yaml
> 同源组: S11
> 事实基线：本页数字/机制可回溯 `tools/nq.fleetcli/nq.fleetcli.py` 的护栏常量（`WRITE_VERBS` / `IRREVERSIBLE_RULES` / `READONLY_MODES` / `push_guard`）与 `tools/nq.fleetcli/workspace.example.yaml`；源码改了本页跟着改。

## 一句话

多仓工作区的真问题是"打开之后不混淆"，不是"能不能打开"。`nq.fleetcli` 把跨仓变成一张路由表 + 三层护栏：你报仓库 `id`，它解析路径、注入共享运行时、按 `mode` 拦写、按分类拦不可逆、按 `classification` 告警推送泄露。权限按**动作**判，不按**仓库**判——读和跑测试在 11 个仓都不弹确认，只有真正不可逆的动作才要人点头。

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

## 来源

- 调度器：`tools/nq.fleetcli/nq.fleetcli.py`
- shell 入口：`tools/nq.fleetcli/nq.fleetcli.zsh`
- 路由表模板：`tools/nq.fleetcli/workspace.example.yaml`
- 使用说明：`tools/nq.fleetcli/README.md`
