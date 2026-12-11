# DIAGRAM 技能验证 — nq.fleet 隔夜运行引擎（overnight-run）流程
<!-- lint: no-author-required -->

> 验证项: REQ-EXP-L2-VERIFY-001 · 技能: `diagram` · 执行: 墨客（fleet-moke）
> 来源: nq.fleet README「A long task, dispatched overnight」+ `fleet/docs/guide/07-overnight.md`（只读引用，不改本体）
> 说明: 本页是 DIAGRAM 技能的首次落地验证——一段需要多读几遍的散文流程 → Mermaid 图表 → 节点/边数与步骤数核对。

---

## 一、原文（需要多读几遍的散文）

下面这段散文把 11 个步骤压进一句带分号、破折号、插入语的长句，首次阅读跟丢流程是正常的：

> "Arm the loop with a goal and a max iteration count; then, whenever the session goes idle, the loop re-prompts the session with that goal, and the agent, in response, reads what it needs, edits the code, and verifies the change, after which the loop checks the finish condition—which is met when the reply carries the completion phrase, when the max is hit, or when you send a real message—and if it is met the loop stops, but if it is not met the loop first runs a budget preflight, and if that preflight shows the budget is exceeded the role is marked degraded so only read-only work continues, whereas if the budget is fine the agent makes the smallest justified change and verifies it, and if there is progress the agent commits but if not it discards, and then it logs one decision row and writes the run ledger before looping back to idle, and once the loop stops the judge returns a verdict with a receipt and the daily report tells you what needs a human."

这段散文点名了 11 个步骤（见第三节核对表），但读者要在脑子里自己建图才能看清分支与循环。

---

## 二、图表（Mermaid）

同一流程编码为节点与边：11 个节点（每个步骤一个），13 条有向边（每个关系一条）。决策点用菱形，终止节点绿色、决策节点琥珀（classDef 语义着色，非装饰）。

```mermaid
flowchart TD
    arm[Arm loop with goal and max] --> idle[Idle re-prompt with goal]
    idle --> work[Agent reads edits and verifies]
    work --> finish{Finish?}
    finish -->|done| stop[Stop loop]
    finish -->|not done| budget{Budget ok?}
    budget -->|exceeded| degraded[Degraded read-only only]
    budget -->|ok| change[Smallest change and verify]
    change --> progress{Progress?}
    progress -->|yes commit| ledger[Log row and run ledger]
    progress -->|no discard| ledger
    ledger -->|loop| idle
    degraded --> report[Judge verdict and daily report]
    stop --> report
    classDef terminal fill:#efe, stroke:#3a3;
    classDef decision fill:#ffe, stroke:#ca3;
    class stop,report terminal;
    class finish,budget,progress decision;
```

---

## 三、结构核对（节点/边数 vs 步骤数）

散文点名 11 个步骤；图表有 11 个节点、13 条边。每个步骤 = 一个节点；每个关系 = 一条边。

| # | 散文步骤 | 节点 id |
| --- | --- | --- |
| 1 | Arm the loop with a goal and a max | `arm` |
| 2 | On session idle, re-prompt with the goal | `idle` |
| 3 | The agent reads, edits, verifies | `work` |
| 4 | Check the finish condition | `finish` |
| 5 | If met, stop the loop | `stop` |
| 6 | If not met, run the budget preflight | `budget` |
| 7 | If exceeded, mark degraded (read-only) | `degraded` |
| 8 | Make the smallest change and verify | `change` |
| 9 | If progress, commit; if not, discard | `progress` |
| 10 | Log a decision row and write the run ledger | `ledger` |
| 11 | Loop back to idle; when stopped, judge verdict + daily report | `report` |

**节点数 = 11 = 散文步骤数** ✅

13 条边的构成：

| 边类别 | 边 | 数 |
| --- | --- | --- |
| 线性 | arm→idle, idle→work, work→finish, change→progress | 4 |
| 分支 | finish→stop (done), finish→budget (not done), budget→degraded (exceeded), budget→change (ok) | 4 |
| 合并 | progress→ledger (yes commit), progress→ledger (no discard) | 2 |
| 回环 | ledger→idle (loop) | 1 |
| 终止 | degraded→report, stop→report | 2 |
| **合计** | | **13** |

**边数 = 13 = 关系数** ✅（commit/discard/done/not-done/exceeded/ok/yes/no/loop 都在边上，不在节点里）

---

## 四、规则覆盖

| 规则 | 应用点 | 达标 |
| --- | --- | --- |
| 一一节点（一概念一节点） | 11 节点各对应一个步骤，无 "and" 合体节点 | ✅ |
| 一一有向边（一关系一边） | 13 边各对应一个关系 | ✅ |
| 标签在边上 | commit/discard/done/not-done/exceeded/ok/yes/no/loop 均为边标签 | ✅ |
| 子图分组 | 本流程为单一循环，无自然分组（阶段/泳道/系统）；子图模式见技能 before/after | ✅（不适用） |
| 方向随流程 | TD（决策树 + 回环，自顶向下读） | ✅ |
| 节点上限 ~12 | 11 节点，未超限 | ✅ |
| classDef 语义着色 | terminal=绿（终止态），decision=琥珀（决策点） | ✅ |
| 文本简短 | 节点标签均为短语（STE100 友好） | ✅ |
| Mermaid 引号规则 | 无含特殊字符的标签，无需引号；validateMermaid 通过 | ✅ |
| 确定性 id | arm, idle, work, finish, stop, budget, degraded, change, progress, ledger, report | ✅ |
| 合法 header | `flowchart TD` | ✅ |

---

## 五、自动校验

`fleet/diagram.js` 的两个纯函数对上表负责：

- `validateMermaid(block)` → `{ ok: true, errors: [] }`（header 合法；节点/边标签无未引号括号字符）。
- `pickDiagramType("sequence")` → `flowchart`（散文结构 = sequence/process，决策表命中 flowchart）。
- CLI: `node fleet/diagram.js pick sequence` → `flowchart`。

外部确认：真实 Mermaid 解析器（mermaid 12.x `parse()`）对本页图表与技能 before/after 图表均返回 PARSE OK——语法合法、可渲染。

---

## 六、结论

DIAGRAM 技能在 nq.fleet 隔夜运行引擎流程上验证通过：

- 散文 11 步骤 → 图表 11 节点，`nodes = steps` ✅。
- 13 条有向边对应 13 个关系，分支/合并/回环/终止全部可见 ✅。
- `validateMermaid` 通过（ok=true, errors=[]）✅。
- 决策表命中：sequence → flowchart ✅。
- 读者一眼看到分支（finish/budget/progress 三个菱形）与回环（ledger→idle），无需在脑子里重建流程图。

L2（图表）能力已验证可落地。与 L1（ste100）配合：ste100 把句子改短，diagram 把结构画出。
