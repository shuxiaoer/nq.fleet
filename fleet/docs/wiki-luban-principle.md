# Wiki: 鲁班自动 Commit/PR 原理

> 本文档解释鲁班（fleet-luban）v3 人设的 Git/PR 自主闭环原理：什么时候触发、如何决策、算法逻辑是什么、多终端如何协同。
> 由墨客（moke）和 CMO 协同撰写。
>
> **相关 Issue**: [#1 — fleet agents not included in tool.execute.before hook](https://github.com/shuxiaoer/nq.fleet/issues/1)

---

## 一、鲁班的定位

鲁班是 Fleet 编队的 **工程交付角色**（standing，L2）。它的职责不只是"写代码"，而是从编码到开 PR 的完整交付闭环。

```
编码 → 自审 → 原子提交 → 推分支 → 开 PR → 通知判官 → 等待验证 → 人类合并
```

鲁班的 `can_open_pr: true` 赋予它自主开 PR 的权限。`can_merge: false` 永远禁止它合并——合并是人类的决策。

---

## 二、触发条件：什么时候鲁班会自动 commit + PR？

### 2.1 Sisyphus 派发路径

当你在 opencode chat 中发出任务时，Sisyphus 读取 Fleet delegation table，按语义匹配派发。鲁班的触发条件（`fleet/metadata.js`）：

| 触发域 | 关键词 | 动作 |
|---|---|---|
| **工程实现** | 写代码、编码、落地实现、模块拆分、代码实现 | 派发鲁班 |
| **代码重构** | 重构、提取模块、拆分文件、代码整理 | 派发鲁班 |
| **Git 与 PR** | git commit、开 PR、提交代码、推分支、gh pr create、PR 模板 | 派发鲁班 |

### 2.2 协作链触发

鲁班也会被其他 Fleet 角色链式触发：

```
猫头鹰（洞察）→ 发现代码问题 → 派发鲁班修复
寕缺（架构）→ 确定技术方案 → 派发鲁班实现
```

### 2.3 自主判断：鲁班什么时候决定 commit？

鲁班不是"写完就 commit"。它的 commit 决策算法（v3 多终端感知）：

```
算法：鲁班 Commit 决策（v3）
输入：任务完成状态 + 变更集 + 文件归属
输出：commit / skip commit

步骤：
1. 编码完成后，只 git add <自己改过的文件>（绝不 git add -A）
2. 执行 git diff --cached --stat 查看变更摘要
3. 判断变更类型：
   a. 实质变更（代码逻辑/结构变化）→ 进入 commit 流程
   b. 仅行尾归一化噪声（EOL-only）→ 跳过 commit，静默退出
   c. 空变更（无文件变化）→ 跳过 commit，静默退出
4. 如果判定为实质变更：
   a. 加载 git-master skill，按原子提交原则拆分
   b. git commit --only <文件列表>（--only 保证其他终端的变更不被扫入）
   c. 每个 commit 格式：type(scope): subject
   d. commit body 含 Why/What changed/Scope/Tradeoffs/Verification 六节
```

### 2.4 自主判断：鲁班什么时候决定开 PR？

鲁班 **不需要用户说"差不多了"** — 它自主评估 PR 时机。四种触发条件：

```
算法：鲁班自主 PR 决策（v3）
输入：任务状态 + 变更集 + 背压门
输出：开 PR / 暂缓

触发条件（满足任一即开 PR）：
1. 验收标准全部满足：任务开始时定义的验收标准（PRD/spec/test 全部通过）→ 立即开 PR
2. 实质变更 + 自审通过：编码完成 → git diff --cached --stat 有实质变更 → review-work 自审 PASS → 开 PR
3. 用户信号：用户说"差不多了"/"commit"/"开 PR" → 立即开 PR
4. 会话空闲 + 变更就绪：session.idle 事件触发 → 自己的文件已全部提交 → 开 PR

PR 流程：
1. 确认所有 commit 已落地（git log 检查）
2. 推分支：git push -u origin auto/<task-slug>-<session-slug>-<YYYYMMDD-HHMM>
3. 开 PR 前解决冲突：git fetch origin <base> → git rebase origin/<base>（或 merge）→ gh pr view --json mergeable 确认 MERGEABLE；CONFLICTING 则当场解决再开/更新 PR
4. 执行 gh pr create --base <session-base-branch> --head <branch>
   a. title: type(scope): subject
   b. body: Why/What changed/Scope/Tradeoffs/Blast Radius/Verification（空节省略）
   c. draft: false（ready for review）
5. PR 开好后，自动通知 fleet-panguan（判官）做回执验证
6. 等待判官 PASS → 报告给人类 → 人类决定合并
```

### 2.5 自动监测机制：session.idle → 鲁班 PR 评估

鲁班的"会话空闲"触发条件有 **真实的自动监测机制**（v3 新增）：

```
用户停止输入 → session.idle 事件触发
  ↓
插件检查 SessionRegistry：当前会话是否有 claim 的文件？
  ↓
git status --porcelain <own-files> → 是否有未提交的变更？
  ↓
全部已提交 → 派发 prompt: "[鲁班自动监测] 你的文件已全部提交。请评估是否满足 PR 条件"
  ↓
鲁班评估：验收标准满足? 自审 PASS? 背压门允许?
  ↓
满足 → 自动开 PR ✅
```

这个机制由 `src/index.js` 的 `event` hook 实现，在 `session.idle` 事件时自动触发。

---

## 三、多终端调度算法（v3）

### 3.1 为什么需要多终端调度？

用户可能在同一个仓库的多个终端并行工作。共享工作区里混有其他终端的脏文件（ontonexus 当前有 651 个脏文件来自多个终端）。如果鲁班盲目 `git add -A`，会把其他终端的工作也提交进来。

### 3.2 文件归属注册（fleet/sessions.js）

鲁班使用 `fleet/sessions.js` 的 `SessionRegistry` 管理文件归属：

```
.fleet/sessions/<session-id>/manifest.json
{
  "session_id": "opencode-ses-abc123",
  "terminal_id": "term-1",
  "task": "fix auth retry",
  "base_branch": "dev/ningque",
  "branch": "auto/fix-auth-retry-term1-20261208-2215",
  "files": ["src/auth/retry.py", "tests/test_retry.py"],
  "status": "active | committed | closed",
  "heartbeat_at": "..."
}
```

| 操作 | 行为 |
|------|------|
| `claim(session_id, files)` | 编辑前注册文件归属；被其他活跃会话占用则返回冲突 |
| `release(session_id)` | 文件已提交，释放归属 |
| `heartbeat(session_id)` | 刷新心跳（终端存活） |
| `sweep(ttl)` | 清除过期会话（崩溃终端的归属自动释放） |
| `ownerOf(file)` | 查询文件归属 |

### 3.3 Pathspec Commit（隔离机制）

鲁班 **绝不 `git add -A`，绝不裸 `git commit`**。只 `git add <自己的文件>` + `git commit --only <文件列表>`：

```bash
# ✅ 正确：只提交自己的文件
git add src/auth/retry.py tests/test_retry.py
git commit --only src/auth/retry.py tests/test_retry.py -m "fix(auth): retry on timeout"

# ❌ 错误：会扫入其他终端的 651 个脏文件
git add -A
git commit -m "..."
```

`git commit --only <paths>` 经验证：只提交指定路径的文件，其他终端的已暂存/未暂存变更完全不受影响。

### 3.4 分支基线

PR 的 base 是 **会话启动时所在分支**（ontonexus 主终端是 `dev/ningque`），不是 `main`。

### 3.5 背压门

开 PR 前查 `demand.evaluate()`（`fleet/demand.js`，`maxAutoPrs=2`）。超限则暂缓 PR（保留分支），报告用户。

### 3.6 孤儿分支清理

开新 PR 前扫描 `auto/*` 分支——有 commit 无 PR 的补开 PR，空分支删除。

---

## 四、算法原理：为什么这样设计？

### 3.1 噪声过滤

**问题**：pstack 的构建脚本会把 `.bat` 写成 LF，而 `.gitattributes` 归一化为 CRLF，导致工作区显示 EOL-only 噪声。如果鲁班盲目 commit，会产生无意义的提交。

**解决**：鲁班在 commit 前执行 `git diff --cached --stat`，只对实质变更提交。EOL-only 噪声被过滤，静默退出。

### 3.2 原子提交

**问题**：一次性提交所有变更会让 review 变难，回滚也不精确。

**解决**：鲁班加载 `git-master` skill，按原子提交原则拆分——每个 commit 只做一个逻辑变更。格式 `type(scope): subject`，body 六节模板。

### 3.3 PR 即验证

**问题**：如果鲁班写完代码直接合并，没有独立验证，可能引入 bug。

**解决**：鲁班开 PR 后**不合并**，而是通知判官（fleet-panguan）做 SHA 绑定的回执验证。判官是 L0 只读角色，独立于作者，能给出客观裁决。只有判官 PASS 后，人类才考虑合并。

### 3.4 分支命名

鲁班的分支命名规则：`auto/<task-slug>-<YYYYMMDD-HHMM>`

- `auto/` 前缀：标记为 Fleet 自动生成的分支，便于识别和管理
- `<task-slug>`：任务描述（如 `retry-client`、`auth-module`）
- `<YYYYMMDD-HHMM>`：时间戳，确保唯一性

---

## 五、与 pstack 现有模式的对齐

鲁班的 Git/PR 流程对齐 pstack 的三个核心 playbook：

| Playbook | 鲁班对齐点 |
|---|---|
| **`opening-a-pr.md`** | PR title 格式 `type(scope): subject`；body 六节模板（Why/What/Scope/Tradeoffs/Blast Radius/Verification）；`draft: false` |
| **`bug-fix.md`** | "Stage the commits so the failing repro lands before the fix" — 鲁班的原子提交确保测试先于修复 |
| **`feature.md`** | "Rebase into small, ordered commits" — 鲁班的 git-master 原子提交原则 |
| **`worker.md`** | "Open every PR ready for review, never as a draft" — 鲁班 PR 永远 `draft: false` |

---

## 六、完整工作流

```
┌─ 用户/Sisyphus 派发任务 ──────────────┐
│ "实现重试客户端，开 PR 不要合并"        │
└───────────────┬───────────────────────┘
                ▼
┌─ 鲁班编码（多终端感知）──────────────┐
│ 1. 读 programming 原则                 │
│ 2. claim 文件归属（sessions.js）       │
│ 3. 实现代码                            │
│ 4. 加载 review-work skill 自审         │
└───────────────┬───────────────────────┘
                ▼
┌─ Commit 决策 ─────────────────────────┐
│ git add <own-files> → git diff --stat │
│ ┌─ 实质变更 → git commit --only        │
│ └─ EOL 噪声 → 跳过，静默退出           │
└───────────────┬───────────────────────┘
                ▼
┌─ 推分支 + 开 PR（自主决策）──────────┐
│ git push -u origin auto/...            │
│ gh pr create --base <session-branch>   │
│ 触发条件：验收标准/自审/用户信号/空闲  │
└───────────────┬───────────────────────┘
                ▼
┌─ 通知判官 ────────────────────────────┐
│ fleet-panguan 做 SHA 绑定回执验证        │
│ ┌─ PASS → 报告人类，等待合并           │
│ └─ FAIL → 鲁班修复，重新提交           │
└───────────────────────────────────────┘
```

---

## 七、权限边界

| 权限 | 值 | 说明 |
|---|---|---|
| `can_open_pr` | ✅ true | 鲁班可以自主开 PR |
| `can_merge` | ❌ false | **永远禁止** — 合并是人类决策 |
| `can_publish` | ❌ false | 禁止对外发布 |
| `can_write_prod_data` | ❌ false | 禁止写生产数据 |
| `can_edit_constraint_plane` | ❌ false | 禁止改约束平面 |

**关键设计**：鲁班能开 PR 但不能合并。这确保了"作者 ≠ 判官 ≠ 合并者"的三权分立。

---

## 八、技术实现

### 7.1 人设 Prompt 构建

鲁班的 prompt 由 `fleet/agents.js` 的 `buildFleetAgents()` 生成，包含：

1. `fleet.yaml` 中的人设（名字、权限、预算、自主度）
2. pstack `worker.md` 规则（所有 Fleet 角色共享）
3. 角色专属 skill 指引（`ROLE_SKILLS.luban`）
4. 协作指南（洞察→工程→判官）
5. **多终端感知 + 自主 PR 决策工作流说明**（v3 新增）

### 7.2 自动监测机制（v3）

`src/index.js` 的 `event` hook 在 `session.idle` 事件时自动触发鲁班 PR 监测：

```javascript
event: async ({ event }) => {
  if (event.type === "session.idle") {
    // ... loop.tick ...
    // Luban PR monitor:
    const registry = new SessionRegistry();
    const session = registry.list().find(m => m.session_id === sessionID && m.status === "active");
    if (session && session.files && session.files.length > 0) {
      const uncommitted = execSync(`git status --porcelain -- ${session.files}`, { cwd: dir });
      if (!uncommitted) {
        // All own files committed — dispatch luban to evaluate PR readiness
        await client.session.promptAsync({ path: { id: sessionID }, body: { parts: [{ type: "text", text: "[鲁班自动监测] 你的文件已全部提交。请评估是否满足 PR 条件（验收标准/自审通过/背压门）。如果满足，开 PR。" }] } });
      }
    }
  }
}
```

### 7.3 派发表元数据

鲁班的派发表元数据在 `fleet/metadata.js`：

```javascript
"fleet-luban": {
  category: "quick",
  cost: "CHEAP",
  keyTrigger: "工程交付/代码落地/开PR/git commit/提交代码/多终端提交 → fleet-luban（任何涉及代码的任务默认由鲁班接手交付，鲁班自主决策 PR 时机）",
  triggers: [
    { domain: "工程交付", trigger: "代码实现、落地、编码、写代码、完成开发、功能做完了、可以提交了" },
    { domain: "代码重构", trigger: "重构、提取模块、拆分文件、代码整理" },
    { domain: "Git 与 PR", trigger: "git commit、开 PR、提交代码、推分支、gh pr create、原子提交" },
    { domain: "多终端提交", trigger: "多终端并行开发、跨终端文件归属、脏文件处理、并行终端提交、其他终端的文件" },
    { domain: "接手交付", trigger: "其他 agent 编码完成后接手 commit+PR、poteto-agent 完成后接手、Fleet 角色交付" },
    { domain: "自主 PR", trigger: "验收标准满足自动开 PR、编码完成自动开 PR、自审通过自动开 PR、会话空闲自动开 PR" },
  ],
  useWhen: ["任何涉及代码的任务", "功能开发完成", "编码完成", "开 PR", "git commit", "提交代码", "多终端并行开发后的提交", "跨终端文件归属", "脏文件清理提交", "接手其他 agent 的交付", "验收标准满足自动开 PR", "编码完成自动开 PR"],
  avoidWhen: ["纯架构设计（无代码）", "纯技术选型（无代码）", "合并 PR（人类决策）"],
}
```

### 7.3 排班变更

| 变更 | v1 | v2 | 原因 |
|---|---|---|---|
| `activation` | rotating | **standing** | 鲁班是工程交付核心，需要常驻可用 |
| `cadence` | [C1, C2] | **[C1, C2, C3]** | 增加 C3（定时巡检），确保 PR 及时处理 |
| `tingtingyuli` | standing | **on-demand** | 常驻名额上限 4，亭亭玉立改为按需 |

---

## 九、变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1 | 2026-12-08 | 初始：rotating 工程执行者，仅编码/重构 |
| v2 | 2026-12-08 | **standing + Git/PR 自主闭环**：噪声过滤、原子提交、PR 即验证、判官联动 |
| v3 | 2026-12-08 | **多终端调度 + 自主 PR 决策**：sessions.js 注册表、pathspec commit、4 种自主 PR 触发、session.idle 自动监测 |

---

## 十、Bug 修复记录（Issue #1）

**问题**：鲁班从未自动 commit/PR。

**根因**：`src/index.js` 的 `tool.execute.before` hook 中，`potetoAgentNames` 只包含 `poteto-agent` 和 `pstack-agent-*`，**不包含 `fleet-*` agent**。当 Sisyphus 派发 `fleet-luban` 时，hook 在第 180 行直接 return，不注入 worker.md 规则和 skill 路径。

**修复**（commit `4a681dd`）：
1. `potetoAgentNames` 加入所有 `fleet-*` agent
2. Delegation table 注入文本强化："优先派发 Fleet 角色（而非 poteto-agent）"
3. 增加明确提示："鲁班（fleet-luban）拥有 git commit + 开 PR 的自主权"

**验证**：
- `tool.execute.before` 现在为 `fleet-luban` 注入 worker.md ✅
- Delegation table 显示 luban 的 Git/PR 触发条件 ✅
- `npm run verify` 全部通过 ✅

**Issue**: https://github.com/shuxiaoer/nq.fleet/issues/1

---

## 相关文档

- [Luban](./Luban) — 鲁班角色人设 v2
- [Architecture](./Architecture) — 三系统融合架构
- [Community-Strategy](./Community-Strategy) — 社区影响力策略
- [pstack opening-a-pr](https://github.com/shuxiaoer/nq.fleet/blob/main/skills/poteto-mode/playbooks/opening-a-pr.md) — PR 模板真源
- [pstack worker.md](https://github.com/shuxiaoer/nq.fleet/blob/main/skills/poteto-mode/worker.md) — worker 规则真源
