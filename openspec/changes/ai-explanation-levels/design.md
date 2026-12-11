# Design: ai-explanation-levels — 原生技能层 + STE100

> 变更: `ai-explanation-levels` · 版本: v1.0 · 日期: 2026-12-11
> 上游: `proposal.md`（为什么）· `specs/ai-explanation-levels/spec.md`（做什么）
> 下游: `tasks.md`（怎么做，按波次）

## Context

nq.fleet 的技能（skills）目前全部来自 pstack vendor（`vendor/pstack/skills/`），由 `scripts/build.mjs` 生成到 `skills/`，并写进 `manifest.json` 的 `commands`。pstack vendor 是上游 verbatim 快照（`AGENTS.md`：never edit；`scripts/vendor.mjs` 重新拉上游会覆盖）。因此**不能把新增技能放进 vendor**——那会被下次 refresh 覆盖，且与上游冲突。

需要一套 **nq.fleet 原生技能层**：技能由 nq.fleet 自己拥有，插件加载，不进 pstack vendor，也不进 deterministic build 的产物（避免 counts/check 漂移）。

当前可复用的底座：

| 底座 | 位置 | 原生技能怎么用 |
|---|---|---|
| 技能加载路径 | `src/index.js` config hook `cfg.skills.paths` | 追加 `<root>/fleet/skills`，opencode 从该目录加载 SKILL.md |
| 命令注册 | `src/index.js` config hook `cfg.command` + `buildCommands` | 新增 `buildFleetSkillsCommands(root)`，读 `fleet/skills/*/SKILL.md` frontmatter，生成 `@path` 命令 |
| 命令模板 | `src/commands.js` `commandTemplate`（kind=skill → `@<abs path>\n\n$ARGUMENTS`） | 复用同一模板形状 |
| 人设块 | `fleet/agents.js` `ROLE_SKILLS` | moke 增加 `ste100` 推荐 + 应用指引 |
| frontmatter 解析 | `adapters/frontmatter.mjs` `splitFrontmatter` | 复用解析 `fleet/skills/*/SKILL.md` |

## 决策一：技能归属（不放进 pstack）

**决定**：STE100（及后续四级技能）作为 **nq.fleet 原生技能**放在 `fleet/skills/<name>/SKILL.md`，不放进 `vendor/pstack/`。

理由：
1. vendor 是上游 verbatim 快照，加技能会被 `scripts/vendor.mjs` refresh 覆盖。
2. build.mjs 只 walk vendor，新增 vendor 技能还会污染 `inventory/upstream.json` 与 parity 门禁。
3. 四级讲解能力是 nq.fleet 自己的方法论（Karpathy 思路 + 画师 UX + CMO），不是上游 pstack 的资产。

## 决策二：原生技能如何被加载与调用

不修改 deterministic build（`skills/`、`manifest.json` 是 build 输出，禁手改；counts 门禁会因此变红）。改为在**插件运行时**注册：

1. **加载**：config hook 里 `paths.add(join(root, "fleet", "skills"))` → opencode 把 `fleet/skills/<name>/SKILL.md` 当作可加载技能。
2. **命令**：新增 `buildFleetSkillsCommands(root)`（`src/fleetSkills.js`），遍历 `fleet/skills/*/SKILL.md`，读 frontmatter 的 `name`/`description`，生成命令：
   `{ description, template: "@<root>/fleet/skills/<name>/SKILL.md\n\n$ARGUMENTS" }`。
   在 config hook 里并入 `cfg.command`（用户同名命令优先，不覆盖）。

这样 `manifest.commands` 仍只含 build 产物（97 个），原生技能命令是插件运行时增量，check 的 counts 门禁不受影响。

## 决策三：STE100 规则（L1）

STE100 = Aerospace Simplified Technical English。落到 nq.fleet 的可执行规则：

| 规则 | 内容 |
|---|---|
| 一句一件事 | 每句只承载一个信息点 |
| 操作句 ≤ 20 词 | 描述怎么做（祈使/步骤）的句子不超过 20 个英文词；中文按语义等价（一个短句） |
| 主动语态 | 谁做什么直接说，不用被动含糊 |
| 一词一义 | 一个词只表一个含义（如 close 只表示"关闭"，不既表关闭又表靠近） |
| 松弛 | 做不到 100% 时达到 ≥ 80% 即可；事实（数字/引文/标注）优先于规则 |

技能正文写规则 + 正反例；墨客人设块写"何时用、怎么用"（改写洞察报告、公众号、文档时先过 STE100）。

## 决策四：四级技能的归属角色

| 级别 | 技能 | 主角色 | 辅角色 |
|---|---|---|---|
| L1 | `ste100` | 墨客（fleet-moke） | 所有文字角色 |
| L2 | `diagram`（暂名） | 墨客 / 寕缺 / 鲁班 | — |
| L3 | `html-explain`（暂名） | 画师（fleet-huashi） | 亭亭玉立 |
| L4 | `explainer-video`（暂名） | CMO（亭亭玉立） | 墨客 |

## 兼容性

- `npm run check`：原生技能不进 build 产物，counts 门禁（97 commands 等）不变。
- `npm test`：新增 `src/fleetSkills.js` 的解析/注册单测；不改 build 输出。
- `agents validate`：技能/命令命名一致性——原生技能命令名 = 目录名，符合命名规范。

## 风险与回退

- 若 opencode 的 `cfg.skills.paths` 不自动加载子目录 SKILL.md：回退为把 `fleet/skills` 复制进 `skills-auto/`（运行时 symlink/copy），但优先用 paths 机制。
- 若原生技能命令与 build 命令重名：用户同名优先（config hook 已 `if (name in cfg.command) continue`），不冲突。
