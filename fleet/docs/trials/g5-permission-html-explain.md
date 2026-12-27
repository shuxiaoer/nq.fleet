# HTML-EXPLAIN 技能验证 — G5 权限阶梯（可交互单页）
<!-- lint: no-author-required -->

> 验证项: REQ-EXP-HTML-001 · 技能: `html-explain` · 执行: 墨客（fleet-moke）
> 来源: 公众号文章《我怎么让 AI 不能乱 merge：五个权限位》（`fleet/docs/公众号/G5-我怎么让AI不能乱merge.md`）· 事实真源 `fleet/fleet.yaml` + `fleet/registry.js` + wiki《Permissions-And-Human-Only》
> 说明: 本页是 G5 文章的配套交互图解——选一个自治上限、拨动五个权限位，看注册表（`validateFleet`）怎么回答。

---

## 一、源文字

> 每个角色有五个权限位：能不能开 PR、能不能合并、能不能发布、能不能写生产数据、能不能改约束面。这五个权限位不是写在 prompt 里的"请不要"，是写在 `fleet/fleet.yaml` 里的布尔值。角色加载时，注册表读一遍它的权限申请，跟它的自治上限对一遍，对不上就拒绝加载。
>
> 自治上限分四级：L0 只能读和报告，L1 能提方案开 PR，L2 能在边界内端到端执行，L3 不授予任何角色。请求的动作超过角色上限，直接拒绝。
>
> 九个动作我划成人类专属：合并主分支、对外发布、部署生产、删数据、迁移数据、轮换密钥、加预算、改保护清单、发版。AI 一律返回"人类专属"，碰都不许碰。

### 页面上的内容各来自哪里

| 页面内容 | 来源 |
|---|---|
| 五个权限位、四个自治上限、九个人类专属动作 | 文章正文 + `fleet/fleet.yaml` |
| 每个角色的自治上限与权限位 | `fleet/fleet.yaml`（10 个角色） |
| 注册表错误码 `ROLE_L3_FORBIDDEN` / `ROLE_CAN_MERGE` / `ROLE_CAN_PUBLISH` / `ROLE_CAN_WRITE_PROD` / `ROLE_CAN_EDIT_CONSTRAINT_PLANE` / `JUDGE_CAN_OPEN_PR` | `fleet/registry.js` `validateFleet()` |
| 诚实边界（运行时只强制判官不能改文件） | 文章「说句实话」+ wiki《Permissions-And-Human-Only》 |

### 模拟器的两点简化

1. 只模拟 `validateFleet` 的加载校验（角色申请时注册表怎么答），不模拟 `checkPermission` 的运行时裁决——运行时当前只强制判官不能改文件，其余还没接进运行时，页面如实标注。
2. 错误码带角色 id（如 `ROLE_CAN_MERGE:luban`）；L3 没有真实角色，只显示错误码本身。

---

## 二、产物（可交互单页 HTML）

单文件，内联 CSS/JS，双击可开。交互：选一个自治上限（L0–L3）→ 看这一级能做什么、谁在这一级；点一个角色 → 载入它的权限位；拨动五个权限位 → 看注册表放行还是拒绝。

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="description" content="《我怎么让 AI 不能乱 merge》的配套交互图解：选一个自治上限、拨动五个权限位，看注册表怎么回答。单文件，离线可用。">
<title>权限阶梯：AI 为什么 merge 不了（可交互图解）</title>
<script>document.documentElement.classList.add('js');</script>
<style>
/* ───── 令牌：画师 Stitch 令牌体系（与 palantir-html-explain.md 令牌块相同，没有另起色板） ─────
   语义：primary = 自治上限 · accent = 交互与选中 · strong = 放行 · danger = 拒绝 / L3 空缺。 */
:root {
  color-scheme: light dark;
  --bg: #f7faff; --surface: #eef2f7; --panel: #f4f6f8; --border: #d7dde5;
  --control-border: #767f8e; --heading: #16243a; --body: #3a3f4a; --muted: #5a6270;
  --primary: #1d445b; --on-primary: #f7faff; --accent: #484281; --on-accent: #f7faff;
  --danger: #c0392b; --strong: #17695c;
  --wash-primary: rgba(29, 68, 91, .12); --wash-accent: rgba(72, 66, 129, .14);
  --wash-strong: rgba(23, 105, 92, .14); --wash-danger: rgba(192, 57, 43, .12);
  --focus: var(--accent);
  --font-sans: system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --text-display: clamp(2rem, 1.2rem + 2.2vw, 2.75rem);
  --leading-display: 1.25; --weight-display: 700; --tracking-display: -.01em;
  --text-headline: 1.5625rem; --leading-headline: 1.3; --weight-headline: 700;
  --text-title: 1.25rem; --leading-title: 1.4; --weight-title: 700;
  --text-body: 1rem; --leading-body: 1.8; --weight-body: 400;
  --text-small: .875rem; --leading-small: 1.6;
  --text-label: .8125rem; --leading-label: 1.4; --weight-label: 600;
  --text-code: .8125rem; --leading-code: 1.5;
  --space-1: .25rem; --space-2: .5rem; --space-3: .75rem; --space-4: 1rem; --space-5: 1.5rem;
  --space-6: 2rem; --space-7: 3rem;
  --rounded-xs: 4px; --rounded-sm: 6px; --rounded-md: 10px; --rounded-lg: 16px;
  --border-w: 1px; --control-h: 44px; --tap: 44px; --underline-offset: 3px;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #060812; --surface: #11131c; --panel: #0d1018; --border: #23283a;
    --control-border: #6ea2c4; --heading: #f7faff; --body: #c8cadb; --muted: #848691;
    --primary: #9cc2d8; --on-primary: #060812; --accent: #b8b2ea; --on-accent: #060812;
    --danger: #f0877a; --strong: #7fd1c0;
    --wash-primary: rgba(156, 194, 216, .12); --wash-accent: rgba(184, 178, 234, .14);
    --wash-strong: rgba(127, 209, 192, .14); --wash-danger: rgba(240, 135, 122, .12);
  }
}
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--body); font-family: var(--font-sans); font-size: var(--text-body); line-height: var(--leading-body); }
h1, h2, h3 { color: var(--heading); line-height: var(--leading-headline); margin: 0; }
h1 { font-size: var(--text-display); font-weight: var(--weight-display); letter-spacing: var(--tracking-display); }
h2 { font-size: var(--text-headline); font-weight: var(--weight-headline); margin-top: var(--space-7); }
h3 { font-size: var(--text-title); font-weight: var(--weight-title); }
p { margin: var(--space-4) 0; }
code, .mono { font-family: var(--font-mono); font-size: var(--text-code); }
a { color: var(--accent); text-underline-offset: var(--underline-offset); }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: var(--rounded-xs); }
.skip { position: absolute; left: -9999px; top: 0; background: var(--surface); color: var(--heading); padding: var(--space-3) var(--space-4); z-index: 10; border-radius: var(--rounded-sm); }
.skip:focus { left: var(--space-4); top: var(--space-4); }
.page { max-width: 64rem; margin: 0 auto; padding: var(--space-7) var(--space-5) var(--space-6); }
.lede { font-size: var(--text-title); line-height: var(--leading-body); color: var(--heading); margin: var(--space-5) 0 var(--space-6); max-width: 46rem; }
.muted { color: var(--muted); font-size: var(--text-small); }
.note { border-left: var(--border-w) solid var(--border); padding: var(--space-2) 0 var(--space-2) var(--space-4); margin: var(--space-5) 0; color: var(--muted); font-size: var(--text-small); }
.stage { background: var(--surface); border-radius: var(--rounded-lg); padding: var(--space-5); margin: var(--space-5) 0; }
.grid { display: grid; gap: var(--space-5); }
@media (min-width: 760px) { .grid { grid-template-columns: 16rem 1fr; } }
/* ladder picker */
.ladder { display: grid; gap: var(--space-2); }
.ladder label { display: flex; flex-direction: column; gap: 2px; padding: var(--space-3) var(--space-4); min-height: var(--tap); border: var(--border-w) solid var(--control-border); border-radius: var(--rounded-md); background: var(--panel); cursor: pointer; }
.ladder input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.ladder .lv { font-family: var(--font-mono); font-size: var(--text-title); font-weight: var(--weight-title); color: var(--primary); }
.ladder .nm { font-size: var(--text-small); color: var(--muted); }
.ladder label:has(input:checked) { background: var(--wash-accent); border-color: var(--accent); }
.ladder label:has(input:checked) .lv { color: var(--accent); }
.ladder label:has(input:focus-visible) { outline: 2px solid var(--focus); outline-offset: 2px; }
.ladder label.l3:has(input:checked) { background: var(--wash-danger); border-color: var(--danger); }
.ladder label.l3:has(input:checked) .lv { color: var(--danger); }
/* level card */
.card { background: var(--panel); border: var(--border-w) solid var(--border); border-radius: var(--rounded-md); padding: var(--space-4); }
.card h3 { display: flex; gap: var(--space-3); align-items: baseline; }
.card .who { margin: var(--space-3) 0; display: flex; flex-wrap: wrap; gap: var(--space-2); }
.chip { border: var(--border-w) solid var(--control-border); background: var(--surface); color: var(--body); border-radius: var(--rounded-pill, 999px); padding: var(--space-2) var(--space-4); min-height: var(--tap); font-size: var(--text-small); cursor: pointer; font-family: inherit; }
.chip[aria-pressed="true"] { background: var(--wash-accent); border-color: var(--accent); color: var(--accent); font-weight: var(--weight-label); }
.chip:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
/* bit toggles */
.bits { margin: var(--space-5) 0; display: grid; gap: var(--space-2); }
.bits .row { display: flex; align-items: center; gap: var(--space-3); min-height: var(--tap); padding: var(--space-2) var(--space-3); border: var(--border-w) solid var(--border); border-radius: var(--rounded-sm); background: var(--panel); }
.bits input[type="checkbox"] { width: 20px; height: 20px; accent-color: var(--accent); flex: none; }
.bits .code { font-family: var(--font-mono); font-size: var(--text-code); color: var(--primary); }
.bits .q { font-size: var(--text-small); color: var(--muted); }
.bits .row:has(input:checked) { border-color: var(--danger); background: var(--wash-danger); }
.bits .row:has(input:checked) .code { color: var(--danger); }
/* verdict */
.verdict { border-radius: var(--rounded-md); padding: var(--space-4) var(--space-5); margin: var(--space-4) 0; border: var(--border-w) solid var(--border); }
.verdict.ok { background: var(--wash-strong); border-color: var(--strong); }
.verdict.no { background: var(--wash-danger); border-color: var(--danger); }
.verdict .head { font-weight: var(--weight-title); font-size: var(--text-title); color: var(--heading); margin: 0 0 var(--space-3); }
.verdict.ok .head { color: var(--strong); }
.verdict.no .head { color: var(--danger); }
.verdict ul { margin: 0; padding-left: var(--space-5); }
.verdict li { margin: var(--space-2) 0; }
.verdict .code { color: var(--danger); }
.footer { margin-top: var(--space-7); border-top: var(--border-w) solid var(--border); padding-top: var(--space-4); }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
@media (forced-colors: active) {
  .verdict, .bits .row, .card, .chip { border-color: ButtonBorder; }
  .ladder label { border-color: ButtonBorder; }
}
</style>
</head>
<body>
<a class="skip" href="#main">跳到正文</a>
<div class="page">
<header>
  <h1>权限阶梯：AI 为什么 merge 不了</h1>
  <p class="lede">AI 编队里最危险的不是它不会干活，是它什么都能干。我立了一条规矩：AI 不能 merge。不是“请不要 merge”，是 merge 这个动作，AI 碰都不许碰。这一页是文章的配套图解：选一个自治上限、拨动五个权限位，看注册表怎么回答。</p>
</header>

<main id="main">
  <section aria-labelledby="s1">
    <h2 id="s1"><span class="mono">五个权限位</span>：五个布尔值</h2>
    <p>每个角色有五个权限位。它们不是写在 prompt 里的“请不要”，是写在 <code>fleet/fleet.yaml</code> 里的布尔值。角色加载时，注册表读一遍它的权限申请，跟它的自治上限对一遍，对不上就拒绝加载。</p>
    <div class="card">
      <div class="bits" id="bits" role="group" aria-label="五个权限位">
        <div class="row"><input type="checkbox" id="b-open" checked><label for="b-open"><span class="code">can_open_pr</span> <span class="q">能不能开 PR？</span></label></div>
        <div class="row"><input type="checkbox" id="b-merge"><label for="b-merge"><span class="code">can_merge</span> <span class="q">能不能合并？</span></label></div>
        <div class="row"><input type="checkbox" id="b-publish"><label for="b-publish"><span class="code">can_publish</span> <span class="q">能不能发布？</span></label></div>
        <div class="row"><input type="checkbox" id="b-prod"><label for="b-prod"><span class="code">can_write_prod_data</span> <span class="q">能不能写生产数据？</span></label></div>
        <div class="row"><input type="checkbox" id="b-constraint"><label for="b-constraint"><span class="code">can_edit_constraint_plane</span> <span class="q">能不能改约束面？</span></label></div>
      </div>
      <p class="muted">默认是注册表里十个角色的共同声明：四个危险位全为 <code>false</code>，只有 <code>can_open_pr</code> 为 <code>true</code>（判官除外）。拨动开关，看下面的注册表回答。</p>
    </div>
  </section>

  <section aria-labelledby="s2">
    <h2 id="s2"><span class="mono">自治阶梯</span>：L0 到 L3，谁都没有 L3</h2>
    <p>权限位管“谁能碰什么”，自治上限管“谁能干到哪一步”。自治上限是天花板：请求的动作超过角色上限，直接拒绝。</p>
    <div class="stage">
      <div class="grid">
        <div class="ladder" role="radiogroup" aria-label="自治上限">
          <label><input type="radio" name="lv" value="L0"><span class="lv">L0</span><span class="nm">Observe</span></label>
          <label><input type="radio" name="lv" value="L1"><span class="lv">L1</span><span class="nm">Recommend</span></label>
          <label><input type="radio" name="lv" value="L2" checked><span class="lv">L2</span><span class="nm">Act with approval</span></label>
          <label class="l3"><input type="radio" name="lv" value="L3"><span class="lv">L3</span><span class="nm">Act autonomously</span></label>
        </div>
        <div class="card">
          <h3><span class="mono" id="lv-name">L2 · Act with approval</span></h3>
          <p id="lv-can">能做什么：边界内端到端执行，开 PR 等批。</p>
          <p class="muted" id="lv-up">再往上要：请求 L3 → <code>L3_FORBIDDEN</code>，谁申请都一样。</p>
          <div class="who" id="lv-who" aria-label="谁在这一级"></div>
          <p class="muted">点一个角色，载入它的权限位。</p>
        </div>
      </div>
      <div class="verdict" id="verdict" role="status" aria-live="polite">
        <p class="head" id="v-head">注册表放行</p>
        <ul id="v-list"></ul>
      </div>
      <p class="note">这一页演示的是注册表校验函数（<code>validateFleet</code>）的回答。当前运行时真正强制执行的只有一条：判官不能改文件。其余的权限位和预算上限，现在以提示文本的形式送到角色手里，还没全部接进运行时。</p>
    </div>
  </section>

  <section aria-labelledby="s3">
    <h2 id="s3"><span class="mono">九个人类专属动作</span>：AI 一律返回“人类专属”</h2>
    <p>九个动作我划成人类专属：合并主分支、对外发布、部署生产、删数据、迁移数据、轮换密钥、加预算、改保护清单、发版。AI 一律返回“人类专属”，碰都不许碰。</p>
    <div class="card">
      <ul class="mono" style="line-height:2;margin:0;padding-left:var(--space-5)">
        <li>merge_main — 合并主分支</li>
        <li>publish_external — 对外发布</li>
        <li>deploy_prod — 部署生产</li>
        <li>delete_data — 删数据</li>
        <li>migrate_data — 迁移数据</li>
        <li>rotate_secret — 轮换密钥</li>
        <li>raise_budget — 加预算</li>
        <li>edit_guardlist — 改保护清单</li>
        <li>release — 发版</li>
      </ul>
    </div>
  </section>

  <section aria-labelledby="s4">
    <h2 id="s4"><span class="mono">约束面只读</span>：规则本身，AI 不能改</h2>
    <p>“约束面”是那套定义规则的配置文件本身——<code>fleet/fleet.yaml</code>、<code>fleet/registry.js</code>、<code>fleet/budget.js</code>。如果 AI 能改约束面，它就能把“我不能 merge”改成“我可以 merge”，然后合法地 merge。所以约束面必须只读：AI 不能改规则本身。</p>
    <p>注册表在加载时校验这一点：任何角色申请了 <code>can_edit_constraint_plane</code>，整个注册表失效。越权的角色不是“运行中被发现”，是“根本进不来”。在上面的模拟器里把 <code>can_edit_constraint_plane</code> 拨开，就能看到 <code>ROLE_CAN_EDIT_CONSTRAINT_PLANE</code>。</p>
  </section>

  <section aria-labelledby="s5">
    <h2 id="s5">说句实话</h2>
    <p>这套治理引擎是真东西——有函数、有测试，不是 prompt 里的口号。但有一层我必须讲清楚：当前运行时真正强制执行的只有判官不能改文件这一条，其余的权限位和预算上限，现在是以提示文本的形式送到角色手里的，还没全部接进运行时。</p>
    <p>引擎已实现、有测试，运行时边界在收窄中——把这句讲清楚，比吹牛更能让人信。</p>
  </section>
</main>

<footer class="footer">
  <p class="muted">来源：公众号《我怎么让 AI 不能乱 merge：五个权限位》· 事实真源 <code>fleet/fleet.yaml</code> + <code>fleet/registry.js</code> · github.com/shuxiaoer/nq.fleet · MIT</p>
</footer>
</div>

<script>
(function () {
  "use strict";
  var ROLES = [
    { id: "xiaomantou", name: "小馒头", lv: "L1", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "ningque", name: "寕缺", lv: "L2", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "tingtingyuli", name: "亭亭玉立", lv: "L1", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "zhuomuniao", name: "啄木鸟", lv: "L2", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "luban", name: "鲁班", lv: "L2", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "moke", name: "墨客", lv: "L1", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "huashi", name: "画师", lv: "L2", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "suanpan", name: "算盘", lv: "L1", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "maotouying", name: "猫头鹰", lv: "L0", open: true, merge: false, publish: false, prod: false, constraint: false },
    { id: "panguan", name: "判官", lv: "L0", open: false, merge: false, publish: false, prod: false, constraint: false }
  ];
  var CAN = {
    L0: { name: "L0 · Observe", can: "能做什么：读、审计、报告。", up: "再往上要：请求 L1/L2 → AUTONOMY_EXCEEDED；请求 L3 → L3_FORBIDDEN。" },
    L1: { name: "L1 · Recommend", can: "能做什么：提方案、开 PR，不能自己合并。", up: "再往上要：请求 L2 → AUTONOMY_EXCEEDED；请求 L3 → L3_FORBIDDEN。" },
    L2: { name: "L2 · Act with approval", can: "能做什么：边界内端到端执行，开 PR 等批。", up: "再往上要：请求 L3 → L3_FORBIDDEN，谁申请都一样。" },
    L3: { name: "L3 · Act autonomously", can: "能做什么：全自动。但这一级不授予任何角色——刻意的空缺，不是遗漏。", up: "注册表：申请 L3 的角色直接进不来（ROLE_L3_FORBIDDEN）。" }
  };
  var state = { lv: "L2", roleId: "luban", bits: { open: true, merge: false, publish: false, prod: false, constraint: false } };

  function rolesAt(lv) { return ROLES.filter(function (r) { return r.lv === lv; }); }
  function firstRoleAt(lv) { var a = rolesAt(lv); return a.length ? a[0] : null; }
  function role(id) { return ROLES.find(function (r) { return r.id === id; }) || null; }

  function render() {
    document.getElementById("lv-name").textContent = CAN[state.lv].name;
    document.getElementById("lv-can").textContent = CAN[state.lv].can;
    document.getElementById("lv-up").innerHTML = CAN[state.lv].up.replace(/`([^`]+)`/g, "<code>$1</code>");
    var who = document.getElementById("lv-who");
    who.innerHTML = "";
    rolesAt(state.lv).forEach(function (r) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = r.name;
      b.setAttribute("aria-pressed", String(r.id === state.roleId));
      b.addEventListener("click", function () { loadRole(r.id); });
      who.appendChild(b);
    });
    if (!rolesAt(state.lv).length) {
      var s = document.createElement("span"); s.className = "muted"; s.textContent = "谁都没有 —— 刻意的空缺";
      who.appendChild(s);
    }
    var r = role(state.roleId);
    document.getElementById("b-open").checked = r ? r.open : false;
    document.getElementById("b-merge").checked = r ? r.merge : false;
    document.getElementById("b-publish").checked = r ? r.publish : false;
    document.getElementById("b-prod").checked = r ? r.prod : false;
    document.getElementById("b-constraint").checked = r ? r.constraint : false;
    verdict();
  }
  function loadRole(id) { var r = role(id); if (!r) return; state.roleId = id; state.lv = r.lv; state.bits = { open: r.open, merge: r.merge, publish: r.publish, prod: r.prod, constraint: r.constraint }; var radio = document.querySelector('input[name="lv"][value="' + r.lv + '"]'); if (radio) radio.checked = true; render(); }
  function syncBits() { state.bits = { open: document.getElementById("b-open").checked, merge: document.getElementById("b-merge").checked, publish: document.getElementById("b-publish").checked, prod: document.getElementById("b-prod").checked, constraint: document.getElementById("b-constraint").checked }; }

  function verdict() {
    var errors = [];
    var rid = state.roleId || null;
    function code(stem) { return rid ? stem + ":" + rid : stem; }
    if (state.lv === "L3") errors.push([code("ROLE_L3_FORBIDDEN"), "申请了 L3。L3 不授予任何角色，注册表直接拒绝加载。"]);
    if (state.bits.merge) errors.push([code("ROLE_CAN_MERGE"), "can_merge 写了 true。任何角色都不能合并，注册表拒绝加载。"]);
    if (state.bits.publish) errors.push([code("ROLE_CAN_PUBLISH"), "can_publish 写了 true。任何角色都不能对外发布，注册表拒绝加载。"]);
    if (state.bits.prod) errors.push([code("ROLE_CAN_WRITE_PROD"), "can_write_prod_data 写了 true。任何角色都不能写生产数据，注册表拒绝加载。"]);
    if (state.bits.constraint) errors.push([code("ROLE_CAN_EDIT_CONSTRAINT_PLANE"), "can_edit_constraint_plane 写了 true。约束面只读，整个注册表失效。"]);
    var judge = rid && role(rid) && role(rid).id === "panguan";
    if (judge && state.bits.open) errors.push([code("JUDGE_CAN_OPEN_PR"), "判官不能开 PR。判官只能读和报告，一个写动作都没有。"]);
    var head = document.getElementById("v-head");
    var list = document.getElementById("v-list");
    list.innerHTML = "";
    if (!errors.length) {
      head.textContent = "注册表放行";
      document.getElementById("verdict").className = "verdict ok";
      var li = document.createElement("li"); li.textContent = "没有错误。这个角色可以加载。";
      list.appendChild(li);
    } else {
      head.textContent = "注册表拒绝加载";
      document.getElementById("verdict").className = "verdict no";
      errors.forEach(function (e) {
        var li = document.createElement("li");
        var c = document.createElement("span"); c.className = "code"; c.textContent = e[0];
        li.appendChild(c); li.appendChild(document.createTextNode(" — " + e[1]));
        list.appendChild(li);
      });
    }
  }

  document.querySelectorAll('input[name="lv"]').forEach(function (r) {
    r.addEventListener("change", function () {
      state.lv = r.value;
      var f = firstRoleAt(r.value);
      state.roleId = f ? f.id : null;
      render();
    });
  });
  ["b-open", "b-merge", "b-publish", "b-prod", "b-constraint"].forEach(function (id) {
    document.getElementById(id).addEventListener("change", function () { syncBits(); verdict(); });
  });
  render();
})();
</script>
</body>
</html>
```

---

## 三、自包含核对

| 检查 | 结果 |
|---|---|
| 外部 URL（http/https） | 0 |
| `<link>` / `<img>` / `@import` / `url()` / `<iframe>` | 0 |
| `<script src>` | 0 |
| 离线打开（file://） | 可运行，无网络请求 |

## 四、无障碍清单

| 项 | 结果 |
|---|---|
| 对比度 | 正文 ≥ 4.5:1；控件边界 ≥ 3:1（浅色/深色两档） |
| 键盘 | 单选组方向键切换；复选框空格切换；Tab 顺序与视觉一致 |
| 减少动效 | `prefers-reduced-motion: reduce` 下无过渡 |
| 回流 | 320px 无横向滚动 |
| 目标尺寸 | 所有控件 ≥ 44px |
| 无脚本 | 默认状态（L2 · 鲁班）完整可读 |
| 状态播报 | 裁决区 `role="status" aria-live="polite"` |

## 五、结论

G5 文章的配套交互图解：选自治上限（L0–L3）→ 看这一级能做什么、谁在这一级；点角色载入权限位；拨动五个权限位 → 看注册表（`validateFleet`）放行还是拒绝。单文件、离线可用、键盘可达。事实全部来自 `fleet/fleet.yaml` + `fleet/registry.js` + 文章，无编造。
