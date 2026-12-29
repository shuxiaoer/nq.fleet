# nq.fleet PR 合并工厂（2026-12-29，Wave 2）

- 生成：2026-12-29
- 触发：本次 PR 首次交付 `fleet/merge-policy.js`（纯决策函数）、`demand.js` 容量接入、`mergectl classify/apply/rollback`；Wave 编号仅为本机迭代叙述，不代表 origin/main 已有交付。
- 范围：新增 `fleet/merge-policy.js`、`fleet/mergectl.mjs`、`fleet/merge-policy.json`、`test/fleet/merge-policy.test.mjs`、`test/fleet/mergectl.test.mjs`；修改 `fleet/demand.js`、`fleet/tools.js`（仅 demand capacity 接线 + capacity import）、`test/fleet-tools.test.mjs`；新增本 ops 文档；不含 longtask/ledger 工具，不动 `src/**`、`fleet.yaml`、plugin 运行时

## 问题

Wave 1 的决策函数是纯函数、没有 I/O。这意味着「复审 → 合并 → 回滚」循环没有任何可从会话外驱动的入口：
没有 CLI，操作员就得等插件重载，或靠 agent 在对话里手写 `gh pr merge`——既不安全（无门禁），也不可审计（无回执）。

## 方案

`fleet/mergectl.mjs` 把 Wave 1 的纯函数暴露成命令行。`apply` 默认安全：**只要缺任一门禁，就绝不调用 `gh`**。

## 风险分层（`classifyPr`，Wave 1 已定义）

| 层级 | klass | 判定 | 默认合并 |
|---|---|---|---|
| A（安全层） | doc / test / dep | 全部改动为文档 / 测试 / 锁文件 | 自动 |
| B（可选项） | refactor | 标题或正文带 `[risk:refactor]` 且行数 ≤ maxLines | 仅当 `bAuto=auto` |
| C（敏感层） | feature / data / security | 默认 feature；路径含 `migration/schema/data/delete` 或 `auth/security/permission/secret` | 永不自动 |

`data` 和 `security` 即使被写进 `auto_merge.classes` 也**永不**提升为自动合并——操作员可以提升 `feature`，但提升不了 data/security。

## 命令

```bash
node fleet/mergectl.mjs classify --pr '<json|@file>'
node fleet/mergectl.mjs decide   --pr '<json|@file>' --evidence '<json|@file>' [--config <path>] [--record <runDir>]
node fleet/mergectl.mjs capacity [--auto-open N] [--cycle-hours H] [--wip-target W]
node fleet/mergectl.mjs rollback --pr '<json|@file>' [--sha <sha>] [--record <runDir>]
node fleet/mergectl.mjs apply    --pr '<json|@file>' --evidence '<json|@file>' --repo <id> [--config <path>] [--record <runDir>] [--yes]
node fleet/mergectl.mjs status   [--auto-open N]
```

`--pr` / `--evidence` 接受字面 JSON 或 `@<file>`。`--config` 覆盖默认配置路径；缺省读 `fleet/merge-policy.json`（不存在则用内置默认值）。环境变量 `BYOT_WORKSPACE`（默认 cwd）决定工作区与 `.fleet` 位置。

## apply 门禁（全绿才跑 `gh`）

1. `decideMerge` 决策 === `ALLOW_AUTO`（否则 `apply denied: <decision>`）
2. `auto_merge.enabled === true`（否则 `apply denied: auto_merge.enabled is false`）
3. `--repo` 在 `auto_merge.repos` 允许清单内（否则 `apply denied: repo ... not in auto_merge.repos`）
4. `--yes` 给出（否则打印 `DRY-RUN: gh pr merge <number> --auto --squash`，不调用 runner）
5. runner 可注入：`ctl(argv, { runCmd })`，测试注入假 runner，绝不碰真实 `gh`

全部满足时调用 `runCmd("gh", ["pr","merge",<number>,"--auto","--squash"], {cwd: repoPath})`，如实打印 stdout/exit；非零退出**抛错并使进程 exit 非零**（CI 依赖此信号）。

## 回滚

`rollbackPlan` 输出 `git revert --no-edit <sha>`（配置模板 `rollback.command` 的 `{sha}` 占位）。无 sha 时 `ok: false`。`decide` 的 BLOCK/HOLD 输出同样带 rollback 命令，供人工复核时直接执行。

## 审计（`--record`）

`--record <runDir>` 把 decision / apply / rollback 写入既有 run ledger（`fleet/ledger.js` 的 `recordEvidence` + `appendAction`），带 sha256 回执 hash。run 目录不存在时返回可操作的错误（提示先 `mkdir -p <runDir>`），不崩溃。

## 工业化意义

- **去掉对话循环**：复审判定（`decide`）→ 门禁合并（`apply`）→ 出问题回滚（`rollback`）成为可在任意会话、后台 worker、CI 里复现的命令行，不再依赖某个 agent 的对话记忆。
- **安全默认**：默认 `enabled: false` + 必须 `--yes`，意味着「忘了配置就绝不合并」。
- **可复现判定**：`classify` 输出人类块 + JSON 行，判定与 Wave 1 纯函数同源，无二次实现漂移。
- **可回滚**：每个 ALLOW_AUTO/HOLD/BLOCK 都带 rollback 命令，合并即留后路。

## Wave 3（2026-12-29 增量：批量合并 + 实测容量）

- `fleet/mergectl.mjs batch --batch '<json|@file>' --repo <id> [--config] [--record] [--yes]` 复用同一 `apply` 门禁：逐条决定、逐条 `--yes` 后合并；runner 失败不中断批次，最后输出
  `batch: N total / M merged / D denied / F failed`；失败批次以非零退出码结束，绝不伪造 merged。这里的 `merged` 仅指 `gh pr merge --auto --squash` exit 0（已挂上自动合并），不等于 PR `state==MERGED`；终态需 `gh pr view --json state` 复核。
- `fleet_demand` 工具新增 `cycle_hours` / `wip_target`：两者均有效时用 `capacity()` 计算 `maxAutoPrs` 并打印 `capacity`/`capacity_used`；缺省时完全保持旧的 `max=2`，不改变现有调用方。

**产能算式（Little 定律）**：`cap = floor(wipTarget / cycleHours)`，且至少 1。

| 目标 | 实测 cycle | WIP 目标 | cap |
|---|---|---|---|
| 10 PR/天 | 6 h | 6 | 1（受最小 1 约束） |
| 30 PR/天 | 6 h | 18 | 3 |
| 100 PR/天 | 6 h | 60 | 10 |
| 300 次/月 ≈ 10/天 | 12 h | 6 | 1 |

> 结论：3000/月需要“供给侧原子任务池 + 实测周期决定的 WIP + A/B 自动合”，不是单纯调高数字；当前 `cap` 默认仍为 2，需 pilot 后显式接入。

## 验证

- `node --test test/fleet/mergectl.test.mjs`：**29/29 pass**（原 21 + batch 8）。
- `node --test test/fleet-tools.test.mjs`：demand 用例全绿（默认 cap=2 不变；cycle/wip 生效）。
- `node --test test/fleet/*.test.mjs`：**127/127 pass**。
- `npm test`：**327/327 pass**（顶层 200 + fleet 127；干净分支不含 origin/main 未跟踪的 longtaskctl 测试文件）。
- `node scripts/check.mjs`：`check ok: 60 skills, 22 playbooks, 2 agents, 11 guide pages, 97 commands ...`（无变化）。

## 不做与后续

- `fleet.yaml` / `registry.js` 未改；角色 `can_merge` 仍为 false，`apply --yes` 执行 `gh pr merge --auto --squash` 也只作用于 A/B 类且需显式开启，main 合并仍属治理决策。
- 自动合并默认 `enabled=false`；**pilot 未跑**，因为没有真实 open PR 的判官/CI 证据流；接入真实 `fleet_judge` 证据后再开闸。
- 供给侧（原子 PR 任务池：一 PR 一验收单元）尚未建；回滚目前只生成 `git revert --no-edit <sha>` 计划，未做 worktree 内执行。
