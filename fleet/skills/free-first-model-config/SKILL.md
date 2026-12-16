---
name: free-first-model-config
description: "Make nq.fleet model config free-first: measure usage, diagnose imbalance, reassign roles to free providers. Paid models only as chain-tail fallback; gate changes on judge-PASS receipts."
license: MIT
---

# 免费优先模型配置（free-first model config）

把 nq.fleet 的模型配置调成「免费优先」。做法是：先读 `opencode.db` 测出每个模型实际用了多少，再找出免费/付费用反了的地方，然后把每个角色按任务类型换成免费模型。付费模型只放在模型列表末尾做链尾容灾。每一次调整都要有数据支撑，换档要有判官的回执。

## 何时用

- 需要把 pstack 角色表或 Fleet 角色表里的模型换成免费模型。
- 发现付费提供方被用在不该用的地方，想找出是哪条 lane、哪个 agent 在用。
- 想建立一套可重复的每周监控，让下一次调整也有数据，而不是靠感觉。
- 要给两个提供方改名（免费/付费写进名字），让配置一眼可读。

## 输入（参数化）

这些是每次执行前要确定的输入。凡是有默认值的，不传就用默认值。

| 输入 | 默认值 | 说明 |
|---|---|---|
| 免费提供方 id | `H`（改名后）/ `pangu`（改名前的别名） | 公司免费网关 |
| 付费提供方 id + 改名前的别名 | `Go`（改名后）/ `opencode-go-ningque`（改名前的别名） | 个人付费订阅 |
| 数据库路径 | `~/.local/share/opencode/opencode.db` | opencode 会话存储，只读打开 |
| 派发记录路径 | `~/.local/state/nq.fleet/dispatches.jsonl` | Fleet 派发账本 |
| 免费模型清单路径 | `~/.cannbot/pangu-models.json` | 免费网关暴露的模型 id |
| 付费模型清单路径 | `~/.config/opencode/models.json` | 付费提供方暴露的模型 id |
| 角色表：pstack 角色 | `~/.config/opencode/pstack-models.json` | 9 个 pstack 角色的模型 |
| 角色表：Fleet 角色 | `fleet/fleet.yaml` | 10 个 Fleet 角色的模型 |
| 角色表：OmO agent 链 | `~/.omo/omo.jsonc` | 运行时 agent 的模型 fallback 链 |
| 统计窗口天数 | `7` | 每次报告的测量窗口 |
| 换档门槛 ε | `2%` | 更便宜模型与当前模型判官通过率的允许差距 |
| 换档样本数 N | `20` | 换档前最少样本数 |
| 出错率阈值 | `5%` | 工具调用出错率超过它要换更强的模型 |

## 七步流程

1. **清点清单。** 读免费清单和付费清单，得到两个提供方各自暴露的模型 id。找出「付费提供方上有、免费提供方上也有」的同款模型——这些是掉回免费的候选。
2. **测窗口。** 运行 `python3 fleet/monitor.py --days 7`，读 `opencode.db`（只读）。得到每个模型的会话数、输入/输出 token、缓存读取、费用、平均会话时长、工具调用出错率，以及每个 agent 的用量和派发率。
3. **诊断失衡。** 看三件事：哪个模型产出了绝大部分输出（输出集中）；付费模型用在了有免费同款的地方（免费/付费用反）；哪个模型的工具调用出错率最高。
4. **按任务类型免费优先分配。** 每个角色按它的任务类型选免费模型：查资料/写摘要用快模型，长代码/修 bug 用输出上限高的模型，架构决策才用旗舰。付费模型只做链尾容灾，不做任何角色的主模型。
5. **（可选）语义化改名。** 把免费提供方改名成 `H`、付费提供方改名成 `Go`。这一步只是让配置可读，不影响分配。必须一次改完并重启 opencode，不能改一半。
6. **部署监控。** 把 `fleet/monitor.py` 作为每周一次的可重复脚本。报告写成一个决策文件，放在 `fleet/docs/decisions/` 下，不要只贴在聊天里。
7. **设换档/升档门槛。** 换档（用更便宜模型）要求：同一任务类上，更便宜模型的判官通过率与当前模型相差不超过 ε=2%，样本不少于 N=20，且出错率不更差，逐角色换、再测一周。升档（用更强模型）当某个模型工具调用出错率超过 5%。

## 固定策略规则

- **免费优先。** 免费提供方上的模型先用。付费提供方只在明显更好的任务类上、经过对比测试证明后，才允许做主模型。
- **付费只做链尾。** 付费模型只放在模型列表末尾，前面的模型都不能用了才轮到它。
- **改名可选、原子、带重启。** 提供方改名是化妆品，不是功能。要改就一次改完（运行时插件 + 凭证 + 6 个配置文件 + 模板），改完重启 opencode，不留半改状态。
- **监控只读。** `fleet/monitor.py` 只用标准库，只读打开数据库，不写任何数据。
- **报告落盘为决策文件。** 每份报告写进 `fleet/docs/decisions/`，链接进 PR 或文档，不贴聊天当作结论。
- **先测量，再决定。** 改配置之前先读数据库看实际用了多少，不靠感觉。

## 护栏

- **绝不编辑 `vendor/pstack/`。** 它是上游固定快照，改它会被 `scripts/vendor.mjs` 整体覆盖。
- **绝不削弱 `scripts/check.mjs`。** 60 个 skill / 22 个 playbook / 2 个 agent / 11 个 guide 页的奇偶门不许动。原生 skill 放在 `fleet/skills/` 下，在确定性构建之外，运行时通过 `src/fleetSkills.js` 加载；加一个原生 skill 不需要动 `build.mjs` / `check.mjs` / `manifest.json`。
- **换档必须有判官回执。** 「换到更便宜模型」的唯一证据是 `fleet-panguan` 的判官 PASS 回执（作者 ≠ 判官、SHA 绑定），不是自评。
- **不降级编排器。** 不要换掉父编排器（orchestrator）的模型——它的规划/工具选择质量是全局的，掉链了要盯任务完成率和判官通过率。

## 相关文件

- `fleet/monitor.py` — 监控脚本。调用：`python3 fleet/monitor.py --days 7`。只看标准库，只读数据库。
- `decision-template.md` — 本目录下的决策文档填空模板。做完一轮优化后，把数字填进去，落盘到 `fleet/docs/decisions/`。