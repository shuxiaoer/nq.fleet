# 配置原理：免费模型档案 vs 付费档案

> nq.fleet 的 opencode 配置原理。两种档案：**免费模型**（公司订阅套餐对员工免费）与**付费**（个人订阅，如 OpenCode Go Plus）。
> 真源在 ontonexus 仓 `src/utility/opencode_profiles/{pangu,go}/`，由 `src/utility/opencode_profile_switch.py` 切换。

## 为什么需要两种档案

opencode 的用户级配置（`~/.config/opencode/opencode.jsonc`）决定三件事：
1. **model / small_model** — 主模型与小模型（标题/摘要用）
2. **OmO agent 链** — `~/.omo/omo.jsonc` 里 11 个 agent 的模型 fallback 链
3. **pstack 角色模型** — `~/.config/opencode/pstack-models.json` 里 9 个角色的模型

不同订阅来源（免费公司网关 vs 个人付费订阅）能用的模型清单不同，因此需要两套完整档案，各自定义三份配置，用脚本一键切换。

## 档案一：pangu（免费模型 · 高阶优先）

- **适用**：公司/实验室提供免费模型网关（如 CANNBOT / 盘古网关），对员工相当于免费。
- **策略**：质量优先，高阶模型（Pangu_505B_ultra）作链首；付费档只做链尾容灾。
- **主模型**：`pangu/Pangu_505B_ultra`
- **小模型**：`pangu/glm-5.3-flash`
- **实测依据**（2026-12-08，原始网关 API 同 prompt 对比）：
  - Pangu_505B_ultra vs qwen3.8-max：质量持平（推理/代码/中文/工具调用 4/4 全对）
  - 延迟：Pangu 低 2.5–3.5×（推理 2.97s vs 8.50s、代码 2.46s vs 9.72s、工具调用 0.75s vs 1.91s）
  - → Pangu_505B_ultra 作链首；glm-5.4 守中文/视觉；deepseek-v4-pro 守超长代码（393k 输出）
- **链路语义**：models[0]=主用，其后=顺序 fallback；429/5xx 命中 classifier → 会话内自动降链。

## 档案二：go（付费订阅 · flash 省配额）

- **适用**：只有个人付费订阅（如 OpenCode Go Plus），按配额计费，需要省着用。
- **策略**：成本优先，高频 lane 走 flash 档（deepseek-v4.1-flash / glm-5.3-flash），决策 lane 保留高配（qwen3.8-max / kimi-k3）。
- **主模型**：`opencode-go-ningque/deepseek-v4.1-flash`
- **小模型**：`opencode-go-ningque/glm-5.3-flash`
- **链路语义**：与 pangu 相同——models[0]=主用，其后 fallback；付费档按配额消耗排序。

## 切换方式

```bash
# ontonexus 仓内
python3 src/utility/opencode_profile_switch.py status   # 当前档案 + 双侧体检
python3 src/utility/opencode_profile_switch.py pangu    # 切到免费高阶
python3 src/utility/opencode_profile_switch.py go     # 切到付费省配额
python3 src/utility/opencode_profile_switch.py toggle # 双向互换
python3 src/utility/opencode_profile_switch.py capture # 手改活文件后回流模板
```

约束：
- 落盘前先校验目标模板（解析 + 模型 ID 对照 `opencode models` 实测清单），失败即中止（fail-closed）。
- 每次切换自动备份活文件为 `<file>.bak.<ts>`；恢复旧档案 = 再切一次，不要手动恢复 bak。
- opencode 启动时加载一次配置：切换后需重启 opencode 才生效。
- 与 `go_switch.py` 正交：后者切项目级 opencode.json 的 Go 订阅（团队文件），本脚本只动用户级三份文件（个人文件）。

## 派发参数纪律（配套）

Fleet 角色派发必须用 `subagent_type="fleet-<roleId>"`，禁止用 `category="visual-engineering"` 等 Sisyphus-Junior 优化模型入口——后者不命中 fleet 注册表，会落到通用执行器而非你的 AI 编队角色。

- ontonexus 门禁：`LR-FLEET-DISPATCH`（lint_rules.py，gate）扫描仓内源码禁止 category 派发。
- nq.fleet 门禁：`scripts/check.mjs` 的 `fleet-dispatch` 组校验 `src/index.js` 的运行时守卫存在。
- 运行时守卫：`src/index.js` 的 `tool.execute.before` hook 在 category 派发时注入纠正提示。

详见 wiki：[AI编队Dispatch错误案例](../../wiki/AI编队Dispatch错误案例) 与 [Configuration-Principles](../../wiki/Configuration-Principles)。
