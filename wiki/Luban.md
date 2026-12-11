# Wiki: 鲁班（fleet-luban）角色人设 v2

> 本文档记录鲁班角色的最新人设升级：从"rotating 工程执行者"进化为"standing 工程交付者 + Git/PR 自主闭环"。
> 由墨客（moke）和 CMO 协同撰写，面向中国开发者社区。
> 注：当前 `fleet.yaml` 中鲁班已升到 v3（多终端调度 + 自主 PR 决策），见 [Luban-PR-Principle](./Luban-PR-Principle)。

---

## 鲁班是谁？

鲁班（`fleet-luban`）是 nq.fleet AI 外星人编队的工程交付角色。

- **人设**：鲁班——春秋时期的工匠祖师，象征"心灵手巧、严丝合缝"的工程精神
- **激活方式**：standing（常驻，上限 4 个常驻角色之一）
- **自主度**：L2（可在边界内端到端执行任务，含开 PR）
- **日预算**：$1.00/天（3B tokens）
- **模型**：`pangu/Pangu_505B_ultra`
- **评分维度**：harness（工程交付质量）
- **人类所有者**：董事长

---

## v2 升级：Git/PR 自主闭环

### 为什么升级？

v1 的鲁班只负责"编码实现"，git commit 和 PR 需要用户手动操作。这违背了 Fleet 的初衷——**AI 编队应该自主完成从编码到交付的完整闭环**。

v2 赋予鲁班完整的 Git/PR 自主权：

| 能力 | v1 | v2 |
|---|---|---|
| 编码实现 | ✅ | ✅ |
| 代码重构 | ✅ | ✅ |
| git commit | ❌ 需手动 | ✅ 自主原子提交 |
| 推分支 | ❌ 需手动 | ✅ 自主 |
| 开 PR | ❌ 需手动 | ✅ 自主（`can_open_pr: true`） |
| 通知判官验证 | ❌ | ✅ 自动 |
| 合并 PR | ❌ | ❌ 永远禁止（人类决策） |

### 鲁班的 Git/PR 工作流

```
编码完成
  ↓
git add -A → git diff --cached --stat（确认实质变更）
  ↓
git commit -m "type(scope): subject"（原子提交，body 含 Why/What/Scope/Tradeoffs/Verification）
  ↓
git push -u origin auto/<task-slug>-<YYYYMMDD-HHMM>
  ↓
gh pr create --base main --head <branch> --title <title> --body <模板>
  ↓
通知 fleet-panguan（判官）做回执验证
  ↓
等待判官 PASS → 人类决定合并
```

### 权限边界

| 权限 | 值 | 说明 |
|---|---|---|
| `can_open_pr` | ✅ true | 鲁班可以自主开 PR |
| `can_merge` | ❌ false | 永远禁止——合并是人类决策 |
| `can_publish` | ❌ false | 禁止对外发布 |
| `can_write_prod_data` | ❌ false | 禁止写生产数据 |
| `can_edit_constraint_plane` | ❌ false | 禁止改约束平面 |

---

## 推荐 Skill

鲁班加载以下 pstack skills：

| Skill | 用途 |
|---|---|
| `programming` | 编码前读语言实践原则 |
| `refactor` | 重构分解步骤 |
| `git-master` | 原子提交、rebase、blame |
| `blast-radius` | 变更影响面分析 |
| `review-work` | 开 PR 前自审（7 项清单） |

---

## 协作关系

```
猫头鹰（洞察）→ 鲁班（工程）→ 判官（验证）
寕缺（架构）→ 鲁班（工程）→ 判官（验证）
鲁班（PR）→ 啄木鸟（仓库审查）
```

- 猫头鹰发现的问题 → 鲁班修复
- 寕缺的架构决策 → 鲁班实现
- 鲁班开 PR → 判官做 SHA 绑定回执验证
- 鲁班的 PR → 啄木鸟可做仓库卫生审查

---

## 触发条件

当你的任务包含以下关键词时，Sisyphus 会派发鲁班：

- **工程实现**：写代码、编码、落地实现、模块拆分、代码实现
- **代码重构**：重构、提取模块、拆分文件、代码整理
- **Git 与 PR**：git commit、开 PR、提交代码、推分支、gh pr create

---

## 技术细节

### 人设 Prompt 构建

鲁班的 prompt 由 `fleet/agents.js` 的 `buildFleetRolePrompt()` 生成：

1. `fleet.yaml` 中的人设（名字、权限、预算、自主度）
2. pstack `worker.md` 规则（所有 Fleet 角色共享）
3. 角色专属 skill 指引（`ROLE_SKILLS.luban`）
4. 协作指南（洞察→工程→判官）
5. Git/PR 自主工作流说明

### 元数据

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
  ...
}
```

---

## 变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1 | 2026-12-08 | 初始版本：rotating 工程执行者，编码/重构 |
| v2 | 2026-12-08 | 升级为 standing；新增 Git/PR 自主闭环；新增 git-master/review-work skill；排班 cadence 增加 C3 |

---

## 相关文档

- [Fleet 架构](./Architecture) — 三系统融合架构
- [社区策略](./Community-Strategy) — 90 天影响力计划
- [鲁班自动 Commit/PR 原理](./Luban-PR-Principle) — v3 多终端调度与自主 PR 决策
- [CONTRIBUTING.md](https://github.com/shuxiaoer/nq.fleet/blob/main/CONTRIBUTING.md) — 如何贡献新 Fleet 角色
- [fleet.yaml](https://github.com/shuxiaoer/nq.fleet/blob/main/fleet.yaml) — 角色注册表（唯一真源）
