# Wiki: 鲁班自动 Commit/PR 原理

> 本文档解释鲁班（fleet-luban）v2 人设的 Git/PR 自主闭环原理：什么时候触发、如何决策、算法逻辑是什么。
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

鲁班不是"写完就 commit"。它的 commit 决策算法：

```
算法：鲁班 Commit 决策
输入：任务完成状态 + 变更集
输出：commit / skip commit

步骤：
1. 编码完成后，执行 git add -A 暂存变更
2. 执行 git diff --cached --stat 查看变更摘要
3. 判断变更类型：
   a. 实质变更（代码逻辑/结构变化）→ 进入 commit 流程
   b. 仅行尾归一化噪声（EOL-only）→ 跳过 commit，静默退出
   c. 空变更（无文件变化）→ 跳过 commit，静默退出
4. 如果判定为实质变更：
   a. 加载 git-master skill，按原子提交原则拆分
   b. 每个 commit 格式：type(scope): subject
   c. commit body 含 Why/What changed/Scope/Tradeoffs/Verification 六节
```

### 2.4 自主判断：鲁班什么时候决定开 PR？

```
算法：鲁班 PR 决策
输入：commit 完成 + 分支状态
输出：开 PR / 暂缓

步骤：
1. 确认所有 commit 已落地（git log 检查）
2. 推分支：git push -u origin auto/<task-slug>-<YYYYMMDD-HHMM>
3. 执行 gh pr create --base main --head <branch>
   a. title: type(scope): subject
   b. body: Why/What changed/Scope/Tradeoffs/Blast Radius/Verification（空节省略）
   c. draft: false（ready for review）
4. PR 开好后，自动通知 fleet-panguan（判官）做回执验证
5. 等待判官 PASS → 报告给人类 → 人类决定合并
```

---

## 三、算法原理：为什么这样设计？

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

## 四、与 pstack 现有模式的对齐

鲁班的 Git/PR 流程对齐 pstack 的三个核心 playbook：

| Playbook | 鲁班对齐点 |
|---|---|
| **`opening-a-pr.md`** | PR title 格式 `type(scope): subject`；body 六节模板（Why/What/Scope/Tradeoffs/Blast Radius/Verification）；`draft: false` |
| **`bug-fix.md`** | "Stage the commits so the failing repro lands before the fix" — 鲁班的原子提交确保测试先于修复 |
| **`feature.md`** | "Rebase into small, ordered commits" — 鲁班的 git-master 原子提交原则 |
| **`worker.md`** | "Open every PR ready for review, never as a draft" — 鲁班 PR 永远 `draft: false` |

---

## 五、完整工作流

```
┌─ 用户/Sisyphus 派发任务 ──────────────┐
│ "实现重试客户端，开 PR 不要合并"        │
└───────────────┬───────────────────────┘
                ▼
┌─ 鲁班编码 ────────────────────────────┐
│ 1. 读 programming 原则                 │
│ 2. 实现代码                            │
│ 3. 加载 review-work skill 自审         │
└───────────────┬───────────────────────┘
                ▼
┌─ Commit 决策 ─────────────────────────┐
│ git add -A → git diff --cached --stat │
│ ┌─ 实质变更 → 原子提交                  │
│ └─ EOL 噪声 → 跳过，静默退出           │
└───────────────┬───────────────────────┘
                ▼
┌─ 推分支 + 开 PR ──────────────────────┐
│ git push -u origin auto/...            │
│ gh pr create --base main --draft false │
└───────────────┬───────────────────────┘
                ▼
┌─ 通知判官 ────────────────────────────┐
│ fleet-panguan 做 SHA 绑定回执验证        │
│ ┌─ PASS → 报告人类，等待合并           │
│ └─ FAIL → 鲁班修复，重新提交           │
└───────────────────────────────────────┘
```

---

## 六、权限边界

| 权限 | 值 | 说明 |
|---|---|---|
| `can_open_pr` | ✅ true | 鲁班可以自主开 PR |
| `can_merge` | ❌ false | **永远禁止** — 合并是人类决策 |
| `can_publish` | ❌ false | 禁止对外发布 |
| `can_write_prod_data` | ❌ false | 禁止写生产数据 |
| `can_edit_constraint_plane` | ❌ false | 禁止改约束平面 |

**关键设计**：鲁班能开 PR 但不能合并。这确保了"作者 ≠ 判官 ≠ 合并者"的三权分立。

---

## 七、技术实现

### 7.1 人设 Prompt 构建

鲁班的 prompt 由 `fleet/agents.js` 的 `buildFleetRolePrompt()` 生成，包含：

1. `fleet.yaml` 中的人设（名字、权限、预算、自主度）
2. pstack `worker.md` 规则（所有 Fleet 角色共享）
3. 角色专属 skill 指引（`ROLE_SKILLS.luban`）
4. 协作指南（洞察→工程→判官）
5. **Git/PR 自主工作流说明**（v2 新增）

### 7.2 派发表元数据

鲁班的派发表元数据在 `fleet/metadata.js`：

```javascript
"fleet-luban": {
  category: "quick",
  cost: "CHEAP",
  keyTrigger: "工程实现/代码重构/模块拆分/写代码/落地实现/开PR/git commit → fleet-luban",
  triggers: [
    { domain: "工程实现", trigger: "代码实现、重构、模块拆分、写代码、落地实现、编码" },
    { domain: "代码重构", trigger: "重构这个函数、提取模块、拆分文件、代码整理" },
    { domain: "Git 与 PR", trigger: "git commit、开 PR、提交代码、推分支、原子提交、gh pr create、PR 模板" },
  ],
  useWhen: ["工程实现", "代码重构", "模块拆分", "落地编码", "开 PR", "git commit", "提交代码"],
  avoidWhen: ["架构设计", "技术选型", "合并 PR（人类决策）"],
}
```

### 7.3 排班变更

| 变更 | v1 | v2 | 原因 |
|---|---|---|---|
| `activation` | rotating | **standing** | 鲁班是工程交付核心，需要常驻可用 |
| `cadence` | [C1, C2] | **[C1, C2, C3]** | 增加 C3（定时巡检），确保 PR 及时处理 |
| `tingtingyuli` | standing | **on-demand** | 常驻名额上限 4，亭亭玉立改为按需 |

---

## 八、变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1 | 2026-12-08 | 初始：rotating 工程执行者，仅编码/重构 |
| v2 | 2026-12-08 | **standing + Git/PR 自主闭环**：噪声过滤、原子提交、PR 即验证、判官联动 |

---

## 九、Bug 修复记录（Issue #1）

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
