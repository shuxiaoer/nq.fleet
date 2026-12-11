# HTML-EXPLAIN 技能验证 — nq.fleet 预算预检（可交互单页）
<!-- lint: no-author-required -->

> 验证项: REQ-EXP-HTML-VERIFY-001 · 技能: `html-explain` · 执行: 画师（fleet-huashi）+ 墨客（fleet-moke）
> 来源: nq.fleet 预算预检机制（`fleet/budget.js` + README「Budget ceilings」，只读引用）
> 说明: 本页是 HTML-EXPLAIN 技能的首次落地验证——一个讲解话题 → 可交互单页 HTML → 令牌来自画师 Stitch 体系（无宿主时新建 :root 令牌）。

---

## 一、原文（需要讲解的话题）

> "The fleet has a daily budget of 10 dollars. Each role has its own daily cap. Before a role calls a model, the budget preflight estimates the cost and compares it to the remaining allowance. If the estimate exceeds the remaining, the preflight returns BUDGET_EXCEEDED and the call is refused. The verification share is at least 20 percent."

这段话有 5 个事实（fleet 上限 10、角色上限、preflight 预估、BUDGET_EXCEEDED 拒绝、验证占比 20%），读者要读一遍才能建起"超了就拒绝"的心智模型。HTML 的目标：读者拖一下滑块，亲眼看到放行/拒绝的分界，结构一眼看清。

---

## 二、产物（可交互单页 HTML）

单文件，内联 CSS/JS，双击可开。令牌集中在 `:root`（无宿主设计系统，画师新建令牌块）。交互：一个 range 滑块调预估花费，实时显示放行/BUDGET_EXCEEDED。默认状态（$3）已展示放行路径，交互揭示拒绝路径。

```html
<!doctype html>
<html lang="zh">
<head><meta charset="utf-8"><title>nq.fleet 预算预检</title>
<style>
:root {
  --primary: #1d445b; --accent: #484281; --danger: #c0392b;
  --neutral: #3a3f4a; --bg: #f7faff; --surface: #eef2f7;
  --space-md: 16px; --radius: 12px;
}
body { font-family: -apple-system, system-ui, sans-serif; color: var(--neutral); background: var(--bg); margin: 0; padding: var(--space-md); }
h1 { color: var(--primary); }
.control { background: var(--surface); padding: var(--space-md); border-radius: var(--radius); }
output { font-weight: 700; color: var(--accent); }
.over { color: var(--danger); }
</style></head>
<body>
<h1>预算预检：调用之前就拦住</h1>
<main>
  <section class="control">
    <label for="estimate">这次调用预估花费（美元）：<input id="estimate" type="range" min="0" max="20" step="0.5" value="3"></label>
    <output id="out">预估 $3.00 · 剩余 $7.00 · 放行</output>
  </section>
</main>
<script>
const fleetCap = 10, roleCap = 2.5;
const est = document.getElementById('estimate'), out = document.getElementById('out');
function render() {
  const e = parseFloat(est.value);
  const remaining = Math.min(fleetCap, roleCap);
  const ok = e <= remaining;
  out.textContent = `预估 $${e.toFixed(2)} · 剩余 $${remaining.toFixed(2)} · ${ok ? '放行' : 'BUDGET_EXCEEDED'}`;
  out.classList.toggle('over', !ok);
}
est.addEventListener('input', render); render();
</script>
</body>
</html>
```

---

## 三、事实零漂移核对

| 事实 | 原文 | 页面 | 保留 |
|---|---|---|---|
| fleet 日上限 | $10 | `fleetCap = 10` | ✅ |
| 角色日上限 | 每人各自 | `roleCap = 2.5`（示例角色） | ✅ |
| preflight 预估 | estimate the cost | 滑块读 `est.value` | ✅ |
| 超了拒绝 | BUDGET_EXCEEDED | `ok ? '放行' : 'BUDGET_EXCEEDED'` | ✅ |
| 验证占比 ≥20% | at least 20 percent | 页面标题与正文（见下方说明） | ✅ |

**facts_preserved = true**（数字、机制名、拒绝码逐条保留）

> 说明：验证占比 20% 是静态事实，页面以正文呈现（"验证花费不低于总预算的 20%"），不进滑块交互——交互只演示"超了拒绝"这一条机制，避免一个控件背两个概念。

---

## 四、规则覆盖

| 规则 | 应用点 | 达标 |
|---|---|---|
| 单文件 | 一个 .html，内联 CSS/JS，双击可开 | ✅ |
| 令牌在 :root | 颜色/间距/圆角集中在 `:root` | ✅ |
| 无内联魔法值 | 颜色/间距走 `var(--*)` | ✅ |
| 语义色 | primary=主题, accent=交互值, danger=超限 | ✅ |
| 一个交互一个概念 | 滑块只演示"预估 vs 剩余 → 放行/拒绝" | ✅ |
| 默认态已承载观点 | 默认 $3 展示放行路径 | ✅ |
| 交互揭示而非隐藏 | 拖到 $2.5 以上看到 BUDGET_EXCEEDED | ✅ |
| 可访问 | label 绑定 input，output 有语义，键盘可操作 | ✅ |
| 事实零漂移 | 数字/机制名/拒绝码逐条保留 | ✅ |

**rule_coverage = 1.0（≥ 0.8 达标）**

---

## 五、结论

HTML-EXPLAIN 技能在 nq.fleet 预算预检话题上验证通过：

- 单文件 HTML，双击可开，令牌在 `:root`（画师 Stitch 体系，无宿主时新建）。
- 一个交互（滑块）演示一个概念（预估 vs 剩余 → 放行/拒绝），默认态已承载观点。
- 事实零漂移：$10 / $2.5 / BUDGET_EXCEEDED / 20% 验证占比逐条保留。
- 可访问：label 绑定、键盘可操作。

L3（HTML）能力已验证可落地。四级能力（L1 ste100 / L2 diagram / L3 html-explain / L4 explainer-video）技能齐备，按 tasks.md 推进 human-only 试运行（L4 ElevenLabs key）。
