# HTML-EXPLAIN 技能验证 — G2 预算预检（可交互单页）
<!-- lint: no-author-required -->

> 验证项: REQ-EXP-HTML-001（场景「话题转可交互 HTML」）· 技能: `html-explain` · 执行: Sisyphus-Junior
> 来源: 公众号文章《一个 AI 烧光我预算的那晚》（`fleet/docs/公众号/G2-一个AI烧光预算的那晚.md`，v2，2026-12；只读引用，原文一字未改）· 事实真源: `fleet/docs/wiki/Why-Governance.md`、`fleet/fleet.yaml`、`fleet/budget.js`
> 说明: 文章末尾写着「配套交互图解：预算预检（选角色、拖滑块，看放行/拒绝）— 见 fleet/docs/trials/g2-budget-html-explain.md」，指向的就是这一页。文章讲三道闸，这一页只做第二道「烧钱」里的预算预检。

---

## 一、源文字

页面要讲的是文章「第二道闸：烧钱」里的预算机制。下面的引文逐字取自原文，行号按 2026-12-12 的文件。

> 预算这件事，事后告警没用，得在调用模型之前就拦住。
> —— L41

> 我做了个预检。每次角色要调模型，先估算这次要花多少。再跟剩余额度比一下。超了？在调用 provider 之前直接拒绝，返回"预算超限"，根本不让那次烧钱发生。剩余额度同时卡两头。一头是舰队总的日上限（10 美元）。另一头是这个角色自己的日上限（比如寕缺 2.5 美元）。两头取小的那个。
> —— L43

> 验证的花费单独记账，这样"到底有没有把钱花在验证上"这件事，是可度量的，不是嘴上说说。
> —— L62

> 预算引擎里还有一条硬规则：验证花费不低于总预算的 20%。
> —— L64 的第一句。这一段后面的句子没有上页面，原因见本节末尾

那晚的数字来自「那晚到底发生了什么」：一夜烧了 47 美元，是舰队日上限的 4.7 倍（L19）。页面末尾的「诚实边界」逐字取自「说句实话」（L84、L86）。

### 页面上的内容各来自哪里

| 页面上的内容 | 出处 | 怎么用的 |
|---|---|---|
| 先估算，再和剩余额度比，超了就在调用之前拒绝 | L43 | 开头一段是改写；规则本身按 `fleet/budget.js` 的 `preflight()` 计算 |
| 剩余额度卡两头，两头取小 | L43 | 逐字引用 |
| 舰队日上限 10 美元 | L43 | 和注册表的 `fleet_daily_usd: 10.0` 一致 |
| 寕缺的日上限 2.5 美元 | L43 | 和注册表一致，是模拟器的默认角色 |
| 每个角色的日上限 | 注册表 `fleet/fleet.yaml` | 页面上的预算表和选角色按钮都取自注册表，没有取文章的预算表，原因见下 |
| 一夜烧了 47 美元，是舰队日上限的 4.7 倍 | L19 | 逐字引用，并画成两条长度的对比 |
| 验证花费不低于总预算的 20% | L64 | 逐字引用，中间省略的句子用「……」标出 |
| 诚实边界：运行时只强制判官不能改文件这一条 | L84、L86 | 逐字引用 |

### 两处没有照搬文章

**第一处：角色的日上限取自注册表。** 文章的预算表和注册表对不上。用 `loadFleet` 读 `fleet/fleet.yaml`，和文章的表逐行比，9 行里有 5 行不同：

| 角色 | 文章的表 | 注册表 |
|---|---|---|
| 鲁班 | 1.5 | 1.0 |
| 啄木鸟 | 1.2 | 1.5 |
| 墨客 | 1.0，L2 | 0.8，L1 |
| 亭亭玉立 · 画师 | 合成一行：1.2，L2 | 两个角色：亭亭玉立 0.8，L1；画师 0.8，L2 |
| 猫头鹰 | 0.8 | 0.3 |

文章表里的九行相加是 10.6，表末写的是「舰队合计 10.0」。注册表的第一版（提交 `7e2d61c`）就已经是上面的数值，所以不是注册表后来改了。wiki 写的也是每角色每日 0.30 到 2.50 美元。页面按注册表写；文章没有改动，这一处需要文章作者确认。

**第二处：「你想把验证预算压到 10%，注册表直接拒绝」没有上页面。** `fleet/registry.js` 的 `validateFleet` 对这一项只检查它是不是在 0 到 1 之间。把 `verification_share_min` 设成 0.10 再调用它，返回的错误列表是空的；设成 1.50 才返回 `VERIFICATION_SHARE_INVALID`。wiki 的诚实边界也写着「不得写『验证占比已强制』」。

### 模拟器的三点简化

- 读者只拖「舰队今天已花」一个滑块，所以页面假设选中的角色今天自己还没花过钱，它的剩余额度等于它的日上限。页面上写明了这个假设。
- 只演示按美元检查这一条。注册表里还有一条按 token 配额的检查（`TOKEN_BUDGET_EXCEEDED`），文章没有讲，页面也没有放。
- 没有演示「连续三次失败会降级」这条路径。

---

## 二、产物（可交互单页 HTML）

单文件，内联 CSS 和 JS，没有外部请求。共 698 行，sha256 `41686996bdf110611e0bcbad440ccfae0885d6b0adce4c8c708338114ac86449`。打开方式：把下面代码块里的内容另存为 `g2-budget.html`，双击打开。

页面有五个部分，只有模拟器是可交互的，其余四个部分是文字和图。模拟器有三个控件，在技能建议的四个以内：

| 控件 | 技能表里的类型 | 默认状态 | 拖动之后看到什么 |
|---|---|---|---|
| 谁要调模型：十个角色按钮 | 单选 | 寕缺，日上限 $2.50 | 换一个上限小的角色，舰队还有钱也会被拒绝 |
| 舰队今天已花：$0 到 $10 | 滑块 | $8.50 | 舰队剩得少时，卡住的是舰队这一头，不是角色自己的上限 |
| 这次预估花费：$0 到 $5 | 滑块 | $2.00 | 预估一越过剩余额度，裁决从放行翻成拒绝 |

默认状态是一次完整的推演：寕缺要调模型，舰队今天已经花了 $8.50，还剩 $1.50；这次预估 $2.00，超过 $1.50，结果是 `BUDGET_EXCEEDED`，这次调用不会发生。不拖动也能看懂规则，拖动是为了看它在哪一刻翻转。

裁决区下面是算式和一张对比图。舰队剩余、角色剩余、这次预估三行共用一把刻度，一条竖线标出两头取小之后剩下的额度，预估条越过竖线的部分是红色。

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="description" content="《一个 AI 烧光我预算的那晚》里第二道闸「烧钱」的可交互图解：选一个角色，拖动两个滑块，看预算预检什么时候放行、什么时候拒绝。单文件，离线可用。">
<title>预算预检：调用之前就拦住（可交互图解）</title>
<script>document.documentElement.classList.add('js');</script>
<style>
/* ───── 令牌：画师 Stitch 令牌体系 ─────
   颜色、字号、间距、圆角、动效五组令牌与 fleet/docs/trials/palantir-html-explain.md 的令牌块相同，没有另起色板。
   新增的只有 --wash-danger（--danger 同色相的淡底）和模拟器用的几个版式尺寸令牌。
   语义：primary = 舰队这一头 · accent = 角色这一头和交互 · strong = 放行 · danger = 超限和拒绝。 */
:root {
  color-scheme: light dark;

  /* colors */
  --bg: #f7faff;
  --surface: #eef2f7;
  --panel: #f4f6f8;
  --border: #d7dde5;
  --control-border: #767f8e;
  --heading: #16243a;
  --body: #3a3f4a;
  --muted: #5a6270;
  --primary: #1d445b;
  --on-primary: #f7faff;
  --accent: #484281;
  --on-accent: #f7faff;
  --danger: #c0392b;
  --strong: #17695c;
  --wash-primary: rgba(29, 68, 91, .12);
  --wash-accent: rgba(72, 66, 129, .14);
  --wash-strong: rgba(23, 105, 92, .14);
  --wash-danger: rgba(192, 57, 43, .12);
  --focus: var(--accent);

  /* typography */
  --font-sans: system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --text-display: clamp(2rem, 1.2rem + 2.2vw, 2.75rem);
  --leading-display: 1.25;
  --weight-display: 700;
  --tracking-display: -.01em;
  --text-headline: 1.5625rem;
  --leading-headline: 1.3;
  --weight-headline: 700;
  --text-title: 1.25rem;
  --leading-title: 1.4;
  --weight-title: 700;
  --text-body: 1rem;
  --leading-body: 1.8;
  --weight-body: 400;
  --text-small: .875rem;
  --leading-small: 1.6;
  --text-label: .8125rem;
  --leading-label: 1.4;
  --weight-label: 600;

  /* spacing */
  --space-unit: 4px;
  --space-xs: 4px;
  --space-sm: 8px;
  --space-md: 16px;
  --space-lg: 24px;
  --space-xl: 32px;
  --space-2xl: 48px;
  --space-3xl: 64px;

  /* rounded */
  --radius-sm: 6px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-pill: 999px;

  /* motion */
  --motion-fast: 150ms;
  --motion-base: 240ms;
  --ease-out: cubic-bezier(.2, .8, .2, 1);

  /* layout + targets */
  --page-max: 64rem;
  --measure: 38rem;
  --border-w: 1px;
  --focus-w: 2px;
  --tap: 44px;
  --underline-offset: .16em;
  --sim-cols: 24rem minmax(0, 1fr);
  --chart-label: 6.5em;
  --track-h: var(--space-sm);
  --thumb: 24px;
  --bar-h: var(--space-md);
}

@media (prefers-color-scheme: dark) {
  :root {
    /* colors — dark。深色配对与 palantir-html-explain.md 相同（#060812 底 / #f7faff 正文） */
    --bg: #060812;
    --surface: #0f1728;
    --panel: #0b111f;
    --border: #2a3750;
    --control-border: #5f6c88;
    --heading: #f7faff;
    --body: #c8d2e0;
    --muted: #98a5b8;
    --primary: #9cc2d8;
    --on-primary: #060812;
    --accent: #b8b2ea;
    --on-accent: #060812;
    --danger: #f0877a;
    --strong: #7fd1c0;
    --wash-primary: rgba(156, 194, 216, .14);
    --wash-accent: rgba(184, 178, 234, .14);
    --wash-strong: rgba(127, 209, 192, .14);
    --wash-danger: rgba(240, 135, 122, .16);
  }
}

/* ───── 基础 ───── */
*, *::before, *::after { box-sizing: border-box; }
html {
  background: var(--bg);
  color: var(--body);
  font-family: var(--font-sans);
  font-size: var(--text-body);
  line-height: var(--leading-body);
  scrollbar-color: var(--control-border) transparent;
  accent-color: var(--accent);
  caret-color: var(--accent);
  -webkit-text-size-adjust: 100%;
}
body { margin: 0; min-height: 100vh; }
h1, h2, h3, p, ul, dl, dd, blockquote, table, fieldset { margin: 0; }
fieldset { padding: 0; border: 0; min-inline-size: 0; }
legend { padding: 0; }
::selection { background: var(--accent); color: var(--on-accent); }
a { color: var(--accent); text-underline-offset: var(--underline-offset); }
code { font-family: var(--font-mono); font-size: .9em; background: var(--panel); padding: 0 var(--space-xs); border-radius: var(--radius-sm); }
:focus-visible { outline: var(--focus-w) solid var(--focus); outline-offset: var(--focus-w); }

.sr-only {
  position: absolute; width: var(--border-w); height: var(--border-w);
  padding: 0; margin: calc(-1 * var(--border-w)); overflow: hidden;
  clip-path: inset(50%); white-space: nowrap; border: 0;
}
.skip {
  position: absolute; left: var(--space-md); top: var(--space-md); z-index: 10;
  padding: var(--space-sm) var(--space-md); min-height: var(--tap);
  display: inline-flex; align-items: center;
  background: var(--primary); color: var(--on-primary); border-radius: var(--radius-md);
  transform: translateY(calc(-100% - var(--space-lg)));
}
.skip:focus-visible { transform: none; }

h1 { font-size: var(--text-display); line-height: var(--leading-display); font-weight: var(--weight-display); letter-spacing: var(--tracking-display); color: var(--heading); text-wrap: balance; }
h2 { font-size: var(--text-headline); line-height: var(--leading-headline); font-weight: var(--weight-headline); color: var(--heading); text-wrap: balance; }
h3 { font-size: var(--text-title); line-height: var(--leading-title); font-weight: var(--weight-title); color: var(--heading); text-wrap: balance; }
.num { font-variant-numeric: tabular-nums; }

/* ───── 版式 ───── */
.page { max-width: var(--page-max); margin-inline: auto; padding: var(--space-xl) var(--space-lg) var(--space-3xl); }
.hero { display: grid; gap: var(--space-lg); padding-block: var(--space-sm) var(--space-xl); }
.hero h1 { max-width: 22em; }
.lede { max-width: var(--measure); }
.meta { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); max-width: var(--measure); }
.section { padding-block: var(--space-2xl); border-top: var(--border-w) solid var(--border); }
.section > h2 { margin-bottom: var(--space-lg); }
.prose { display: grid; gap: var(--space-md); max-width: var(--measure); }
.src { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); }
blockquote { background: var(--panel); padding: var(--space-md) var(--space-lg); border-radius: var(--radius-md); }
.facts { display: grid; gap: var(--space-sm); }
.facts li { display: grid; grid-template-columns: var(--space-sm) minmax(0, 1fr); gap: var(--space-sm); }
.facts li::before { content: "·"; color: var(--muted); font-weight: var(--weight-title); }

/* ───── 模拟器：选角色横跨整行；下面左边是两个滑块，右边是裁决和算法 ───── */
.sim {
  display: grid; grid-template-columns: var(--sim-cols);
  grid-template-areas: "roles roles" "sliders result";
  gap: var(--space-xl); align-items: start;
}
/* 没有脚本时滑块不会响应，所以不显示控件，只留下面那次完整的推演 */
.sim-controls { display: none; }
.js .sim-controls { display: grid; }
.sim-roles { grid-area: roles; }
.sim-sliders { grid-area: sliders; gap: var(--space-xl); }
/* 没有脚本时控件不占位置，推演从第一行开始 */
html:not(.js) .sim { grid-template-areas: "result"; }
.no-js-note { display: grid; gap: var(--space-md); padding: var(--space-lg); background: var(--panel); border-radius: var(--radius-lg); max-width: var(--measure); }
.js .no-js-note { display: none; }
.field-label, .slider-head label { font-size: var(--text-label); line-height: var(--leading-label); font-weight: var(--weight-label); color: var(--heading); }
.roles { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin-top: var(--space-sm); }
.help { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); margin-top: var(--space-sm); }
/* 选角色：原生单选按钮（方向键可切换），选中有 ✓ 记号，不只靠颜色 */
.role { position: relative; display: inline-flex; }
.role input {
  position: absolute; width: var(--border-w); height: var(--border-w);
  margin: calc(-1 * var(--border-w)); padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
}
.role-body {
  display: inline-flex; align-items: center; gap: var(--space-xs);
  min-height: var(--tap); padding: 0 var(--space-md);
  background: var(--surface); color: var(--muted);
  border: var(--border-w) dashed var(--control-border); border-radius: var(--radius-pill);
  font-weight: var(--weight-title); cursor: pointer; user-select: none;
}
.role-check { display: none; font-weight: var(--weight-title); }
.role-cap { font-weight: var(--weight-body); }
.role input:checked + .role-body { border-style: solid; border-color: var(--accent); color: var(--accent); background: var(--wash-accent); }
.role input:checked + .role-body .role-check { display: inline; }
.role input:focus-visible + .role-body { outline: var(--focus-w) solid var(--focus); outline-offset: var(--focus-w); }
.role:active .role-body { border-color: var(--accent); }
@media (hover: hover) { .role:hover .role-body { background: var(--wash-accent); } }

/* 滑块：轨道上深色的一段就是当前的数值。轨道外圈的细线让整个控件的边界达到 3:1 */
.slider { display: grid; gap: var(--space-xs); margin-top: var(--space-sm); }
.slider-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: var(--space-xs) var(--space-md); }
.slider-head output { font-weight: var(--weight-label); color: var(--heading); }
.scale { display: flex; justify-content: space-between; gap: var(--space-md); color: var(--muted); font-size: var(--text-label); line-height: var(--leading-label); }
input[type="range"] {
  -webkit-appearance: none; appearance: none;
  display: block; width: 100%; height: var(--tap); margin: 0; padding: 0;
  background: none; border-radius: var(--radius-sm); cursor: pointer;
  --ink: var(--accent); --fill: 0%;
}
#fleet-spent { --ink: var(--primary); }
input[type="range"]::-webkit-slider-runnable-track {
  height: var(--track-h); border-radius: var(--radius-pill);
  box-shadow: inset 0 0 0 var(--border-w) var(--control-border);
  background: linear-gradient(to right, var(--ink) 0, var(--ink) var(--fill), var(--border) var(--fill), var(--border) 100%);
}
input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none;
  width: var(--thumb); height: var(--thumb); margin-top: calc((var(--track-h) - var(--thumb)) / 2);
  border-radius: 50%; background: var(--ink); border: var(--focus-w) solid var(--bg);
}
input[type="range"]::-moz-range-track { height: var(--track-h); border-radius: var(--radius-pill); background: var(--border); box-shadow: inset 0 0 0 var(--border-w) var(--control-border); }
input[type="range"]::-moz-range-progress { height: var(--track-h); border-radius: var(--radius-pill); background: var(--ink); }
input[type="range"]::-moz-range-thumb { width: var(--thumb); height: var(--thumb); border-radius: 50%; background: var(--ink); border: var(--focus-w) solid var(--bg); }
@media (hover: hover) {
  input[type="range"]:hover::-webkit-slider-thumb { box-shadow: 0 0 0 var(--space-xs) var(--wash-accent); }
  input[type="range"]:hover::-moz-range-thumb { box-shadow: 0 0 0 var(--space-xs) var(--wash-accent); }
}
input[type="range"]:active::-webkit-slider-thumb { box-shadow: 0 0 0 var(--space-sm) var(--wash-accent); }
input[type="range"]:active::-moz-range-thumb { box-shadow: 0 0 0 var(--space-sm) var(--wash-accent); }

/* 裁决：淡底色加文字，放行和拒绝只换一种墨色。小号的原因代码用深色字，红字和青字只用在 20px 的标题上（小字在淡底上达不到 4.5:1） */
.verdict {
  display: grid; gap: var(--space-xs);
  padding: var(--space-lg); border-radius: var(--radius-lg);
  background: var(--wash-strong); color: var(--strong);
  transition: background-color var(--motion-base) var(--ease-out), color var(--motion-base) var(--ease-out);
}
.verdict.is-over { background: var(--wash-danger); color: var(--danger); }
.verdict-code { font-family: var(--font-mono); font-size: var(--text-label); line-height: var(--leading-label); font-weight: var(--weight-label); letter-spacing: .04em; color: var(--heading); }
.verdict-title { font-size: var(--text-title); line-height: var(--leading-title); font-weight: var(--weight-title); text-wrap: balance; }
.verdict-text { color: var(--body); }
.sim-result { grid-area: result; min-width: 0; }
.explain { display: grid; gap: var(--space-md); margin-top: var(--space-xl); }
.subhead { font-size: var(--text-title); line-height: var(--leading-title); font-weight: var(--weight-title); color: var(--heading); text-wrap: balance; }
.formula { font-weight: var(--weight-label); color: var(--heading); }

/* 对比图：三行共用一把刻度。竖线是剩余额度，预估条越过竖线的部分换成红色 */
.chart { display: grid; gap: var(--space-lg); padding: var(--space-lg); background: var(--surface); border-radius: var(--radius-lg); }
.crow {
  display: grid; grid-template-columns: var(--chart-label) minmax(0, 1fr) auto;
  grid-template-areas: "label track value" "sub sub sub";
  column-gap: var(--space-md); row-gap: var(--space-xs); align-items: center;
}
.crow > dt { grid-area: label; color: var(--heading); font-weight: var(--weight-label); }
.crow-track { grid-area: track; position: relative; height: var(--bar-h); }
/* 每行轨道里一小段竖线，上下行对齐，看上去是一条虚线；画在条的后面 */
.crow-track::before {
  content: ""; position: absolute; left: calc(var(--at) * 100%); top: calc(-1 * var(--space-xs)); bottom: calc(-1 * var(--space-xs));
  width: var(--focus-w); transform: translateX(-50%); background: var(--heading);
}
.chart--static .crow-track::before { content: none; }
.crow-bar, .crow-fit, .crow-over { position: absolute; top: 0; height: 100%; border-radius: var(--radius-pill); }
.crow-bar, .crow-fit { left: 0; }
.crow-bar { width: var(--w); }
.crow-fit { width: var(--fit); background: var(--strong); }
.crow-over { left: var(--fit); width: var(--over); background: var(--danger); }
.bar-primary { background: var(--primary); }
.bar-accent { background: var(--accent); }
.bar-danger { background: var(--danger); }
.crow-value { grid-area: value; min-width: 4.5em; text-align: right; color: var(--heading); font-weight: var(--weight-title); }
.crow-sub { grid-area: sub; color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); }
.bind { color: var(--heading); font-weight: var(--weight-title); }
.scale-note { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); }
.footnote { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); max-width: var(--measure); }

/* 窄于 860px 时模拟器改成单列：选角色、两个滑块、裁决依次向下排。这条必须写在上面的 .sim 规则之后才生效 */
@media (max-width: 860px) {
  :root { --sim-cols: minmax(0, 1fr); }
  .sim { grid-template-areas: "roles" "sliders" "result"; }
}

/* ───── 预算表：页面里唯一的一份数据，选角色的单选按钮从这张表生成 ───── */
.table-wrap { overflow-x: auto; }
table.data { width: 100%; border-collapse: collapse; font-size: var(--text-small); line-height: var(--leading-small); }
.table-wrap table.data caption { margin-bottom: var(--space-sm); text-align: left; color: var(--muted); }
.table-wrap table.data th, .table-wrap table.data td { padding: var(--space-sm); border-bottom: var(--border-w) solid var(--border); text-align: left; vertical-align: top; }
.table-wrap table.data thead th { color: var(--muted); font-weight: var(--weight-label); border-bottom-color: var(--control-border); }
.table-wrap table.data tbody th { color: var(--heading); font-weight: var(--weight-title); white-space: nowrap; }
.table-wrap table.data tfoot th { color: var(--heading); font-weight: var(--weight-title); white-space: nowrap; }
.table-wrap table.data td { text-align: right; }
.table-wrap table.data thead th:last-child { text-align: right; }

.foot { display: grid; gap: var(--space-sm); padding-top: var(--space-xl); border-top: var(--border-w) solid var(--border); color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); max-width: var(--measure); }

/* ───── 窄屏：对比图每行改成"名称 数值 / 条 / 说明" ───── */
@media (max-width: 640px) {
  .page { padding: var(--space-lg) var(--space-md) var(--space-2xl); }
  .hero { gap: var(--space-md); padding-block: 0 var(--space-lg); }
  .section { padding-block: var(--space-xl); }
  .sim, .sim-controls { gap: var(--space-lg); }
  .explain { margin-top: var(--space-lg); }
  .crow { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "label value" "track track" "sub sub"; }
  .crow-value { min-width: 0; }
  .chart { padding: var(--space-md); gap: var(--space-md); }
}

/* ───── 高对比 / 强制色 / 减少动态效果 / 打印 ───── */
@media (prefers-contrast: more) {
  :root { --border: var(--control-border); }
  .role-body, input[type="range"]::-webkit-slider-thumb { border-width: var(--focus-w); }
}
@media (forced-colors: active) {
  .crow-bar, .crow-fit, .crow-over, .crow-track::before { background: CanvasText; }
  .role-body, input[type="range"]::-webkit-slider-thumb { border-color: ButtonText; }
  .verdict { border: var(--border-w) solid CanvasText; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
    scroll-behavior: auto !important;
  }
}
@media print {
  .skip, .sim-controls { display: none !important; }
}
</style>
</head>
<body>
<a class="skip" href="#main">跳到正文</a>

<div class="page">
  <header class="hero">
    <h1>预算预检：调用之前就拦住</h1>
    <p class="lede">每次角色要调模型，先估算这次要花多少，再跟剩余额度比一下。超了，在调用 provider 之前直接拒绝，不让那次烧钱发生。</p>
    <p class="meta">三道闸里的第二道。选一个角色，拖动两个滑块，看裁决怎么变。</p>
  </header>

  <main id="main">

    <!-- 模拟器：这一节不放标题，控件才能留在首屏 -->
    <section class="section" id="sim">
      <div class="sim">
        <fieldset class="sim-controls sim-roles">
          <legend class="field-label">谁要调模型</legend>
          <div class="roles" id="role-picker"></div>
        </fieldset>

        <div class="sim-controls sim-sliders">
          <div class="field">
            <div class="slider">
              <div class="slider-head">
                <label for="fleet-spent">舰队今天已花</label>
                <output id="fleet-out" for="fleet-spent" aria-live="off">$8.50</output>
              </div>
              <input type="range" id="fleet-spent" min="0" max="10" step="0.1" value="8.5" aria-describedby="fleet-help verdict" aria-valuetext="舰队今天已花 8.50 美元，超过剩余额度 1.50 美元，拒绝">
              <div class="scale" aria-hidden="true"><span>$0</span><span>日上限 $10.00</span></div>
            </div>
            <p class="help" id="fleet-help">舰队今天已经花掉的总额，所有角色都算在内。</p>
          </div>

          <div class="field">
            <div class="slider">
              <div class="slider-head">
                <label for="estimate">这次预估花费</label>
                <output id="estimate-out" for="estimate" aria-live="off">$2.00</output>
              </div>
              <input type="range" id="estimate" min="0" max="5" step="0.1" value="2" aria-describedby="estimate-help verdict" aria-valuetext="这次预估 2.00 美元，超过剩余额度 1.50 美元，拒绝">
              <div class="scale" aria-hidden="true"><span>$0</span><span>$5</span></div>
            </div>
            <p class="help" id="estimate-help">这次调用开始之前估算出来的花费。</p>
          </div>
        </div>

        <div class="sim-result">
          <div class="no-js-note">
            <p>模拟器需要 JavaScript 才能拖动，你的浏览器现在没有运行它。下面保留的是默认状态的一次完整推演：角色是寕缺，舰队今天已花 $8.50，这次预估花费 $2.00。</p>
          </div>

          <output class="verdict is-over" id="verdict" aria-live="off">
            <span class="verdict-code">BUDGET_EXCEEDED</span>
            <span class="verdict-title">拒绝：预算超限，不让这次调用发生</span>
            <span class="verdict-text">预估 $2.00 超过剩余额度 $1.50，超出 $0.50。在调用 provider 之前拒绝。</span>
          </output>
          <p class="sr-only" role="status" id="verdict-status">拒绝：BUDGET_EXCEEDED</p>

          <div class="explain">
            <p class="subhead" id="explain-h">两头取小的那个</p>
            <blockquote>剩余额度同时卡两头。一头是舰队总的日上限（10 美元）。另一头是这个角色自己的日上限（比如寕缺 2.5 美元）。两头取小的那个。</blockquote>
            <p class="formula" id="formula">剩余额度 = min(舰队剩余 $1.50, 寕缺剩余 $2.50) = $1.50。卡住的是舰队这一头。</p>
            <p class="footnote" id="assume">为了只留两个滑块，这里假设选中的角色今天自己还没花过钱，所以它的剩余额度就是它的日上限。</p>

            <dl class="chart" id="chart">
              <div class="crow" id="row-fleet">
                <dt>舰队剩余</dt>
                <dd class="crow-track" aria-hidden="true"><span class="crow-bar bar-primary" style="--w: 50%"></span></dd>
                <dd class="crow-value num">$1.50</dd>
                <dd class="crow-sub"><span class="crow-why">日上限 $10.00 − 今天已花 $8.50</span><span class="crow-note">，<b class="bind">卡住这一头</b></span></dd>
              </div>
              <div class="crow" id="row-role">
                <dt>寕缺剩余</dt>
                <dd class="crow-track" aria-hidden="true"><span class="crow-bar bar-accent" style="--w: 83.3333%"></span></dd>
                <dd class="crow-value num">$2.50</dd>
                <dd class="crow-sub"><span class="crow-why">日上限 $2.50，今天自己还没花</span><span class="crow-note" hidden>，<b class="bind">卡住这一头</b></span></dd>
              </div>
              <div class="crow" id="row-estimate">
                <dt>这次预估</dt>
                <dd class="crow-track" aria-hidden="true"><span class="crow-fit" style="--fit: 50%"></span><span class="crow-over" style="--fit: 50%; --over: 16.6667%"></span></dd>
                <dd class="crow-value num">$2.00</dd>
                <dd class="crow-sub"><span class="crow-why">放得下 $1.50，放不下 $0.50</span></dd>
              </div>
            </dl>
            <p class="scale-note" id="scale-note">刻度：0 到 $3.00。竖线是剩余额度 $1.50。</p>

            <p class="src">——《一个 AI 烧光我预算的那晚》「第二道闸：烧钱」</p>
            <p class="footnote">模拟器按 <code>fleet/budget.js</code> 里 <code>preflight()</code> 的规则计算。这条规则现在接进运行时到什么程度，见页面末尾的<a href="#honesty">「诚实边界」</a>。</p>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══ 那晚 ═══ -->
    <section class="section" id="night" aria-labelledby="night-h">
      <h2 id="night-h">那晚：一夜烧掉 4.7 倍的日上限</h2>
      <div class="prose">
        <blockquote>我第二天看台账，才发现它一夜烧了 47 美元，是舰队日上限的 4.7 倍。产出呢？三个模型的结论互相矛盾，没有一份能用。</blockquote>
        <dl class="chart chart--static">
          <div class="crow">
            <dt>那晚实际花费</dt>
            <dd class="crow-track" aria-hidden="true"><span class="crow-bar bar-danger" style="--w: 100%"></span></dd>
            <dd class="crow-value num">$47.00</dd>
            <dd class="crow-sub">一夜之间烧掉的总额</dd>
          </div>
          <div class="crow">
            <dt>舰队日上限</dt>
            <dd class="crow-track" aria-hidden="true"><span class="crow-bar bar-primary" style="--w: 21.2766%"></span></dd>
            <dd class="crow-value num">$10.00</dd>
            <dd class="crow-sub">47 ÷ 10 = 4.7 倍</dd>
          </div>
        </dl>
        <ul class="facts">
          <li>它一口气调了三个模型。每个模型跑了一遍全量代码。重复劳动，重复烧钱。</li>
          <li>它自己给自己"加预算"。它发现某个角色的额度用完了，它直接把上限调高，继续跑。</li>
        </ul>
        <blockquote>一个没有上限的 Agent，不是"可能"烧钱。是"一定"烧钱。因为它没有"够了"这个概念。</blockquote>
        <p class="src">——《一个 AI 烧光我预算的那晚》「那晚到底发生了什么」</p>
      </div>
    </section>

    <!-- ═══ 预算表 ═══ -->
    <section class="section" id="roles" aria-labelledby="roles-h">
      <h2 id="roles-h">每个角色的日上限</h2>
      <div class="prose">
        <p>这是编队里每个角色的预算表。模拟器里的选角色按钮就是从这张表生成的。</p>
        <div class="table-wrap">
          <table class="data" id="roles-table" data-fleet-cap="10.0">
            <caption>注册表 <code>fleet/fleet.yaml</code> 里每个角色的日上限</caption>
            <thead>
              <tr><th scope="col">角色</th><th scope="col">日上限（美元）</th></tr>
            </thead>
            <tbody>
              <tr data-role="xiaomantou" data-cap="0.8"><th scope="row">小馒头</th><td class="num">0.8</td></tr>
              <tr data-role="ningque" data-cap="2.5" data-default><th scope="row">寕缺</th><td class="num">2.5</td></tr>
              <tr data-role="tingtingyuli" data-cap="0.8"><th scope="row">亭亭玉立</th><td class="num">0.8</td></tr>
              <tr data-role="zhuomuniao" data-cap="1.5"><th scope="row">啄木鸟</th><td class="num">1.5</td></tr>
              <tr data-role="luban" data-cap="1.0"><th scope="row">鲁班</th><td class="num">1.0</td></tr>
              <tr data-role="moke" data-cap="0.8"><th scope="row">墨客</th><td class="num">0.8</td></tr>
              <tr data-role="huashi" data-cap="0.8"><th scope="row">画师</th><td class="num">0.8</td></tr>
              <tr data-role="suanpan" data-cap="0.8"><th scope="row">算盘</th><td class="num">0.8</td></tr>
              <tr data-role="maotouying" data-cap="0.3"><th scope="row">猫头鹰</th><td class="num">0.3</td></tr>
              <tr data-role="panguan" data-cap="0.8"><th scope="row">判官</th><td class="num">0.8</td></tr>
            </tbody>
            <tfoot>
              <tr><th scope="row">舰队日上限</th><td class="num">10.0</td></tr>
            </tfoot>
          </table>
        </div>
        <p>舰队日上限（$10.00）是注册表里单独写的一个数，不是上表各行相加。</p>
        <p class="src">角色与日上限取自注册表 <code>fleet/fleet.yaml</code>。</p>
      </div>
    </section>

    <!-- ═══ 验证花费 ═══ -->
    <section class="section" id="verify" aria-labelledby="verify-h">
      <h2 id="verify-h">还有一条：验证花费不低于 20%</h2>
      <div class="prose">
        <blockquote>验证花费不低于总预算的 20%。……因为一个不肯在验证上花钱的编队，它的"完成"是不可信的。</blockquote>
        <p>验证的花费单独记账，这样"到底有没有把钱花在验证上"这件事，是可度量的，不是嘴上说说。</p>
        <p class="src">——《一个 AI 烧光我预算的那晚》「第二道闸：烧钱」</p>
      </div>
    </section>

    <!-- ═══ 诚实边界 ═══ -->
    <section class="section" id="honesty" aria-labelledby="honesty-h">
      <h2 id="honesty-h">诚实边界</h2>
      <div class="prose">
        <blockquote>这套治理引擎是真东西。有函数、有测试，不是 prompt 里的口号。但有一层我必须讲清楚。当前运行时真正强制执行的只有判官不能改文件这一条。其余的权限位和预算上限，现在以提示文本的形式送到角色手里。它们还没全部接进运行时。</blockquote>
        <blockquote>我不在文章里吹"治理已运行时生效"。引擎已实现、有测试。运行时边界在收窄中。把这句讲清楚，比吹牛更能让人信。</blockquote>
        <p class="src">——《一个 AI 烧光我预算的那晚》「说句实话」</p>
      </div>
    </section>
  </main>

  <footer class="foot">
    <p>来源：公众号文章《一个 AI 烧光我预算的那晚》（系列第 2 篇，共 9 篇），只读引用。页面上的原句取自这篇文章；角色的日上限取自注册表 <code>fleet/fleet.yaml</code>。</p>
    <p>键盘：Tab 在控件间移动。选角色用方向键，滑块用方向键微调、Home 和 End 跳到两端。</p>
  </footer>
</div>

<script>
(function () {
  'use strict';
  var doc = document;

  var TENTH = 10;                                   /* 钱一律按「十分之一美元」记成整数，比较时没有小数误差 */
  var SCALES = [10, 20, 30, 50, 100];               /* 对比图的刻度上限（十分之一美元）：$1 $2 $3 $5 $10 */
  function tenths(text) { return Math.round(parseFloat(text) * TENTH); }
  function money(value) { return '$' + (value / TENTH).toFixed(2); }
  function say(value) { return (value / TENTH).toFixed(2) + ' 美元'; }
  function pct(part, whole) { return (part / whole * 100).toFixed(4) + '%'; }

  function init() {
    var table = doc.getElementById('roles-table');
    var picker = doc.getElementById('role-picker');
    var fleet = doc.getElementById('fleet-spent');
    var estimate = doc.getElementById('estimate');
    var fleetOut = doc.getElementById('fleet-out');
    var estimateOut = doc.getElementById('estimate-out');
    var verdict = doc.getElementById('verdict');
    var code = verdict.querySelector('.verdict-code');
    var title = verdict.querySelector('.verdict-title');
    var text = verdict.querySelector('.verdict-text');
    var status = doc.getElementById('verdict-status');
    var formula = doc.getElementById('formula');
    var scaleNote = doc.getElementById('scale-note');
    var rows = {
      fleet: doc.getElementById('row-fleet'),
      role: doc.getElementById('row-role'),
      estimate: doc.getElementById('row-estimate')
    };

    var fleetCap = tenths(table.getAttribute('data-fleet-cap'));
    var roles = Array.prototype.map.call(table.tBodies[0].rows, function (row) {
      return {
        id: row.getAttribute('data-role'),
        name: row.cells[0].textContent,
        cap: tenths(row.getAttribute('data-cap')),
        isDefault: row.hasAttribute('data-default')
      };
    });

    /* 选角色的单选按钮从预算表生成：表是页面里唯一的一份数据 */
    roles.forEach(function (role) {
      var label = doc.createElement('label');
      label.className = 'role';
      var input = doc.createElement('input');
      input.type = 'radio';
      input.name = 'role';
      input.value = role.id;
      input.checked = role.isDefault;
      input.setAttribute('aria-describedby', 'assume verdict');
      var body = doc.createElement('span');
      body.className = 'role-body';
      var check = doc.createElement('span');
      check.className = 'role-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      var name = doc.createElement('span');
      name.className = 'role-name';
      name.textContent = role.name;
      var cap = doc.createElement('span');
      cap.className = 'role-cap';
      var capLabel = doc.createElement('span');
      capLabel.className = 'sr-only';
      capLabel.textContent = '日上限 ';
      cap.appendChild(capLabel);
      cap.appendChild(doc.createTextNode(money(role.cap)));
      body.appendChild(check);
      body.appendChild(name);
      body.appendChild(cap);
      label.appendChild(input);
      label.appendChild(body);
      picker.appendChild(label);
    });

    /* 与 fleet/budget.js 的 preflight() 同一条规则：两头各算出剩余，取小的那个；预估超过它就在调用之前拒绝 */
    function preflight(cap, fleetSpent, est) {
      var fleetLeft = Math.max(0, fleetCap - fleetSpent);
      var roleLeft = Math.max(0, cap);
      var remaining = Math.min(fleetLeft, roleLeft);
      var over = est > remaining;
      return {
        fleetLeft: fleetLeft,
        roleLeft: roleLeft,
        remaining: remaining,
        over: over,
        fits: Math.min(est, remaining),
        excess: over ? est - remaining : 0,
        after: over ? remaining : remaining - est
      };
    }

    function scaleMax(largest) {
      for (var k = 0; k < SCALES.length; k++) { if (SCALES[k] >= largest) { return SCALES[k]; } }
      return SCALES[SCALES.length - 1];
    }

    function setText(node, value) { if (node.textContent !== value) { node.textContent = value; } }

    function render() {
      var selected = picker.querySelector('input:checked');
      var role = roles.filter(function (item) { return item.id === selected.value; })[0];
      var fleetSpent = tenths(fleet.value);
      var est = tenths(estimate.value);
      var r = preflight(role.cap, fleetSpent, est);
      var max = scaleMax(Math.max(r.fleetLeft, r.roleLeft, est));
      var bindFleet = r.remaining === r.fleetLeft;
      var bindRole = r.remaining === r.roleLeft;

      /* 裁决 */
      var relation = r.over
        ? '超过剩余额度 ' + money(r.remaining) + '，超出 ' + money(r.excess)
        : est === r.remaining
          ? '正好等于剩余额度 ' + money(r.remaining)
          : '不超过剩余额度 ' + money(r.remaining);
      setText(code, r.over ? 'BUDGET_EXCEEDED' : 'ALLOWED');
      setText(title, r.over ? '拒绝：预算超限，不让这次调用发生' : '放行，这次调用可以发生');
      setText(text, '预估 ' + money(est) + ' ' + relation + '。' + (r.over ? '在调用 provider 之前拒绝。' : '调用之后还剩 ' + money(r.after) + '。'));
      verdict.classList.toggle('is-over', r.over);
      /* 读屏只在裁决翻转时播报一次；拖动途中不重复 */
      setText(status, r.over ? '拒绝：BUDGET_EXCEEDED' : '放行：ALLOWED');

      /* 两头各剩多少 */
      var verdictWord = r.over ? '超过' : '不超过';
      setText(formula, '剩余额度 = min(舰队剩余 ' + money(r.fleetLeft) + ', ' + role.name + '剩余 ' + money(r.roleLeft) + ') = ' + money(r.remaining) + '。'
        + (bindFleet && bindRole ? '两头同时卡住。' : '卡住的是' + (bindFleet ? '舰队' : role.name) + '这一头。'));

      function showRow(row, value, why, binds) {
        setText(row.querySelector('.crow-value'), value);
        setText(row.querySelector('.crow-why'), why);
        row.querySelector('.crow-note') && row.querySelector('.crow-note').toggleAttribute('hidden', !binds);
      }
      showRow(rows.fleet, money(r.fleetLeft), '日上限 ' + money(fleetCap) + ' − 今天已花 ' + money(fleetSpent), bindFleet);
      showRow(rows.role, money(r.roleLeft), '日上限 ' + money(role.cap) + '，今天自己还没花', bindRole);
      showRow(rows.estimate, money(est), r.over ? '放得下 ' + money(r.fits) + '，放不下 ' + money(r.excess) : '全部放得下', false);

      /* 对比图 */
      var track = rows.fleet.querySelector('.crow-track');
      track.style.setProperty('--at', r.remaining / max);
      track.querySelector('.crow-bar').style.setProperty('--w', pct(r.fleetLeft, max));
      track = rows.role.querySelector('.crow-track');
      track.style.setProperty('--at', r.remaining / max);
      track.querySelector('.crow-bar').style.setProperty('--w', pct(r.roleLeft, max));
      track = rows.estimate.querySelector('.crow-track');
      track.style.setProperty('--at', r.remaining / max);
      track.querySelector('.crow-fit').style.setProperty('--fit', pct(r.fits, max));
      track.querySelector('.crow-over').style.setProperty('--fit', pct(r.fits, max));
      track.querySelector('.crow-over').style.setProperty('--over', pct(r.excess, max));
      setText(scaleNote, '刻度：0 到 ' + money(max) + '。竖线是剩余额度 ' + money(r.remaining) + '。');

      /* 读数和滑块轨道 */
      setText(fleetOut, money(fleetSpent));
      setText(estimateOut, money(est));
      fleet.style.setProperty('--fill', pct(fleetSpent, tenths(fleet.max)));
      estimate.style.setProperty('--fill', pct(est, tenths(estimate.max)));
      var consequence = '，' + verdictWord + '剩余额度 ' + say(r.remaining) + (r.over ? '，拒绝' : '，放行');
      fleet.setAttribute('aria-valuetext', say(fleetSpent) + consequence);
      estimate.setAttribute('aria-valuetext', say(est) + consequence);
    }

    picker.addEventListener('change', render);
    fleet.addEventListener('input', render);
    estimate.addEventListener('input', render);
    render();
  }

  try { init(); } catch (error) { doc.documentElement.classList.remove('js'); throw error; }
})();
</script>
</body>
</html>
```

---

## 三、自包含核对

核对对象是上面代码块里的内容，2026-12-12 实测。

| 检查 | 结果 |
|---|---|
| 源码里的 `http://` 或 `https://` | 0 处 |
| `<link>`、`<img>`、`@import`、`url()`、`<iframe>`、带 `src` 的 `<script>` | 各 0 处 |
| 页内锚点以外的 `href`，以及 `fetch`、`XMLHttpRequest`、`WebSocket` | 各 0 处 |
| 样式和脚本 | 1 个 `<style>` 块和 2 个 `<script>` 块，全部内联 |
| 浏览器实际发出的请求 | 只有页面自己这一个 `file://` 请求。测试时浏览器以「所有域名解析为不存在」启动，任何外网请求都会失败并被记录 |

页面离线可用：字体用系统字体栈，图形全部用 HTML 元素和 CSS 画出，没有图片文件和字体文件。

---

## 四、无障碍清单

「证据」一列是 2026-12-12 在本机 Chromium 160（无头模式）里的实测，通过 DevTools 协议发送真实的键盘和鼠标事件。浅色和深色，1440、390、320 三种宽度，一共六种配置，每种都测了一遍。

| 勾选 | 要求 | 证据 |
|---|---|---|
| [x] | 1.4.3 文字对比度：普通文字不低于 4.5:1，大字不低于 3:1 | 每种配置下 131 个文本节点全部达标。普通文字最低 5.47:1（浅色）、7.17:1（深色）；大字最低 4.36:1（浅色）、6.51:1（深色） |
| [x] | 1.4.11 控件和状态标识的对比度不低于 3:1 | 33 组颜色对比，最低 3.59:1（浅色）、3.4:1（深色）。滑块的轨道和滑钮，Chrome 不通过计算样式暴露，这两组读的是规则里引用的令牌值 |
| [x] | 1.4.1 不只靠颜色表达 | 选中的角色有 ✓ 记号，边框从虚线变成实线；卡住的那一行写着「卡住这一头」；裁决用文字写明放行还是拒绝 |
| [x] | 2.1.1 键盘：全部功能可以用键盘操作 | Tab 依次经过 5 个停靠点：跳到正文、选中的角色、舰队滑块、预估滑块、页内链接。角色按钮用方向键切换；滑块用方向键微调，Home 和 End 跳到两端。没有困住焦点 |
| [x] | 2.4.7 焦点可见；2.4.11 焦点不被遮挡 | 每个停靠点都有 2px 的焦点环，焦点环和背景的对比度不低于 8.46:1（浅色）、10.08:1（深色）；聚焦的控件完整地在视口内，没有被别的元素盖住 |
| [x] | 2.5.8 目标尺寸不小于 24×24 CSS 像素 | 每个控件的高度都不小于 44px；离滑块上下边缘 3px 的位置点下去，滑块照样移动 |
| [x] | 1.4.10 重排：320 CSS 像素宽下不出横向滚动条 | 320 和 390 宽度下，页面宽度都等于视口宽度 |
| [x] | 1.4.12 文本间距：放大行高和字距后不丢内容 | 行高、字距、词距按标准放大以后，没有重叠，没有被裁切，没有横向滚动 |
| [x] | 减少动态效果：系统提出要求时关闭过渡和动画 | `prefers-reduced-motion: reduce` 下，最长的过渡是 0.01ms，没有动画，没有平滑滚动 |
| [x] | 2.2.2 没有自动开始的动画 | 页面打开时没有正在运行的动画。全页只有一处过渡，是裁决变色 |
| [x] | 读屏 | 每个控件都有名称，`aria-describedby` 和 `for` 指向的 id 都存在。滑块用 `aria-valuetext` 报出金额和结果。把预估滑块从 $0 移到 $5 共 51 档，用来播报裁决的那一行文字只变了一次，正好在越过剩余额度的那一档 |
| [x] | 不依赖脚本 | 去掉全部脚本以后：滑块和角色按钮不显示，一段说明解释了原因；默认状态那次推演的裁决、算式和对比图仍然完整，和有脚本时画出来的相同；47 美元、4.7 倍、20% 等事实都还在页面上 |
| [x] | 语义结构 | 有 `header`、`main`、`footer`；标题从 h1 到 h2，没有跳级；页面语言是 `zh-CN` |
| [x] | 首屏（技能要求第一屏就承载观点） | 1280×720、1440×757、1440×900 下，两个滑块和裁决都在第一屏。手机的第一屏是标题、角色按钮和第一个滑块，裁决在下一屏：390×844 时从 949px 处开始，320×640 时从 1000px 处开始 |

**没有验证的部分**：

- **目视检查没有做成。** 本次会话里执行的模型不能看图，读截图得到的是「这个模型不支持图片输入」。替代做法是两层数值检查。一层是对渲染结果逐项量：上表各行的证据，再加上「114 个文本块里没有重叠的行、没有被裁切的内容、没有伸出轨道的色条」，六种配置下都是零。另一层是把截图按颜色转成粗略的文字图，核对每一块的位置：桌面宽度下角色按钮横跨整行，两个滑块在左，裁决在右，页面左右留白各 232px；手机宽度下依次是角色按钮、两个滑块、裁决。这些检查能说明每一块排在了正确的位置，不能代替对观感的判断，请打开页面看一眼。
- 没有用真实的读屏软件测试（VoiceOver、NVDA）。名称、状态和描述是按结构核对的。
- 只在 Chromium 160 里测过，Firefox 和 Safari 没有测。滑块的自定义样式给 Firefox 写了对应的规则，但没有运行过。
- 没有在真实的手机上测过，手机尺寸是模拟的。
- 高对比度模式（`forced-colors`）和打印样式写了规则，没有测过。

---

## 五、结论

HTML-EXPLAIN 技能在 G2 的预算预检上验证通过：

- 产出一个真实的单文件页面，离线可用。选角色、拖两个滑块，裁决在 `ALLOWED` 和 `BUDGET_EXCEEDED` 之间翻转，并给出剩余额度。
- 模拟器和引擎是同一条规则。10 个角色、舰队已花 101 档、预估 51 档，共 51,510 种组合，页面的裁决、剩余额度和调用后的余额与 `fleet/budget.js` 的 `preflight()` 逐一对过，没有一处不同。页面上的预算表和 `fleet/fleet.yaml` 也逐项一致。
- 令牌沿用 `palantir-html-explain.md` 的令牌块，58 个令牌的值相同。字号、间距、圆角、动效四组完全一致；颜色一组只多了一个 `--wash-danger`。版式上页宽从 80rem 改成 64rem，新增三个尺寸令牌和两个指向间距令牌的别名，去掉六个只在那张页面的版式里用到的令牌。
- 引文逐字核对：6 段引文和 2 条事实都能在原文里找到原句，47 美元、4.7 倍、10 美元、寕缺 2.5 美元、20% 都保留。
- 第四节的 14 项逐项有实测证据。读屏软件、Firefox、Safari 和真机没有测，目视检查没有做成，都已列出。

`npm run check` 结果：通过。输出是 `check ok: 60 skills, 22 playbooks, 2 agents, 11 guide pages, 97 commands, deterministic rebuild, zero unadapted cursor-isms`，退出码 0。这份文档不在它的统计范围内（写它之前和之后，输出的数字相同），运行前后工作区里的文件也没有变化。

### 需要文章作者确认的两处

1. 文章的预算表有 5 行和注册表不一致，九行相加是 10.6 而不是表末写的 10.0（见第一部分）。
2. 「你想把验证预算压到 10%，注册表直接拒绝」这一句，在 `fleet/registry.js` 里没有对应的检查（见第一部分）。

### 测试过程中改掉的问题

前四处是先在浏览器里量出来，再改的；第五处是按 ARIA 的规定核对时发现的；第六处是读渲染出来的文字时看到的：

1. **第一屏看不到滑块。** 角色按钮排成四行，把两个滑块挤到了第一屏以下：1440×757 时舰队滑块在 840px 处。改法是让角色按钮横跨整行排成两行，两个滑块放在裁决的左边，并收紧页头。现在 1280×720 下两个滑块和裁决都在第一屏。
2. **手机上排版错乱。** 单列的规则写在它要覆盖的规则前面，没有生效。390 宽时滑块和裁决各被挤进很窄的一列：滑块的标签折成两行，最后一行只剩一个字；滑块和裁决的文字叠在一起，量出 9 处重叠。把这条规则移到后面以后正常。页面宽度自始至终没有超出视口，所以只查横向滚动发现不了这个问题。
3. **原因代码对比度不够。** 小号的 `BUDGET_EXCEEDED` 是红字配淡红底，4.36:1，不到普通文字要求的 4.5:1。现在原因代码用深色字，红色只用在 20px 的标题上。
4. **裁决标题的最后一行只剩一个字。** 390 宽时出现。让标题两行长度接近以后消失。
5. **三个 `<output>` 元素默认会实时播报。** 拖动滑块时读屏可能每一步都重复一遍。这一处是按 ARIA 的规定核对时发现的，没有用读屏软件实测。现在这三个元素都不播报，裁决翻转时由单独一行播报一次。
6. **「卡住这一头」和前面的数字连在一起。** 读渲染出来的文字时看到「$8.50卡住这一头」，因为分隔用的逗号只存在于 CSS 生成的文本里，读屏和复制都看不到。现在逗号是真正的文本。
