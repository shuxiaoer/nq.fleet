# Proposal: ai-explanation-levels — Karpathy 四级 AI 讲解能力

> 变更: `ai-explanation-levels` · 版本: v1.0 · 日期: 2026-12-11 · 状态: **待批准**
> 关联 PRD: `fleet/docs/prd/ai-explanation-levels.md`
> 关联需求: 董事长 2026-12-11 指令（Karpathy 四级讲解能力沉淀）

## 摘要与背景

**为什么现在做**：讲解能力是 nq.fleet「一人公司」方法的核心手艺——文档、洞察报告、公众号文章最终都要讲给读者听。Andrej Karpathy 使用 AI 讲解内容分四级，逐级加深，给了清晰的能力阶梯：

| 级别 | 形态 | 讲解方式 | 编队归属 |
|---|---|---|---|
| **L1 文字** | 纯文本 | ASD-STE100：一句一件事 / 操作句 ≤ 20 词 / 主动语态 / 一词一义（≥80% 即可） | 墨客 + 文字角色 |
| **L2 图表** | 图 | 多读流程画成图，结构一眼看清 | 墨客 / 寕缺 / 鲁班 |
| **L3 HTML** | 可交互网页 | 输出漂亮可交互 HTML（画师 UX/Stitch 技能） | 画师 + 亭亭玉立 |
| **L4 视频** | 解说视频 | 3BlueBrown 风格 + ElevenLabs 配音，嵌进公众号正文 | CMO + 墨客 |

四级是同一种内容的不同讲解形态，写文档和做营销都用得上，是编队未来必备技能。

**目标与范围边界**：
- in：把四级能力沉淀为编队技能 + 人设块；L1（STE100）先落地并验证；明确技能归属决策。
- out：不改 pstack vendor；不重写 ontonexus 的 Palantir 报告本体；不引入商业视频服务账号（human-only）；不改治理引擎。

## 技术风险与应对

| 风险 | 应对 |
|---|---|
| 原生技能未进 build → counts 漂移 | 原生技能走插件注册（`cfg.skills.paths` + `cfg.command`），不进 `manifest.commands`，build 产物不变 |
| STE100 过度严苛 | 规则带「≥80% 即可」松弛；事实优先 |
| 改写事实漂移 | 验证产物带 `facts_preserved` 断言 |
| 视频依赖外部账号/渲染 | 先出规格与脚本骨架，ElevenLabs key 与渲染属 human-only |

## 变更内容

1. **新增 nq.fleet 原生技能层** `fleet/skills/<name>/SKILL.md`，由插件加载（不进 pstack vendor）。
2. **L1 STE100 技能** + 墨客人设块 + 插件加载 + Palantir 片段改写验证。
3. **L2/L3/L4** 规格与任务分解，按波次推进（见 `tasks.md`）。

## 批准与否决的判据

- 批准：`ste100` 技能可被 `skill()` 加载、可作为 slash 命令调用；墨客改写产物事实零漂移、规则覆盖 ≥ 80%；`npm run check` + `npm test` 绿。
- 否决：原生技能污染 pstack vendor；build/check 因 counts 漂移变红；改写事实漂移。
