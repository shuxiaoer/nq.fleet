# PRD — ai-explanation-levels（Karpathy 四级 AI 讲解能力）
<!-- lint: no-author-required -->

> 版本: v1.0 | 日期: 2026-12-11 | 状态: **提案（OpenSpec change `ai-explanation-levels`）**
> 作者: 寕缺（fleet-ningque，CTO）· 董事长 决策
> 规格: `openspec/changes/ai-explanation-levels/specs/ai-explanation-levels/spec.md`
> 任务: `openspec/changes/ai-explanation-levels/tasks.md`

---

## 1. 摘要与背景

### 摘要

把 Andrej Karpathy 使用 AI 的思路沉淀为 nq.fleet 编队的**四级讲解能力**：文字（ASD-STE100）→ 图表 → HTML → 视频。四级是同一种内容的不同讲解形态，写文档和做营销都用得上。本 PRD 要求把四级能力升级为编队必备技能，并先落地第 1 级（STE100）作为验证。

### 背景

Karpathy 用 AI 讲解内容分四级，逐级加深：

| 级别 | 形态 | 讲解方式 | 编队归属 |
|---|---|---|---|
| **L1 文字** | 纯文本 | ASD-STE100 简化技术英语：一句只说一件事；操作句 ≤ 20 词；主动语态；一词一义。做不到 100% 时达到 80% 即可 | 墨客（fleet-moke）及所有文字处理角色 |
| **L2 图表** | 图 | 需要读好几遍的流程画成图，结构一眼看清 | 墨客 / 寕缺 / 鲁班 |
| **L3 HTML** | 可交互网页 | 直接输出漂亮、可交互的 HTML（漂亮用画师新学的 UX/Stitch 技能） | 画师（fleet-huashi）+ 亭亭玉立 |
| **L4 视频** | 解说视频 | 为任何话题量身定做解说视频；3BlueBrown 风格动画 + ElevenLabs 配音，嵌进公众号正文 | CMO（亭亭玉立 fleet-tingtingyuli）+ 墨客 |

**为什么现在做**：nq.fleet 是「一人公司」的方法沉淀。讲解能力是内容生产的核心手艺——文档、洞察报告、公众号文章最终都要讲给读者听。Karpathy 四级给了清晰的能力阶梯，且第 1 级（STE100）是零依赖、纯规则的，可以立刻落地并验证。

### 关键事实（可复核）

| # | 事实 | 物证 |
|---|---|---|
| 1 | STE100 = Aerospace Simplified Technical English，一套写作规则规范 | 公开规范（ASD-STE100，Aerospace Specification） |
| 2 | nq.fleet 技能分两层：pstack vendor（上游快照，never edit）+ fleet（自研） | `AGENTS.md`「vendor/pstack 是上游快照：never edit」；`scripts/build.mjs` 头注 |
| 3 | pstack 技能由 build 从 `vendor/pstack/skills/` 生成；加技能到 vendor 会被下次 refresh 覆盖 | `scripts/vendor.mjs` 重新拉上游；`scripts/build.mjs` 只 walk vendor |
| 4 | 墨客已有 `deai` 人设块（去 AI 味、说人话、句子短） | `fleet/agents.js` ROLE_SKILLS.moke.deai |
| 5 | 画师已有 Stitch DESIGN.md 方法论（设计系统先行） | `fleet/agents.js` ROLE_SKILLS.huashi.methodology |
| 6 | CMO 推广是 Program（9 篇系列、三端同源、数据追踪） | `fleet/docs/ops/cmo-program.md` |
| 7 | 公众号文章当前是 Markdown，正文嵌视频需 HTML | `fleet/docs/公众号/`、`fleet/docs/ops/` |

---

## 2. 目标与范围边界

### 目标（in scope）

1. **能力沉淀**：把 L1–L4 四级讲解能力写成编队技能（SKILL.md）+ 角色人设块，让对应角色会用。
2. **L1 先落地**：STE100 作为第一个 nq.fleet 原生技能，墨客加载它，改写一份 Palantir 洞察报告片段作为验证。
3. **技能归属决策**：明确 STE100 不放进 pstack vendor，而是 nq.fleet 原生技能（`fleet/skills/`）。
4. **四级可扩展**：L2/L3/L4 完成规格与任务分解，按波次落地。

### 非目标（out of scope，本变更不做）

- 不改 pstack vendor（`vendor/pstack/` 保持上游快照）。
- 不重写 ontonexus 仓的 Palantir 报告本体（那是另一个仓的资产）；验证产物留在 nq.fleet 内。
- 不引入新的商业视频服务账号（ElevenLabs key 由董事长自备，属 human-only）。
- 不改治理引擎（registry/权限/预算/判官）的确定性函数。

### 边界原则

- **技能 vs 人设**：可复用的方法论 → SKILL.md（技能）；角色专属的应用方式 → 人设块（`fleet/agents.js`）。STE100 两者都要：技能是规则本身，人设块告诉墨客何时用、怎么用。
- **原生技能不进 pstack**：pstack vendor 是上游 verbatim 快照，加技能会被 refresh 覆盖且与上游冲突。nq.fleet 原生技能放 `fleet/skills/`，由插件加载。
- **不臆造**：STE100 规则、Karpathy 四级、画师 UX 技能、CMO Program 均以已存在的事实为源，不编造新事实。

---

## 3. 关键场景

### 场景 A（L1 验证）：墨客用 STE100 改写 Palantir 洞察片段
- **GIVEN** 墨客加载 `ste100` 技能，拿到一段 Palantir 洞察报告的散文段落
- **WHEN** 墨客按 STE100 规则改写
- **THEN** 产出：一句一件事、操作句 ≤ 20 词、主动语态、一词一义的版本；事实（数字/引文/✅⚠️ 标注）零漂移

### 场景 B（L2）：流程 → 图
- **GIVEN** 一段需要读好几遍的流程描述
- **WHEN** 用图表技能
- **THEN** 产出 Mermaid/结构图，结构一眼看清

### 场景 C（L3）：HTML 可交互讲解
- **GIVEN** 一个需要讲解的话题
- **WHEN** 用 HTML 技能 + 画师 UX 令牌
- **THEN** 产出漂亮、可交互的单页 HTML

### 场景 D（L4）：公众号文章嵌解说视频
- **GIVEN** 一篇公众号文章
- **WHEN** CMO 用视频技能（3BlueBrown 风格 + ElevenLabs 配音）
- **THEN** 产出解说视频，嵌进正文

---

## 4. 功能需求（FR）

| ID | 需求 | 级别 | 归属 |
|---|---|---|---|
| **REQ-EXP-STE100-001** | 新增 nq.fleet 原生技能 `ste100`（`fleet/skills/ste100/SKILL.md`），规则：一句一件事 / 操作句 ≤ 20 词 / 主动语态 / 一词一义 / 做不到 100% 时 ≥ 80% | P0 | 技能 |
| **REQ-EXP-STE100-002** | 插件加载原生技能：`src/index.js` config hook 把 `fleet/skills` 加入 `cfg.skills.paths`，并把 `fleet/skills/*/SKILL.md` 注册为 slash 命令 | P0 | 插件 |
| **REQ-EXP-STE100-003** | 墨客人设块增加 STE100 应用指引，ROLE_SKILLS.moke 增加 `ste100` | P0 | 墨客 |
| **REQ-EXP-L1-VERIFY-001** | 用 STE100 改写一份 Palantir 洞察片段，产出验证产物（事实零漂移） | P0 | 墨客 |
| **REQ-EXP-DIAGRAM-001** | 图表技能：把多读流程画成图（Mermaid/结构图） | P1 | 墨客/寕缺/鲁班 |
| **REQ-EXP-HTML-001** | HTML 技能：输出可交互单页 HTML，复用画师 Stitch 令牌 | P1 | 画师/亭亭玉立 |
| **REQ-EXP-VIDEO-001** | 视频技能：3BlueBrown 风格动画 + ElevenLabs 配音，嵌进公众号正文 | P2 | CMO/墨客 |

---

## 5. 数据契约

### 5.1 原生技能清单（`fleet/skills/<name>/SKILL.md`）
```
{
  name: string            // 目录名 = 技能名 = 命令名
  description: string     // frontmatter，一句话
  license: "MIT"
  body: string            // 规则正文
}
```

### 5.2 插件注册（`src/index.js` config hook）
```
cfg.skills.paths += [<root>/fleet/skills]           // 技能可被 skill() 加载
cfg.command[name] = { description, template: "@<root>/fleet/skills/<name>/SKILL.md\n\n$ARGUMENTS" }  // slash 命令
```

### 5.3 STE100 改写产物（验证）
```
{
  source: string         // 原文段落（引用）
  rewrite: string        // STE100 改写后
  facts_preserved: bool  // 数字/引文/✅⚠️ 标注零漂移
  rule_coverage: number  // 达到的 STE100 规则比例（目标 ≥ 80%）
}
```

---

## 6. 技术风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| 原生技能未进 build → 命令数/check 漂移 | `npm run check` counts 断言失败 | 原生技能走插件注册，不进 `manifest.commands`（build 输出不变）；check 只验 build 产物，不受影响 |
| STE100 过度严苛导致改写生硬 | 可读性下降 | 规则带「≥80% 即可」的松弛；保留事实优先 |
| 改写事实漂移（数字/引文） | 洞察报告可信度崩 | 验证产物带 `facts_preserved` 断言；数字/引文/✅⚠️ 逐条核对 |
| 视频/ElevenLabs 依赖外部账号与渲染 | 本机跑不通 | 视频技能先出规格与脚本骨架，ElevenLabs key 与渲染属 human-only，试运行由董事长触发 |
| HTML 技能与宿主 UI 令牌冲突 | 视觉不一致 | 复用画师 Stitch 令牌体系，无宿主令牌时才新建 |

---

## 7. 里程碑（波次）

| 波次 | 交付 | 依赖 |
|---|---|---|
| **W1** | STE100 技能 + 插件加载 + 墨客人设 + Palantir 改写验证 | 无 |
| **W2** | 图表技能（L2） | W1 技能机制 |
| **W3** | HTML 技能（L3）+ 画师令牌复用 | W1 技能机制 |
| **W4** | 视频技能（L4）+ 公众号嵌入 + ElevenLabs 试运行 | W3 + human-only key |

> W1 是本 PRD 的立即落地项；W2–W4 在 `tasks.md` 分解，按波次推进。

---

## 8. 来源

- Karpathy 四级 AI 使用思路（董事长口述，本 PRD 规格化）
- ASD-STE100 规范（Aerospace Simplified Technical English）
- nq.fleet 技能架构：`AGENTS.md`、`scripts/build.mjs`、`scripts/vendor.mjs`
- 墨客人设：`fleet/agents.js`（deai 块）
- 画师方法论：`fleet/agents.js`（Stitch DESIGN.md）
- CMO Program：`fleet/docs/ops/cmo-program.md`
- Palantir 报告样本：ontonexus `docs/50-insights/palantir/aa-palantir-insight.md`（只读引用，不改本体）
