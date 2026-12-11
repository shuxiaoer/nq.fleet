# ai-explanation-levels — Delta Spec (ADDED)

> 变更: `ai-explanation-levels` · 版本: v1.0 · 状态: **待批准**
> 本文件是四级讲解能力的行为真源；`proposal.md` 说明为什么，`design.md` 说明怎么做。

## ADDED Requirements

### Requirement: REQ-EXP-NATIVE-SKILL-001 原生技能层（fleet/skills）
系统 SHALL 提供一套 nq.fleet 原生技能层，技能文件位于 `fleet/skills/<name>/SKILL.md`，与 pstack vendor（`vendor/pstack/`）分离。系统 MUST NOT 把原生技能写进 `vendor/pstack/`（上游 verbatim 快照，refresh 会覆盖）。系统 MUST NOT 把原生技能写进 deterministic build 产物（`skills/`、`manifest.json`），以保持 `npm run check` counts 门禁不变。

- **类型**: [RULE]
- **优先级**: P0
- **Input Schema**: `{ skill_dir: "fleet/skills/<name>", has_SKILL_md: bool }`
- **Output Schema**: `{ loadable: bool, command_registered: bool }`

#### Scenario: 原生技能可加载且可调用
- **GIVEN** `fleet/skills/ste100/SKILL.md` 存在，frontmatter 含 `name`/`description`
- **WHEN** 插件 config hook 运行
- **THEN** `cfg.skills.paths` 含 `<root>/fleet/skills`，`cfg.command["ste100"]` 存在，其 template 为 `@<root>/fleet/skills/ste100/SKILL.md\n\n$ARGUMENTS`

#### Scenario: 原生技能不污染 build 产物
- **GIVEN** 新增 `fleet/skills/ste100/SKILL.md`
- **WHEN** `npm run build` 与 `npm run check`
- **THEN** `manifest.json` 的 commands 仍为 build 产物（不含 `ste100`），check counts 门禁通过

---

### Requirement: REQ-EXP-STE100-001 STE100 技能规则
系统 SHALL 提供 `ste100` 技能，规则：一句只说一件事；操作句 ≤ 20 词（中文按语义等价短句）；主动语态；一词一义（一个词只表一个含义）；做不到 100% 时达到 ≥ 80% 即可。事实（数字、引文、✅⚠️ 标注）MUST 优先于规则。

- **类型**: [RULE]
- **优先级**: P0
- **Input Schema**: `{ text: string }`
- **Output Schema**: `{ rewrite: string, rule_coverage: number, facts_preserved: bool }`

#### Scenario: 改写后事实零漂移
- **GIVEN** 一段含数字与引文的洞察报告散文
- **WHEN** 用 ste100 技能改写
- **THEN** 数字、引文、✅⚠️ 标注逐条保留，`facts_preserved=true`

#### Scenario: 规则覆盖达标
- **GIVEN** 一段散文
- **WHEN** 用 ste100 技能改写
- **THEN** `rule_coverage ≥ 0.8`

---

### Requirement: REQ-EXP-STE100-002 墨客加载 STE100
墨客（fleet-moke）的 ROLE_SKILLS SHALL 包含 `ste100`，人设块 SHALL 说明"改写洞察报告/公众号/文档时先过 STE100"。

- **类型**: [RULE]
- **优先级**: P0
- **Input Schema**: `{ role_id: "moke" }`
- **Output Schema**: `{ skills: ["ste100", ...], persona_has_guidance: bool }`

#### Scenario: 墨客人设含 STE100 指引
- **GIVEN** `fleet/agents.js` ROLE_SKILLS.moke
- **WHEN** 构建墨客 prompt
- **THEN** prompt 含 `ste100` 推荐与"先过 STE100"的应用说明

---

### Requirement: REQ-EXP-L1-VERIFY-001 Palantir 片段改写验证
系统 SHALL 用 ste100 技能改写一份 Palantir 洞察报告片段，产出验证产物，证明事实零漂移且规则覆盖 ≥ 80%。验证产物留在 nq.fleet 内，MUST NOT 改写 ontonexus 仓的报告本体。

- **类型**: [RULE]
- **优先级**: P0
- **Input Schema**: `{ source_section: string }`
- **Output Schema**: `{ rewrite: string, facts_preserved: bool, rule_coverage: number }`

#### Scenario: 改写片段通过验证
- **GIVEN** Palantir 报告 §1.3「FDE 模型与创伤性发现」片段
- **WHEN** 用 ste100 改写
- **THEN** 引文（WIRED/Stratechery 原文）、✅⚠️ 标注、数字保留；规则覆盖 ≥ 80%

---

### Requirement: REQ-EXP-DIAGRAM-001 图表技能（L2）
系统 SHALL 提供图表技能，把需要读好几遍的流程画成图（Mermaid/结构图），使结构一眼看清。

- **类型**: [RULE]
- **优先级**: P1
- **Input Schema**: `{ flow_text: string }`
- **Output Schema**: `{ diagram: "mermaid|structure" }`

#### Scenario: 流程转图
- **GIVEN** 一段多步骤流程描述
- **WHEN** 用图表技能
- **THEN** 产出 Mermaid 流程图，节点与边与原文步骤一一对应

---

### Requirement: REQ-EXP-HTML-001 HTML 技能（L3）
系统 SHALL 提供 HTML 技能，输出漂亮、可交互的单页 HTML，复用画师 Stitch 设计令牌；无宿主令牌时才新建。

- **类型**: [RULE]
- **优先级**: P1
- **Input Schema**: `{ topic: string }`
- **Output Schema**: `{ html: string, uses_stitch_tokens: bool }`

#### Scenario: 话题转可交互 HTML
- **GIVEN** 一个讲解话题
- **WHEN** 用 HTML 技能
- **THEN** 产出单文件 HTML，含交互，视觉令牌来自画师 Stitch 体系

---

### Requirement: REQ-EXP-VIDEO-001 视频技能（L4）
系统 SHALL 提供视频技能，为话题生成解说视频（3BlueBrown 风格动画 + ElevenLabs 配音），并嵌进公众号正文。ElevenLabs key 与渲染属 human-only。

- **类型**: [RULE]
- **优先级**: P2
- **Input Schema**: `{ topic: string, elevenlabs_key?: string }`
- **Output Schema**: `{ video_path: string, script: string }`

#### Scenario: 公众号文章嵌解说视频
- **GIVEN** 一篇公众号文章 + 可用 ElevenLabs key
- **WHEN** 用视频技能
- **THEN** 产出解说视频文件与脚本，嵌入正文

---

## 跨需求不变量

- 四级技能 MUST 共享同一技能机制（`fleet/skills/<name>/SKILL.md` + 插件注册），不各造一套。
- 四级技能 MUST NOT 污染 pstack vendor 或 deterministic build 产物。
- 任何改写/生成产物 MUST 保持事实零漂移（数字、引文、✅⚠️ 标注）。
