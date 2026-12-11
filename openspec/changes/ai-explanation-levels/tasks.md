# Tasks: ai-explanation-levels

> 变更: `ai-explanation-levels` · 版本: v1.0 · 日期: 2026-12-11
> 变更: `ai-explanation-levels` · 版本: v1.1 · 日期: 2026-12-11
> 规格: `specs/ai-explanation-levels/spec.md` · 设计: `design.md` · PRD: `fleet/docs/prd/ai-explanation-levels.md`
> 原则：**先落地 L1 验证机制，再按波次扩 L2/L3/L4。** 每个任务都能独立验证。

## 1. W1 · 原生技能层 + STE100（L1）

- [ ] 1.1 新增 `src/fleetSkills.js`：`buildFleetSkillsCommands(root)` 遍历 `fleet/skills/*/SKILL.md`，用 `splitFrontmatter` 解析 name/description，生成 `{ description, template: "@<root>/fleet/skills/<name>/SKILL.md\n\n$ARGUMENTS" }`（REQ-EXP-NATIVE-SKILL-001）
- [ ] 1.2 改 `src/index.js` config hook：`paths.add(join(root, "fleet", "skills"))`；把 `buildFleetSkillsCommands(root)` 结果并入 `cfg.command`（同名不覆盖用户命令）（REQ-EXP-NATIVE-SKILL-001）
- [ ] 1.3 新增 `fleet/skills/ste100/SKILL.md`：STE100 规则（一句一件事 / 操作句 ≤ 20 词 / 主动语态 / 一词一义 / ≥80% 松弛）+ 正反例（REQ-EXP-STE100-001）
- [ ] 1.4 改 `fleet/agents.js`：`ROLE_SKILLS.moke.primary` 加 `ste100`；moke 人设块加"改写洞察报告/公众号/文档先过 STE100"指引（REQ-EXP-STE100-002）
- [ ] 1.5 新增 `test/fleet-skills.test.mjs`：`buildFleetSkillsCommands` 解析 `fleet/skills/ste100/SKILL.md` 返回正确命令；路径并入 config（REQ-EXP-NATIVE-SKILL-001）
- [ ] 1.6 用 ste100 改写 Palantir 报告 §1.3 片段 → `fleet/docs/trials/ste100-palantir-rewrite.md`（原文 + 改写 + facts_preserved + rule_coverage）（REQ-EXP-L1-VERIFY-001）
- [ ] 1.7 `npm run build` + `npm run check` + `npm test` 绿；确认 `manifest.json` commands 不含 `ste100`（build 产物不变）

## 2. W2 · 图表技能（L2）

- [ ] 2.1 新增 `fleet/skills/diagram/SKILL.md`：把多读流程画成 Mermaid/结构图的方法（REQ-EXP-DIAGRAM-001）
- [ ] 2.2 改 `fleet/agents.js`：moke/ningque/luban 的 ROLE_SKILLS 加 `diagram`
- [ ] 2.3 验证：拿一段多读流程产出 Mermaid 图，节点/边与步骤一一对应

## 3. W3 · HTML 技能（L3）

- [ ] 3.1 新增 `fleet/skills/html-explain/SKILL.md`：输出可交互单页 HTML，复用画师 Stitch 令牌（REQ-EXP-HTML-001）
- [ ] 3.2 改 `fleet/agents.js`：huashi/tingtingyuli 的 ROLE_SKILLS 加 `html-explain`
- [ ] 3.3 验证：一个话题 → 单文件 HTML，含交互，令牌来自 Stitch 体系

## 4. W4 · 视频技能（L4）

- [ ] 4.1 新增 `fleet/skills/explainer-video/SKILL.md`：3BlueBrown 风格动画脚本 + ElevenLabs 配音 + 公众号嵌入流程（REQ-EXP-VIDEO-001）
- [ ] 4.2 改 `fleet/agents.js`：tingtingyuli（CMO）/moke 的 ROLE_SKILLS 加 `explainer-video`
- [ ] 4.3 human-only 试运行：董事长提供 ElevenLabs key，跑下一期公众号文章解说视频，嵌进正文

## 5. 验收（W1 完成判据）

- [ ] A1 `ste100` 可被 `skill()` 加载，可作为 `/ste100` 命令调用
- [ ] A2 墨客 prompt 含 STE100 指引
- [ ] A3 Palantir 改写产物 facts_preserved=true、rule_coverage ≥ 0.8
- [ ] A4 `npm run check` + `npm test` 绿；`manifest.json` commands 不含原生技能
- [ ] A5 `agents validate` 通过（命名/端口/编码一致性）
- [x] 1.1 新增 `src/fleetSkills.js`：`buildFleetSkillsCommands(root)` 遍历 `fleet/skills/*/SKILL.md`，用 `splitFrontmatter` 解析 name/description，生成 `{ description, template: "@<root>/fleet/skills/<name>/SKILL.md\n\n$ARGUMENTS" }`（REQ-EXP-NATIVE-SKILL-001）
- [x] 1.2 改 `src/index.js` config hook：`paths.add(join(root, "fleet", "skills"))`；把 `buildFleetSkillsCommands(root)` 结果并入 `cfg.command`（同名不覆盖用户命令）（REQ-EXP-NATIVE-SKILL-001）
- [x] 1.3 新增 `fleet/skills/ste100/SKILL.md`：STE100 规则（一句一件事 / 操作句 ≤ 20 词 / 主动语态 / 一词一义 / ≥80% 松弛）+ 正反例 + Measure-it 命令（REQ-EXP-STE100-001）
- [x] 1.4 改 `fleet/agents.js`：`ROLE_SKILLS.moke.primary` 加 `ste100`；moke 人设块加"改写洞察报告/公众号/文档先过 STE100"指引（REQ-EXP-STE100-002）
- [x] 1.5 新增 `test/fleet-skills.test.mjs`：`buildFleetSkillsCommands` 解析 `fleet/skills/ste100/SKILL.md` 返回正确命令；路径并入 config（REQ-EXP-NATIVE-SKILL-001）
- [x] 1.6 用 ste100 改写 Palantir 报告 §1.3 片段 → `fleet/docs/trials/ste100-palantir-rewrite.md`（原文 + 改写 + facts_preserved + rule_coverage）（REQ-EXP-L1-VERIFY-001）
- [x] 1.7 `npm run build` + `npm run check` + `npm test` 绿；确认 `manifest.json` commands 不含 `ste100`（build 产物不变）
- [x] 1.8 新增 `fleet/ste100.js`（deterministic checker：splitSentences/passiveVoice/multiIdea/ruleCoverage/score）+ `test/ste100.test.mjs`（7 项）；palantir 原文 0.82 vs 改写 1.00（REQ-EXP-STE100-001）

## 2. W2 · 图表技能（L2）

- [x] 2.1 新增 `fleet/skills/diagram/SKILL.md`：把多读流程画成 Mermaid/结构图的方法（REQ-EXP-DIAGRAM-001）
- [x] 2.2 改 `fleet/agents.js`：moke/ningque/luban 的 ROLE_SKILLS 加 `diagram`
- [x] 2.3 验证：拿一段多读流程产出 Mermaid 图，节点/边与步骤一一对应 → `fleet/docs/trials/diagram-sample.md`
- [x] 2.4 新增 `fleet/diagram.js`（pickDiagramType + validateMermaid）+ `test/diagram.test.mjs`（9 项）（REQ-EXP-DIAGRAM-001）

## 3. W3 · HTML 技能（L3）

- [x] 3.1 新增 `fleet/skills/html-explain/SKILL.md`：输出可交互单页 HTML，复用画师 Stitch 令牌（REQ-EXP-HTML-001）
- [x] 3.2 改 `fleet/agents.js`：huashi/tingtingyuli 的 ROLE_SKILLS 加 `html-explain`
- [x] 3.3 验证：一个话题 → 单文件 HTML，含交互，令牌来自 Stitch 体系 → `fleet/docs/trials/html-explain-sample.md`

## 4. W4 · 视频技能（L4）

- [x] 4.1 新增 `fleet/skills/explainer-video/SKILL.md`：3BlueBrown 风格动画脚本 + ElevenLabs 配音 + 公众号嵌入流程（REQ-EXP-VIDEO-001）
- [x] 4.2 改 `fleet/agents.js`：tingtingyuli（CMO）/moke 的 ROLE_SKILLS 加 `explainer-video`
- [ ] 4.3 human-only 试运行：董事长提供 ElevenLabs key，跑下一期公众号文章解说视频，嵌进正文（依赖 human key，待董事长触发）

## 5. 验收（W1 完成判据）

- [x] A1 `ste100` 可被 `skill()` 加载，可作为 `/ste100` 命令调用
- [x] A2 墨客 prompt 含 STE100 指引
- [x] A3 Palantir 改写产物 facts_preserved=true、rule_coverage ≥ 0.8
- [x] A4 `npm run check` + `npm test` 绿；`manifest.json` commands 不含原生技能
- [x] A5 `agents validate` 通过（命名/端口/编码一致性）
