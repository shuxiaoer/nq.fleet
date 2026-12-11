# Dispatch Case: category vs subagent_type

> 一个真实案例：为什么用 `category=` 派发 fleet 角色会失败，根因是什么，怎么修，以及 OMO 配置在哪里。
> 读完这一页，开发者应能：① 说清 task 的两条派发路径；② 知道 fleet 角色注册在哪；③ 知道改哪个文件能修；④ 知道去哪改配置。

## 一句话原理

`task` 工具的两条派发 lane 互斥：`subagent_type` 走「直接 agent lane」查 `cfg.agent`（fleet 角色在这里），`category` 走「Sisyphus-Junior category 优化模型 lane」**从不查 `cfg.agent`**。用 `category=` 派发 fleet 工作，就会静默落到 Sisyphus-Junior 通用执行器，而不是你的 AI 编队角色。

## 症状

派发 `task(category="visual-engineering", ...)` 期望落到 fleet-huashi（前端角色），实际落到 **Sisyphus-Junior**（通用执行器）。表现为：子代理没有加载 fleet 角色的 persona、权限边界、协作指南，产出质量与角色预期不符。

## 原理：task 工具的两条派发路径

`task` 工具（OMO / oh-my-openagent 的调度器）解析派发目标时有两条 lane，**只有一个注册表**：

| 参数 | lane | 解析方式 | 命中谁 | 查 fleet 注册表？ |
|---|---|---|---|---|
| `subagent_type="fleet-huashi"` | 直接 agent lane | 按名字查 `cfg.agent` | fleet-huashi / fleet-luban / ...（nq.fleet 注册） | ✅ 是 |
| `category="visual-engineering"` | Sisyphus-Junior category 优化模型 lane | 按 category 选 Sisyphus-Junior 的优化模型 | Sisyphus-Junior（通用执行器） | ❌ 否 |

两条 lane **互斥**：`task` 工具要求「不要同时给 `category` 和 `subagent_type`」。所以不存在「category 优先还是 subagent_type 优先」——它们是两条独立的入口，不能叠加。

### fleet 角色注册在哪

fleet 角色由 nq.fleet 插件注册，链路是：

```
fleet/fleet.yaml（角色注册表，唯一真源）
  → fleet/agents.js buildFleetAgents()（loadFleet 读 fleet.yaml，生成 10 个 fleet-<id> agent 定义）
  → src/index.js 的 config hook（写入 cfg.agent["fleet-<id>"]）
  → opencode task 工具的 subagent_type lane 可见
```

关键：`cfg.agent` **只被 subagent_type lane 查询**。`category` lane 走的是 Sisyphus-Junior 的 category 优化模型，它根本不知道 `cfg.agent` 里有什么——所以永远命中不了 fleet 角色。

### 验证

```bash
# 直接 agent lane：命中 fleet 角色
task(subagent_type="fleet-huashi", ...)   # → Agent: fleet-huashi

# category lane：落到通用执行器
task(category="visual-engineering", ...)  # → Agent: Sisyphus-Junior
```

### 派发解析流程

```
task 工具收到调用
  │
  ├─ 给了 subagent_type ────────────→ 直接 agent lane
  │                                     ├─ fleet-* → fleet 角色（nq.fleet 注册）
  │                                     └─ poteto-* / 内置 → 对应 agent
  │
  └─ 没给 subagent_type
      ├─ 给了 category ─────────────→ Sisyphus-Junior category 优化模型 lane
      │                                （不查 cfg.agent，永远命中不了 fleet 角色）
      └─ 没给 category ─────────────→ 报错：缺少派发目标
```

### 逐步走查：一次 category 派发发生了什么

1. 你调用 `task(category="visual-engineering", prompt="...")`。
2. `task` 工具看到没有 `subagent_type`，于是走 category lane。
3. category lane 把 `visual-engineering` 映射到 Sisyphus-Junior 的 category 优化模型。
4. 它**不查** `cfg.agent`，所以 fleet-huashi 不在候选里。
5. 结果：子代理是 Sisyphus-Junior，没有 fleet 人格、权限边界、协作指南。

### 逐步走查：一次正确的 fleet 派发

1. 你调用 `task(subagent_type="fleet-huashi", prompt="...")`。
2. `task` 工具看到 `subagent_type`，走直接 agent lane。
3. 它查 `cfg.agent["fleet-huashi"]`（由 nq.fleet 插件的 config hook 注册）。
4. 命中 fleet-huashi，加载 persona + 权限边界 + 协作指南。
5. 结果：子代理是 fleet-huashi，按角色人设工作。

## 根因

两条派发路径，一个注册表。`category` 是 Sisyphus-Junior 的 category 优化模型 lane；`subagent_type` 是直接 agent lane。fleet 角色只在后者。用 `category=` 派发 fleet 工作会**静默回退**到 Sisyphus-Junior——不报错、不警告，只是角色没了。

## 修复方案（四层，逐层说明）

### 第 1 层：运行时守卫（`src/index.js` `tool.execute.before`）

**位置**：`src/index.js` 的 `tool.execute.before` hook。

**触发条件**：`hookInput.tool === "task"`，且 `args.subagent_type` 为空，且 `args.category` 非空。

**动作**：向 `args.prompt` 前缀注入纠正提示（`[fleet-dispatch-guard]`），告诉派发者改用 `subagent_type="fleet-<roleId>"`。已含该标记则不重复注入。

```js
// src/index.js — tool.execute.before
if (hookInput.tool !== "task") return;
const args = output.args ?? {};
const name = String(args.subagent_type ?? "");
if (!name) {
  const category = String(args.category ?? "");
  if (category) {
    let prompt = String(args.prompt ?? "");
    const warn = `[fleet-dispatch-guard] category="${category}" 派发落到 Sisyphus-Junior 通用执行器，不是 AI 编队角色。Fleet 角色必须用 subagent_type="fleet-<roleId>"（fleet-huashi / fleet-luban / fleet-suanpan / fleet-panguan / fleet-ningque / fleet-moke / fleet-zhuomuniao / fleet-maotouying / fleet-tingtingyuli / fleet-xiaomantou）。请改用 subagent_type 重新派发。`;
    if (!prompt.includes("[fleet-dispatch-guard]")) prompt = `${warn}\n\n${prompt}`;
    output.args.prompt = prompt;
  }
  return;
}
```

### 第 2 层：Lint 门禁（`scripts/check.mjs` `fleet-dispatch` 组）

**位置**：`scripts/check.mjs` 的 `fleet-dispatch` 组。

校验两条：
1. `src/index.js` 必须含 `fleet-dispatch-guard` 标记（守卫存在）。
2. `src/index.js` 的 `potetoAgentNames` 必须包含 `fleetAgents`（issue #1 回归守卫：fleet agent 仍在 worker-rule 注入名单里）。

```js
// scripts/check.mjs
if (!indexSrc.includes("fleet-dispatch-guard")) {
  fail("fleet-dispatch", "src/index.js missing category-misuse guard (fleet-dispatch-guard)");
}
if (!/potetoAgentNames[\s\S]{0,400}fleetAgents/.test(indexSrc)) {
  fail("fleet-dispatch", "src/index.js potetoAgentNames must include fleetAgents (regression guard for issue #1)");
}
```

### 第 3 层：测试（`test/plugin.test.mjs`）

两个用例：
- `category=` 派发（无 `subagent_type`）→ prompt 含 `[fleet-dispatch-guard]` 且含 `subagent_type="fleet-`。
- `subagent_type="fleet-luban"` 派发 → prompt **不含** `[fleet-dispatch-guard]`（fleet 派发不被误伤）。

### 第 4 层：仓门禁（ontonexus `LR-FLEET-DISPATCH`）

**位置**：ontonexus 仓 `src/agents/harness/lint_rules.py` 的 `LR-FLEET-DISPATCH`（gate）。

扫描 `src/**/*.py` / `src/**/*.ts(x)` / `scripts/**/*.py` / `tests/**/*.py`，禁止 `category="<Sisyphus-Junior category>"` 字面量。命中即 fail。

### 如何验证修复

```bash
cd nq.fleet
npm run check          # fleet-dispatch 组绿
npm test               # 两个 dispatch 用例绿
```

## OMO 配置在哪里

派发行为由三层配置决定，开发者改配置时按这个顺序找：

| 配置 | 路径 | 作用 | 谁写 |
|---|---|---|---|
| opencode 用户配置 | `~/.config/opencode/opencode.jsonc` | `model` / `small_model` / `plugin` 入口（指向 `src/plugin.js`） | 用户 / 切换脚本 |
| OmO agent 链 | `~/.omo/omo.jsonc` | 11 个 OmO agent 的模型 fallback 链（`models[0]` 主用，其后顺序降链） | 切换脚本 |
| pstack 角色模型 | `~/.config/opencode/pstack-models.json` | 9 个 pstack 角色的模型（`/setup-pstack` 写入） | `/setup-pstack` |
| fleet 角色注册表 | `fleet/fleet.yaml`（仓内真源） | 10 个 fleet 角色的人格 / 自治上限 / 预算 / 权限 | nq.fleet 仓 |
| fleet agent 注册 | `src/index.js` `config` hook | 把 `buildFleetAgents` 的结果写入 `cfg.agent` | nq.fleet 仓 |

示例（opencode 用户配置里的插件入口）：

```jsonc
// ~/.config/opencode/opencode.jsonc
{
  "plugin": ["file:///absolute/path/to/nq.fleet/src/plugin.js"],
  "model": "pangu/Pangu_505B_ultra"
}
```

切换脚本（ontonexus 仓）：

```bash
python3 src/utility/opencode_profile_switch.py status   # 当前档案 + 双侧体检
python3 src/utility/opencode_profile_switch.py pangu    # 免费高阶
python3 src/utility/opencode_profile_switch.py go     # 付费省配额
```

**关键**：`cfg.agent` 只被 `subagent_type` lane 查询。改 `~/.omo/omo.jsonc` 只影响 OmO agent 的模型链，**不会**让 fleet 角色进入 `category` lane。要让 fleet 角色可派发，必须走 `subagent_type="fleet-<roleId>"`。

## 规则

- **Fleet 角色派发一律 `subagent_type="fleet-<roleId>"`**：fleet-huashi / fleet-luban / fleet-suanpan / fleet-panguan / fleet-ningque / fleet-moke / fleet-zhuomuniao / fleet-maotouying / fleet-tingtingyuli / fleet-xiaomantou。
- **`category=` 只用于**：确实需要 Sisyphus-Junior 通用执行器的场景（机械式任务，不需要角色人设）。
- **不要同时给 `category` 和 `subagent_type`**：task 工具要求二者互斥。

## 相关

- Issue #10: category-based dispatch fix
- [Configuration-Principles](./Configuration-Principles) — 两种配置档案原理
- [Governance-Hardening](./Governance-Hardening) — 治理加固面
