# 多仓工作区（nq.fleetcli）

> nq.fleet 的基础方案：一个 terminal 管多个仓库，报 `id` 不拼路径，写保护按 `mode`、不可逆按分类。

## 1. 它解决什么

一个 AI 会话默认被绑在单个仓库目录。让它碰另一个仓，要么人肉报绝对路径，要么它自己猜目录——猜错就写错地方。多仓并行时，"哪个仓能写、哪个只读、哪个是第三方引用"没有单一真源。

`nq.fleetcli` 把跨仓变成一张路由表 + 三层护栏。它读你已有的 `workspace.yaml`，把 `repos` / `product_repos` / `reference_repos` / `local_access_points` 四个分组摊平成 `id → 路径 / mode / classification / role`，然后：

1. 把 `id` 解析成绝对路径，在 `<root>/<local>` 下执行命令；
2. 注入共享运行时（`interpreter` 的 `venv/bin` 进 `PATH` 头部，`pythonpath` 进 `PYTHONPATH`）；
3. 按 `mode` 拦写、按分类拦不可逆、按 `classification` 告警推送泄露。

关键设计：**权限按动作判，不按仓库判**。读、跑测试、查状态在 11 个仓都不弹确认（这些不改变任何东西），只有写只读仓、做不可逆动作时才拦。确认次数从"每仓每次"降到"每次真正危险"。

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
```

全局选项必须写在 `id` **之前**；`id` 之后的 token 原样透传。否则 `nq.fleetcli ontonexus -- git push --force` 的 `--force` 会被选项解析吃掉、命令被静默改写——护栏基于被篡改的命令判定就漏判。这是实现里真实踩过并修掉的 bug。

退出码：`0` 成功；`2` 参数/配置错误或只读写保护；`3` 不可逆被拒绝；其余原样透传命令退出码。

## 5. 诚实边界

- **拦的是命令行表面**：`bash -c 'python x.py'` 里脚本自己写文件，`nq.fleetcli` 看不见。真隔离只读仓要靠文件系统权限（只读挂载或 `chmod -R a-w`）。`nq.fleetcli` 是路由表 + 护栏，不是沙箱。
- **只保护走 `nq.fleetcli` 的路径**：绕过它直接跑原始命令就不受保护。配套 agent 规则（跨仓必须走 `nq.fleetcli`）才是完整闭环。
- **当前配置没有活的只读目标**：个人 `workspace.yaml` 里唯一的 `reference-readonly`（`nexent`）常常没在本地检出，其余仓多为 `mode: source`。写护栏日常不一定触发，它防的是"误把只读仓当源仓写"。

## 6. 与 Fleet 治理层的关系

Fleet 层管"谁能做什么"（角色权限、预算、判官）；`nq.fleetcli` 管"命令在哪个仓、以什么权限跑"。两者都把"不可逆动作必须人来按"写成了函数而不是口号，是同一套治理哲学在两个层面的落地。

## 来源

- `tools/nq.fleetcli/nq.fleetcli.py`（调度器）、`tools/nq.fleetcli/nq.fleetcli.zsh`（shell 入口）、`tools/nq.fleetcli/workspace.example.yaml`（路由表模板）、`tools/nq.fleetcli/README.md`
