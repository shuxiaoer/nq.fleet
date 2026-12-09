# nq.fleet 治理加固案例研究 — 隔夜长任务的 6 条 AI 编队优化

> 案例来源：OntoLoom OS 隔夜长任务战报（2026-12-08）。本案例记录该战报提出的 6 条 AI 编队优化建议，以及 nq.fleet 如何把它们落进治理引擎。

## 背景：隔夜长任务

2026-12-08 隔夜，OntoLoom OS 长任务完整跑完并归档（`2026-12-08-ontoloom-os`）：

- **战果**：ontoloom-os 变更 58/58 任务全部落地（W1 执行桥 + W2 地基 + W3 平台件 + W4 应用面 + W5 收口）。
- **度量**：274 测试全绿 · lint 0 违规 · openspec validate 有效 · build exit 0 · ui_parity PASS · 账本 #773-#812。
- **独立验证**：判官 panguan 回执 + 48 张浏览器走查截图。
- **依赖补装**：splink 5.0 / openfga-sdk / openlineage-python；splink 训练管线与本地 DuckDB 不兼容，实体解析改为真实 best-effort + Jaro-Winkler 回退。

跑完后产出 6 条 AI 编队优化建议。nq.fleet 把它们逐条映射到治理引擎的确定性函数上——规则即代码，不是 prompt 里的口号。

## 6 条建议 → nq.fleet 实现

| # | 建议 | nq.fleet 实现 | 文件 |
|---|---|---|---|
| 1 | 子代理停滞恢复（磁盘检查恢复） | `recoverQueue`：恢复前先查盘，交付物在盘且验收通过 → 标记 `done`，不重跑 | `fleet/recover.js` + `fleet/queue.js`（`setStatus`/`updateTask`） |
| 2 | 决策权下放 | `buildDecisionRightsSection`：自治上限 + 权限标志 + 可自主决定清单 + 必须升级到人类清单，写进角色 prompt 标准字段 | `fleet/agents.js` |
| 3 | 波次依赖门控 | `waves.js`：波次 `depends_on` 门控 + 环检测，波次间加依赖检查避免空跑 | `fleet/waves.js` |
| 4 | 自动续跑（心跳） | `startHeartbeat`/`stopHeartbeat`：定时器驱动，turn 结束即停的 loop 跨 turn 存活 | `src/loop.js` + `src/index.js` |
| 5 | 依赖前置检查 | `deps.js`：import 探测 + 安装 + 复检，波次开始先跑探测，缺的 SDK 主动装 | `fleet/deps.js` |
| 6 | 断电韧性（检查点 + 账本） | `writeCheckpoint`/`loadCheckpoint`/`resumeRun`：产物落盘即检查点，每波结束自动落盘 + 账本 | `fleet/ledger.js` |

### 1. 子代理停滞恢复（磁盘检查恢复）

隔夜跑里多次 stall/abort 但产物已落盘。恢复前先查盘：交付物在且测试绿即勾选，不重跑。

`fleet/recover.js` 的 `recoverQueue` 遍历队列里 `running`（停滞）的任务，对每个任务：

- `deliverableOnDisk`：检查 `task.paths` 里的交付物是否在盘（注入 `exists` 便于测试）。
- `acceptancePasses`：跑验收检查（注入 `runner`；默认 = 交付物存在且非空）。
- `recoverTask`：**mark-after-success**——只有交付物 + 验收都确认才标 `done`；缺交付物 → `rerun`（重排队）；交付物在但验收未过 → `wait`（留给下一周期 / 人类）。

`fleet/queue.js` 新增 `setStatus`/`updateTask`（读队列 → 改任务 → 原子写回）。

### 2. 决策权下放

隔夜跑里算盘（suanpan）自主判定 P2 三项 go/no-go 效果很好。建议把"决策权下放"写进子代理 prompt 标准字段。

`fleet/agents.js` 新增 `buildDecisionRightsSection(role)`，从 `fleet.yaml` 的 `autonomy_max` + `permissions` **派生**（不按角色硬编码）：

- **自治上限**：`autonomy_max` + 等级名（L0 观察 / L1 建议 / L2 批准执行）。
- **权限标志**：五个权限位。
- **可自主决定清单**：按自治等级累积（L0 读/审计/报告 → L1 + 提方案 + 开 PR → L2 + 边界内端到端执行）。
- **必须升级到人类清单**：merge / publish / write_prod_data / edit_constraint_plane + `HUMAN_ONLY` 动作。

`src/index.js` 的 `tool.execute.before` 把决策权块**追加**到 pstack agent prompt（追加不前插，保前缀测试绿）。

### 3. 波次依赖门控

隔夜跑 W4 分 3 波，第 2 波依赖第 1 波后端。建议波次间加依赖检查，避免空跑。

`fleet/waves.js` 把波次存进 `.fleet/queue/waves.yaml`（与队列同处）：

- `waveState`：从队列任务状态派生 `done`/`running`/`todo`。
- `waveReady`：只有当每个 `depends_on` 波次都 `done` 才就绪。
- `checkWaveGates`/`nextReadyWave`：逐波就绪报告 / 下一就绪波次。
- `detectCycle`：DFS 环检测，防死锁。

### 4. 自动续跑（心跳）

隔夜跑 `.opencode/auto-continue.json enabled=false`，turn 结束即停。建议开启或加心跳。

`src/loop.js` 的 `createLoop` 新增可注入的 `setIntervalFn`/`clearIntervalFn` + `heartbeatMs`（默认 60_000，环境变量 `PSTACK_LOOP_HEARTBEAT_MS`）：

- `startHeartbeat({ directory })`：遍历 armed 会话调用 `tick`（复用全部守卫），无 armed 时自停。
- `stopHeartbeat()`：清定时器，幂等。
- `continuation` 提示新增波次门控 + 检查点行。

`src/index.js`：`/pstack-loop` 启动心跳，`/pstack-loop-cancel` 停止，插件重启时恢复 armed 会话的心跳。

### 5. 依赖前置检查

隔夜跑波次开始先跑 import 探测，缺的 SDK 主动装（本轮已做），避免降级模式污染测试。

`fleet/deps.js`：

- `probeDeps(required, { resolver })`：用注入 resolver（默认 = `createRequire` + `require.resolve` 的 find_spec 式探测）检查每个模块名，返回 `{ ok, missing, present }`。
- `installDeps(missing, { runner, cwd })`：用注入 runner（默认 = `npm install --no-audit --no-fund`）安装缺失模块，返回 `{ ok, installed, failed }`。
- `precheckWave(wave, { resolver, runner, cwd })`：组合 探测 → 安装 → 复检；安装失败或复检仍缺 → 阻塞该波次。

安装是显式的（工具触发），绝不静默——模块导入时零副作用。

### 6. 断电韧性（检查点 + 账本）

隔夜跑产物落盘即检查点。建议长任务每波结束自动落盘 + 账本，断电可续。

`fleet/ledger.js` 新增：

- `writeCheckpoint(runDir, { wave, status, artifacts })`：原子写 `checkpoint.json` + 追加账本动作。
- `loadCheckpoint(runDir)`：读回检查点。
- `resumeRun(runDir)`：从检查点 + `plan.md` 派生下一波次（断电后续跑）。

`checkpoint.json` 不是必需文件，`checkComplete` 不受影响。

## 治理工具

`fleet/tools.js` 新增 4 个治理工具（不加 slash 命令，命令数保持 97）：

| 工具 | 作用 |
|---|---|
| `fleet_queue` | 列队列任务 / 改状态 |
| `fleet_waves` | 波次就绪门控报告 + 环检测 |
| `fleet_precheck` | 波次依赖探测 + 安装（注入 runner，无真实 npm） |
| `fleet_checkpoint` | 写 / 读 / 续跑检查点 |

## 结果

| 维度 | 数值 |
|---|---|
| 新增模块 | `fleet/waves.js` · `fleet/recover.js` · `fleet/deps.js` |
| 扩展模块 | `fleet/ledger.js` · `fleet/agents.js` · `fleet/queue.js` · `src/loop.js` · `src/index.js` · `fleet/tools.js` |
| 测试 | waves 7 · recover 13 · checkpoint 6 · deps 8 · plugin 14 · loop 11 · fleet-tools（T7a） |
| `npm run verify` | 全绿（check + tests + smoke + smoke --tarball） |

## 经验教训

1. **磁盘检查恢复**：恢复前先查盘，交付物在且测试绿即勾选，不重跑——省的是重复算力，保的是隔夜进度。
2. **决策权下放**：把"决策权"写进子代理 prompt 标准字段，从 `fleet.yaml` 派生而不是按角色硬编码——角色变了 prompt 自动跟着变。
3. **波次依赖门控**：波次间加依赖检查 + 环检测，避免空跑和死锁。
4. **自动续跑**：心跳让 loop 跨 turn 存活——turn 结束不再等于停止。
5. **依赖前置检查**：波次开始先跑 import 探测，缺的 SDK 主动装——避免降级模式污染测试。
6. **断电韧性**：产物落盘即检查点，每波结束自动落盘 + 账本——断电可续，进度不丢。

## 相关

- 特性树：[`feature-tree.md`](./feature-tree.md)
- 架构：[`architecture.md`](./architecture.md)
