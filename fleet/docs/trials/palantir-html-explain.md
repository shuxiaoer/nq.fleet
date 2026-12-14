# HTML-EXPLAIN 技能验证 — Palantir 对标洞察（可交互单页 · 四个结构）
<!-- lint: no-author-required -->

> 验证项: REQ-EXP-HTML-001（场景「话题转可交互 HTML」）· 技能: `html-explain` · 执行: Sisyphus-Junior（按 `fleet/agents.js` 里画师的 Stitch DESIGN.md 方法论执行）
> 来源: ontonexus `docs/50-insights/palantir/palantir-insight.md` v3.0（2026-12-09，4823 行；只读引用，原文一字未改）
> 说明: 这是 HTML-EXPLAIN 技能第二次落地。第一次（`html-explain-sample.md`）是一个滑块。这次把一篇长文的四个关键结构做成滚动叙事页：左边的图钉在屏幕上，右边读说明，滚动时图跟着切换。页面不是全文镜像，只讲四个结构。

---

## 一、原文（四个结构的源文）

下面的引文逐字取自原文（表头从简），行号按 2026-12-12 的文件。页面上的每个数字、名称和 ✅/⚠️ 都能在这里或它标出的章节里找到。

### 1. 产品版图（Part 2 §2.1、Part 4 §4.1）

> AIP（生成式 AI 平台）+ Foundry（数据运营平台）+ Apollo（持续交付平台）构成企业操作系统，300+ 微服务跑在高可用 autoscaling compute mesh 上，行业产品（含 Hospital Operations）在其上延伸。
> —— §2.1 图解读（L188，✅ Architecture Center）

> | 平台 | 一句话 | 位置 |
> | **Foundry** | 数据 + 本体 + 应用的操作系统 | L1–L4（数据、内核、工具链、应用）+ L6 治理 |
> | **AIP** | 建在本体之上的生成式 AI 效应层 | L5（并复用 L3 的工具链与 L6 的治理） |
> | **Apollo** | 把上面两个平台持续交付到任意环境的控制面 | L0 的交付子平面（+ 发布治理） |
> —— §4.1.1（L1672–1674）

另有三句进了页面：「L5 → L3 → L2，L5 没有到 L1 的边。AIP 拿不到原始表，只能经本体（对象/链接/动作/查询函数）看世界。」（§4.1.2，L1710）；「医疗是"被平台能力顺带吃掉"的行业，医院客户拿到的是一套"通用本体 + 行业模板"」（§2.1，L195）；「OntoNexus 用开放标准（A2A/FHIR/MCP）替代专有协议，这是"轻量 Palantir"的定位差异」（§2.1，L189）。

### 2. 本体架构（Part 3 §3.1）

> "The Palantir **Ontology** is an **operational layer** for the organization. … In many settings, the Ontology serves as a **digital twin** of the organization, containing both the **semantic elements**（objects, properties, links）and **kinetic elements**（actions, functions, dynamic security）."
> —— §3.1.1（L713，✅ Foundry 文档原文）

> | 维度 | 内容 | 说明 |
> | **Data** | Objects / Properties / Links | 把 ERP、CRM、工业库、GIS、实时传感器、文档统一为"名词" |
> | **Logic** | 业务规则 / ML / LLM 函数 / 多步编排 | 为每个 Action 或 Object 提供可演进逻辑 |
> | **Action** | 简单事务 → 多步写回 | "动词"：把决策写回操作系统与边缘系统（实时） |
> | **Security** | 行/列级、marking、purpose | 动态安全贯穿 data/logic/action；人类与 Agent 同受约束 |
> —— §3.1.2 四重集成（L728–733）

六个构件（Object types / Properties / Link types / Action types / Functions / Interfaces，L715–722）和三支柱（Language / Engine / Toolchain，L739–741）在页面里原样列出，这里不重复。

### 3. 机制（Part 3 §3.4、Part 4 §4.4、Part 8 §8.2）

> **Foundry 的本质不是"N 个微服务"，而是一条围绕「声明式语义制品」的编译器 / 运行时工具链**——本体被当作**可编译的源码**（definition → build → definition file + SDK + backend implementation），运行时再把它**实例化成可查 / 可写 / 可授权的对象库**。
> —— §3.4.0（L1162–1164）

> **Palantir 卖的不是本体编辑器，是一条链：定义 → 编译 → SDK → 后端实现 → 治理评审。**
> —— §8.2.0（L3518）

页面的五步走的就是 §8.2.0 这条链。每步的内容取自 §4.4.1 的产物链（L1998–2009，✅ 专利 US 2026/0236234 A1 claim 1）和 §3.4.3 的多目标降级（L1230–1244）；每步末尾的「OntoNexus · 2026-12-02 实码」取自 §8.6.1 的差距表（L4120–4126）。

### 4. 追赶（Part 8 §8.1.2.1）

> | | 第 1 列 | 第 2 列 | 第 3 列 |
> | 第 1 行 | Analytics | Agents & Automations | **Product Delivery**（B2B / HIGH SIDE / EDGE） |
> | 第 2 行 | Ontology Language | Ontology Engine | Ontology Toolchain |
> | 第 3 行 | Data Services | Logic Services | Workflow Services |
>
> 横切六类：Storage · Compute · Networking ｜ Workspace · Security · Governance；底座：**Apollo**。
> —— §8.1.2.1（L3131–3137，✅ 图 `palantir-nine-grid.png`）

> **Product Delivery 这一格是我们的非对称优势。**Palantir 用 B2B/high-side/edge 三个渠道芯片表达它；我们用 Connect + 离线包表达。优先级上，不应该去补 Engine 的"面子"，而应该把 Product Delivery 做成"里子"。
> —— §8.1.2.1（L3153）

九格各自的「我们的现状」和「判断」（L3143–3151）逐字放在页面的格子和详情里，⚠️ 的有无也照原文。

---

## 二、调研（先查资料，再动手）

引用的英文句子都在 2026-12-12 直接取回原页面核对过。

| 问题 | 结论 | 出处 |
|---|---|---|
| 什么是滚动叙事 | "'Scrollytelling' is when content (e.g., a graphic) is revealed or changed as the user scrolls. It does not alter scroll behavior, but simply monitors it." 同文把 scrolljacking（用脚本改浏览器的滚动）列为反面做法 | The Pudding, *How to implement scrollytelling with six different libraries*, https://pudding.cool/process/how-to-implement-scrollytelling/ |
| 用什么版式 | "the sticky graphic pattern, whereby the graphic scrolls into view, becomes "stuck" for a duration of steps, then exits and "unsticks" when the steps conclude"。两种排法："the classic side-by-side approach" 和 "the text overlay approach" | The Pudding, *Easier scrollytelling with position sticky*, https://pudding.cool/process/scrollytelling-sticky/ |
| DOM 怎么搭 | "two main elements, the graphic container `.scroll__graphic` and the text container `.scroll__text`"，每个 `.step` 用来 "trigger the graphic to change" | The Pudding, *An Introduction to Scrollama.js*, https://pudding.cool/process/introducing-scrollama/ |
| 什么时候不该用 | 只有当 "the transitions are truly meaningful, and not just something to make it pop" 才值得让滚动驱动变化 | The Pudding, *Responsive scrollytelling best practices*, https://pudding.cool/process/responsive-scrollytelling/ |
| 滚动要守什么 | "Prefer scrolling to clicking"、"Allow rapid, incremental, reversible scrolling"、"Support standard keyboard controls" | Mike Bostock, *How To Scroll*, https://bost.ocks.org/mike/scroll/ |
| 正文要不要做滚动触发的动画 | 不要。NN/g 的建议是把这类动画 "use … for secondary, supporting content rather than for the main bodies of text" | Nielsen Norman Group, *Scroll-Triggered Text Animations Delay Users*, https://www.nngroup.com/articles/scroll-animations/ |
| 劫持滚动有什么后果 | "The majority of our study participants were at least mildly disoriented by scrolljacking" | Nielsen Norman Group, *Scrolljacking 101*, https://www.nngroup.com/articles/scrolljacking-101/ |
| 读屏和键盘用户怎么办 | "Some users may scroll in steps … Make sure crucial information isn't missed."；动画用 "media query screen and (prefers-reduced-motion: no-preference) to apply the animation as a progressive enhancement" | NRK 案例研究, Chrome for Developers, https://developer.chrome.com/blog/nrk-casestudy |
| CSS 滚动驱动动画怎么探测 | "Use `@supports ((animation-timeline: scroll()) and (animation-range: 0% 100%))` to check for support"；脚本不运行时内容 "stay visible if the script doesn't run" | Chrome, *Scrollytelling*（Modern Web Guidance）, https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/scrollytelling |
| `scroll()` 是什么 | "The scroll() CSS function can be used with the animation-timeline property to create an anonymous scroll progress timeline, defining the scroller and axis of the timeline." MDN 标为 Baseline 2026 | MDN, *scroll()*, https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/animation-timeline/scroll |
| 哪些浏览器支持 | Chrome 115 起支持（stable 公告日期 2023-07-18）；Safari 26.0 "Added support for Scroll-driven Animations"（2025-09-15）；Firefox 159 "Scroll-driven animations are now enabled by default"（2026-10-27） | Chrome Releases, https://chromereleases.googleblog.com/2023/07/stable-channel-update-for-desktop.html ；Apple, *Safari 26 Release Notes*, https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes ；MDN, *Firefox 159 release notes for developers*, https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/159 |
| 减少动态效果怎么写 | "define static styles, and then include a media query that only applies when the user has not set the reduced motion preference" | W3C, *C39: Using the CSS prefers-reduced-motion query to prevent motion*, https://www.w3.org/WAI/WCAG22/Techniques/css/C39 |
| 九宫格用表格还是 grid 角色 | "authors are strongly encouraged to use a native HTML `table` element whenever possible" | W3C APG, *Table Pattern*, https://www.w3.org/WAI/ARIA/apg/patterns/table/ |
| 步骤指示器用什么属性 | `aria-current` 的 step 值用于 "a link within a step indicator for a step-based process" | W3C, *WAI-ARIA 1.2*, https://www.w3.org/TR/wai-aria-1.2/#aria-current |
| 切换时要不要播报 | 播报区要克制："Frequent interruptions inhibit usability for people with visual and cognitive disabilities" | W3C APG, *Alert Pattern*, https://www.w3.org/WAI/ARIA/apg/patterns/alert/ |

没有查到的两件事，如实记录：

- The Pudding 2016 年那篇 *Scrollytelling: Unraveling the design pattern* 现在打不开（`https://pudding.cool/2016/03/scrollytelling/` 返回 404，Wayback Machine 没有存档），所以没有引用它。
- caniuse 上 `animation-timeline` 的全局支持率没有复核（站点拒绝自动取数）。上表的版本号来自浏览器厂商自己的发布说明。

---

## 三、设计决定

### 令牌：沿用画师已有的一组色值

nq.fleet 里已经有一组通用的色值：`fleet/skills/html-explain/SKILL.md` 的示例、`tools/nq.fleetcli/pr_explain.py` 的 `:root`、`scripts/wechat-publish.mjs` 和 `assets/*.svg` 用的是同一组。页面直接沿用，没有另起一套色板。

| 令牌 | 浅色值 | 在仓库里的出处 | 页面里的含义 |
|---|---|---|---|
| `--primary` | `#1d445b` | SKILL.md 示例、`pr_explain.py` | Palantir 的平台（主题） |
| `--accent` | `#484281` | 同上 | 交互：链接、选中、焦点环 |
| `--danger` | `#c0392b` | SKILL.md 示例、公众号样式里的代码色 | 缺口 |
| `--strong` | `#17695c` | `#7fd1c0` 同色相的深色变体 | OntoNexus（我们） |
| `--bg` / `--surface` / `--panel` | `#f7faff` / `#eef2f7` / `#f4f6f8` | SKILL.md 示例、公众号样式 | 页面底 / 图形底 / 引文底 |
| `--heading` / `--body` / `--muted` | `#16243a` / `#3a3f4a` / `#5a6270` | 公众号样式 | 标题 / 正文 / 次要文字 |
| `--border` / `--control-border` | `#d7dde5` / `#767f8e` | `#d7dde5` 来自公众号样式；`#767f8e` 是新取的灰蓝，用来让控件边界达到 3:1 | 装饰细线 / 控件边界 |

深色模式沿用 `explainer-video-sample.md` 已经用过的品牌深色配对：`#060812` 底、`#7fd1c0` 强调、`#f7faff` 正文。

新增的值只有两类，都有明确用途：

1. 同一色相的明度变体，给深色模式和文字对比度用（例如 `--strong` 的浅色值 `#17695c`、深色模式下的 `--accent: #b8b2ea`）。
2. 半透明的底色（`--wash-primary` 等），用来做选中和悬停的淡底。

间距、圆角、字号、动效时长也都在同一个 `:root` 块里定义，组件只引用变量。字体只有一套系统字体栈：离线单文件带不了字体文件。

### 版式：钉住的图 + 滚动的说明

每个结构一节，节内两栏：左边是图（钉在屏幕上），右边是说明。读者滚动说明，图跟着换。窄于 760px 时改成单列，图钉在顶部；结构 2 和结构 4 的图比较高，在手机上不钉。这是 The Pudding 说的 "classic side-by-side approach"。

页面只有一处 CSS 滚动驱动动画：顶部的阅读进度条。它包在 `@supports ((animation-timeline: scroll()) and (animation-range: 0% 100%))` 和 `prefers-reduced-motion: no-preference` 里，不支持或要求减少动态效果时不显示。

### 一个结构一个控件

技能文件里没有叫 layout-pattern 的表，对应的是它的 Interaction patterns 表（五类：滑块、开关、步骤、并排对比、动起来的数字）。四个结构各用其中一类，正好是技能建议的上限（约 4 个控件）：

| 结构 | 技能表里的类型 | 页面上的控件 | 默认状态已经说明的事 | 交互揭示什么 |
|---|---|---|---|---|
| 1 产品版图 | 选一条路（步骤） | 堆叠图里的每个模块都是链接，配「上一步 / 下一步」，共 7 步 | 三个平台组成企业操作系统 | 点某个平台、心脏、行业产品或 OntoNexus 对标，看它各自的角色 |
| 2 本体架构 | 切换一个状态（开关） | 四个原生复选框，各管一重集成 | 四重集成全开 | 关掉一重，看剩下什么 |
| 3 机制 | 选一条路（步骤） | 五个节点的编译链，配「上一步 / 下一步」 | 整条链和第一步 | 逐步看每一步的输入和产物，以及 OntoNexus 在这一步的差距 |
| 4 追赶 | 并排对比 | 3×3 表格，每格一个原生单选按钮，下方是详情 | Product Delivery 一格被选中（非对称优势） | 悬停预览任一格，点选或用方向键选定 |

调研之后放弃的两个做法：

- 正文不做滚动触发的淡入。NN/g 的结论是这类动画应该用在次要内容上，不应加在正文上。
- 九宫格不用 `aria-pressed` 做单选。APG 的工具栏示例把单选做成 radio 组，`aria-pressed` 只用于各自独立的开关。

---

## 四、产物（可交互单页 HTML）

单文件，内联 CSS 和 JS，没有外部请求。共 1049 行，sha256 `709b39298c79da38…`；第九节的测试跑的就是这份内容。打开方式：把下面代码块里的内容另存为 `palantir-html-explain.html`，双击打开。

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="description" content="《Palantir 对标洞察》的四个关键结构（产品版图、本体架构、机制、追赶）做成的可交互图解。单文件，离线可用。">
<title>Palantir 对标洞察 · 四个结构（可交互图解）</title>
<script>document.documentElement.classList.add('js');</script>
<style>
/* ───── 令牌：画师 Stitch 令牌体系 ─────
   颜色沿用 nq.fleet 既有的一组色值（fleet/skills/html-explain/SKILL.md 的示例、tools/nq.fleetcli/pr_explain.py、
   scripts/wechat-publish.mjs、assets/*.svg 用的是同一组）：#1d445b / #484281 / #c0392b / #3a3f4a / #f7faff / #eef2f7 / #7fd1c0。
   新增的只有同一色相的明度变体（给深色模式和文字对比度用），没有引入新的色相。
   语义：primary = Palantir（主题）· strong = OntoNexus（我们）· accent = 交互 · danger = 缺口。 */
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
  --page-max: 80rem;
  --measure: 38rem;
  --border-w: 1px;
  --focus-w: 2px;
  --tap: 44px;
  --underline-offset: .16em;
  --stage-top: 24px;
  --sticky-offset: 0px;
  --step-min: 46vh;
  --step-margin: 42vh;
  --stage-w: minmax(0, 1.15fr);
  --layer-min: 9rem;
}

@media (prefers-color-scheme: dark) {
  :root {
    /* colors — dark。深色配对沿用 explainer-video 样例已用的品牌深色（#060812 底 / #7fd1c0 / #f7faff 正文） */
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
  }
}

@media (max-width: 1099px) {
  :root { --stage-w: minmax(0, 1fr); }
  .section-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
}

@media (max-width: 760px) {
  :root {
    --stage-top: 8px;
    --sticky-offset: 16rem;
    --step-min: 58svh;
    --step-margin: var(--sticky-offset);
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
  scroll-padding-top: var(--sticky-offset);
  scrollbar-color: var(--control-border) transparent;
  accent-color: var(--accent);
  -webkit-text-size-adjust: 100%;
}
@media (prefers-reduced-motion: no-preference) {
  html { scroll-behavior: smooth; }
}
body { margin: 0; min-height: 100vh; }
h1, h2, h3, p, ul, ol, dl, blockquote, figure, table { margin: 0; }
ul, ol { padding: 0; list-style: none; }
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
h3 { font-size: var(--text-title); line-height: var(--leading-title); font-weight: var(--weight-title); color: var(--heading); }
.p-primary { color: var(--primary); }
.p-strong { color: var(--strong); }
.num { font-variant-numeric: tabular-nums; }

/* ───── 阅读进度条：唯一的 CSS 滚动驱动动画，仅在支持且未要求减少动态效果时出现 ───── */
.progress { display: none; }
@supports ((animation-timeline: scroll()) and (animation-range: 0% 100%)) {
  @media (prefers-reduced-motion: no-preference) {
    .progress {
      display: block; position: fixed; inset: 0 0 auto 0; height: var(--space-xs); z-index: 9;
      background: var(--accent); transform-origin: 0 50%;
      animation: progress-grow linear both;
      animation-timeline: scroll(root block);
      animation-range: 0% 100%;
    }
  }
}
@keyframes progress-grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }

/* ───── 版式 ───── */
.page { max-width: var(--page-max); margin-inline: auto; padding: var(--space-xl) var(--space-lg) var(--space-3xl); }
.hero { display: grid; gap: var(--space-lg); padding-block: var(--space-md) var(--space-2xl); }
.hero h1 { max-width: 22em; }
.lede { max-width: var(--measure); color: var(--body); }
.toc ol { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.toc a {
  display: inline-flex; align-items: center; min-height: var(--tap); padding: 0 var(--space-md);
  border: var(--border-w) solid var(--control-border); border-radius: var(--radius-pill);
  color: var(--primary); font-weight: var(--weight-label); text-decoration: none;
}
.toc a:hover { background: var(--wash-primary); }
.legend { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); max-width: var(--measure); }

.section { padding-block: var(--space-2xl); border-top: var(--border-w) solid var(--border); }
.section-body {
  display: grid; grid-template-columns: var(--stage-w) minmax(0, var(--measure));
  column-gap: var(--space-2xl); row-gap: var(--space-xl); align-items: start;
  margin-top: var(--space-xl);
}
.stage { position: sticky; top: var(--stage-top); display: grid; gap: var(--space-md); min-width: 0; }
.notes { display: grid; gap: var(--space-2xl); min-width: 0; }
.step, .note { display: grid; gap: var(--space-sm); align-content: start; }
.step { min-height: var(--step-min); scroll-margin-top: var(--step-margin); }
.step.is-active h3 { color: var(--primary); }
.stage-label { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); }

/* ───── 结构 1：平台堆叠图 ───── */
.stack { display: grid; gap: var(--space-sm); }
.part {
  position: relative; display: grid; align-content: center; justify-items: center; gap: var(--space-xs);
  min-height: var(--tap); padding: var(--space-sm) var(--space-md);
  background: var(--surface); color: var(--primary);
  border: var(--border-w) solid var(--primary); border-radius: var(--radius-md);
  text-align: center; text-decoration: none;
  transition: background-color var(--motion-fast) var(--ease-out), border-color var(--motion-fast) var(--ease-out), color var(--motion-fast) var(--ease-out);
}
.part > * { position: relative; }
.part-name { font-weight: var(--weight-title); line-height: var(--leading-title); }
.part-sub { font-size: var(--text-label); line-height: var(--leading-label); }
.row-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-md); align-items: stretch; }
/* Foundry 这一块里放着心脏：上面是 Foundry 的标题区（链接），下面是心脏（另一个链接），两个链接不重叠 */
.part--host { display: grid; justify-items: stretch; padding: var(--space-xs); gap: 0; }
.part--title {
  border: 0; border-bottom: var(--border-w) dashed var(--control-border); background: none;
  border-radius: calc(var(--radius-md) - var(--border-w)) calc(var(--radius-md) - var(--border-w)) 0 0;
  align-content: center;
}
.part--title.is-active { border-bottom-color: var(--accent); }
.heart {
  display: flex; align-items: center; justify-content: center; gap: var(--space-sm);
  min-height: var(--tap); margin: var(--space-xs) auto; padding: var(--space-xs) var(--space-sm);
  border-radius: var(--radius-pill); white-space: nowrap;
  background: var(--primary); border-color: var(--primary); color: var(--on-primary);
}
.flow { text-align: center; color: var(--muted); font-size: var(--text-label); line-height: var(--leading-label); }
.equation { border-style: dashed; font-weight: var(--weight-title); }
.equation-more { font-weight: var(--weight-body); }
.map { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-xs) var(--space-sm); border-style: dashed; border-color: var(--strong); color: var(--strong); }
.map-title { font-weight: var(--weight-title); }
.map-chip { font-size: var(--text-label); line-height: var(--leading-label); padding: var(--space-xs) var(--space-sm); border: var(--border-w) dashed currentColor; border-radius: var(--radius-pill); }

/* 当前步：同一色墨的淡底 + 文字换墨色（颜色之外还有说明行的"第 n 步"和加粗） */
.part.is-active { background-color: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.heart.is-active { background-color: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.map.is-active { background-color: var(--strong); border-color: var(--strong); color: var(--on-primary); }
@media (hover: hover) {
  .part:not(.part--host):hover { background-color: var(--wash-accent); }
  .heart:hover, .heart.is-active:hover { background-color: var(--accent); border-color: var(--accent); }
}

/* ───── 结构 3：编译链 ───── */
.chain { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--space-md); }
.node {
  position: relative; display: grid; align-content: center; justify-items: center;
  min-height: var(--tap); padding: var(--space-xs);
  background: var(--surface); color: var(--primary);
  border: var(--border-w) solid var(--primary); border-radius: var(--radius-md);
  font-weight: var(--weight-label); text-align: center; text-decoration: none;
  transition: background-color var(--motion-fast) var(--ease-out), border-color var(--motion-fast) var(--ease-out), color var(--motion-fast) var(--ease-out);
}
.chain li { position: relative; }
.chain li + li::before {
  content: ""; position: absolute; left: calc(-1 * var(--space-md)); top: 50%;
  width: var(--space-md); height: var(--border-w); background: var(--control-border);
}
.chain li + li::after {
  content: ""; position: absolute; left: calc(-1 * var(--space-xs) - var(--border-w)); top: calc(50% - var(--space-xs));
  width: var(--space-xs); height: var(--space-xs);
  border-top: var(--border-w) solid var(--control-border); border-right: var(--border-w) solid var(--control-border);
  transform: rotate(45deg);
}
.node.is-done { background-color: var(--wash-primary); }
.node.is-active { background-color: var(--accent); border-color: var(--accent); color: var(--on-accent); }
@media (hover: hover) { .node:hover { background-color: var(--wash-accent); } }

/* ───── 舞台说明行 + 上一步 / 下一步 ───── */
.stage-caption { display: grid; gap: var(--space-xs); align-content: start; }
#s3-stage .stage-caption { min-height: 5.5rem; }
.step-count { color: var(--muted); font-size: var(--text-label); line-height: var(--leading-label); font-variant-numeric: tabular-nums; }
.cap-name { font-size: var(--text-title); line-height: var(--leading-title); font-weight: var(--weight-title); color: var(--heading); }
.cap-art { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); }
.stepper { display: flex; gap: var(--space-sm); }
.btn {
  flex: 1 1 0; min-height: var(--tap); padding: 0 var(--space-md);
  background: var(--surface); color: var(--primary);
  border: var(--border-w) solid var(--primary); border-radius: var(--radius-md);
  font: inherit; font-weight: var(--weight-title); cursor: pointer;
}
.btn[aria-disabled="true"] { border-color: var(--control-border); color: var(--muted); cursor: default; background: none; }
@media (hover: hover) { .btn[aria-disabled="false"]:hover { background: var(--wash-primary); } }

/* ───── 结构 2：四重集成（原生复选框 + 纯 CSS 联动，无 JS 也能开关） ───── */
.tg {
  position: absolute; width: var(--border-w); height: var(--border-w);
  margin: calc(-1 * var(--border-w)); padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
}
.toggles { display: grid; gap: var(--space-sm); }
.toggles .stage-label { color: var(--body); }
.tg-row { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.tg-label {
  position: relative; display: inline-flex; align-items: center; gap: var(--space-sm);
  min-height: var(--tap); padding: 0 var(--space-md) 0 var(--space-lg);
  background: var(--surface); color: var(--muted);
  border: var(--border-w) dashed var(--control-border); border-radius: var(--radius-md);
  font-weight: var(--weight-title); cursor: pointer; user-select: none;
}
.tg-label::before {
  content: ""; width: var(--space-md); height: var(--space-md); flex: none;
  border: var(--border-w) solid var(--control-border); border-radius: var(--radius-sm); background: var(--bg);
}
.tg-label::after {
  content: "✓"; position: absolute; left: var(--space-md); top: 50%; width: var(--space-md);
  transform: translateY(-50%); text-align: center; font-weight: var(--weight-title); color: var(--on-accent); visibility: hidden;
}
#tg-data:checked ~ .toggles label[for="tg-data"],
#tg-logic:checked ~ .toggles label[for="tg-logic"],
#tg-action:checked ~ .toggles label[for="tg-action"],
#tg-security:checked ~ .toggles label[for="tg-security"] { border-style: solid; border-color: var(--primary); color: var(--primary); }
#tg-data:checked ~ .toggles label[for="tg-data"]::before,
#tg-logic:checked ~ .toggles label[for="tg-logic"]::before,
#tg-action:checked ~ .toggles label[for="tg-action"]::before,
#tg-security:checked ~ .toggles label[for="tg-security"]::before { background: var(--accent); border-color: var(--accent); }
#tg-data:checked ~ .toggles label[for="tg-data"]::after,
#tg-logic:checked ~ .toggles label[for="tg-logic"]::after,
#tg-action:checked ~ .toggles label[for="tg-action"]::after,
#tg-security:checked ~ .toggles label[for="tg-security"]::after { visibility: visible; }
#tg-data:focus-visible ~ .toggles label[for="tg-data"],
#tg-logic:focus-visible ~ .toggles label[for="tg-logic"],
#tg-action:focus-visible ~ .toggles label[for="tg-action"],
#tg-security:focus-visible ~ .toggles label[for="tg-security"] { outline: var(--focus-w) solid var(--focus); outline-offset: var(--focus-w); }
@media (hover: hover) { .tg-label:hover { background: var(--wash-primary); } }

.quad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-md); }
.layer {
  display: grid; gap: var(--space-xs); align-content: start;
  min-height: var(--layer-min); padding: var(--space-md);
  background: var(--surface); color: var(--body);
  border: var(--border-w) solid var(--primary); border-radius: var(--radius-md);
  transition: background-color var(--motion-fast) var(--ease-out), border-color var(--motion-fast) var(--ease-out);
}
.layer--security { grid-column: 1 / -1; }
.layer-title { color: var(--primary); font-weight: var(--weight-title); font-size: var(--text-title); line-height: var(--leading-title); }
.layer-kicker { color: var(--muted); font-size: var(--text-label); line-height: var(--leading-label); }
.layer-text { font-size: var(--text-small); line-height: var(--leading-small); }
.layer-off { display: none; align-content: center; color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); }
#tg-data:not(:checked) ~ .diagram .layer-data,
#tg-logic:not(:checked) ~ .diagram .layer-logic,
#tg-action:not(:checked) ~ .diagram .layer-action,
#tg-security:not(:checked) ~ .diagram .layer-security { border-style: dashed; border-color: var(--control-border); background: none; }
#tg-data:not(:checked) ~ .diagram .layer-data .layer-body,
#tg-logic:not(:checked) ~ .diagram .layer-logic .layer-body,
#tg-action:not(:checked) ~ .diagram .layer-action .layer-body,
#tg-security:not(:checked) ~ .diagram .layer-security .layer-body { display: none; }
#tg-data:not(:checked) ~ .diagram .layer-data .layer-off,
#tg-logic:not(:checked) ~ .diagram .layer-logic .layer-off,
#tg-action:not(:checked) ~ .diagram .layer-action .layer-off,
#tg-security:not(:checked) ~ .diagram .layer-security .layer-off { display: grid; }

/* ───── 结构 4：九宫格（原生单选按钮放在表格里 + 详情输出） ───── */
.grid9 { width: 100%; border-collapse: separate; border-spacing: var(--space-xs); table-layout: fixed; }
.grid9 th { padding: 0; color: var(--muted); font-size: var(--text-label); line-height: var(--leading-label); font-weight: var(--weight-body); text-align: center; }
.cell {
  position: relative; display: block; min-height: var(--tap);
  padding: calc(var(--space-lg) + var(--space-xs)) var(--space-sm) var(--space-sm) var(--space-sm);
  background: var(--surface); color: var(--body);
  border: var(--border-w) solid var(--control-border); border-radius: var(--radius-md);
  cursor: pointer; font-size: var(--text-small); line-height: var(--leading-small);
  transition: background-color var(--motion-fast) var(--ease-out), border-color var(--motion-fast) var(--ease-out);
}
.cell input { position: absolute; opacity: 0; width: var(--border-w); height: var(--border-w); margin: 0; }
.cell-body { display: block; }
.cell-body::before {
  content: ""; position: absolute; left: var(--space-sm); top: var(--space-sm);
  width: var(--space-md); height: var(--space-md); border-radius: 50%;
  border: var(--border-w) solid var(--control-border); background: var(--bg);
}
.cell-body::after {
  content: "✓"; position: absolute; left: var(--space-sm); top: var(--space-sm);
  width: var(--space-md); height: var(--space-md); border-radius: 50%;
  background: var(--accent); color: var(--on-accent);
  font-size: var(--text-label); line-height: var(--space-md); text-align: center; font-weight: var(--weight-title);
  visibility: hidden;
}
.cell input:checked ~ .cell-body::after { visibility: visible; }
.cell input:focus-visible ~ .cell-body { outline: var(--focus-w) solid var(--focus); outline-offset: calc(-1 * var(--focus-w) - var(--border-w)); border-radius: var(--radius-sm); }
.cell-name { display: block; color: var(--heading); font-weight: var(--weight-title); font-size: var(--text-body); line-height: var(--leading-title); overflow-wrap: anywhere; }
.cell-verdict { display: block; margin-top: var(--space-xs); color: var(--muted); overflow-wrap: anywhere; }
.tone-strong { background: linear-gradient(var(--wash-strong), var(--wash-strong)), var(--surface); }
.tone-strong .cell-verdict { color: var(--strong); }
.tone-gap { border-color: var(--danger); }
.tone-gap .cell-verdict { color: var(--danger); }
.js .cell-now { display: none; }
html:not(.js) .cell { cursor: default; padding-top: var(--space-sm); }
html:not(.js) .cell input { display: none; }
html:not(.js) .cell-body::before, html:not(.js) .cell-body::after { display: none; }
html:not(.js) .cell-now { display: block; margin-top: var(--space-xs); color: var(--muted); }
html:not(.js) .detail { display: none; }
@media (hover: hover) { .js .cell:hover { border-color: var(--primary); } }

.detail { display: grid; gap: var(--space-xs); padding: var(--space-md) var(--space-lg); background: var(--panel); border-radius: var(--radius-md); }
.detail-label { color: var(--muted); font-size: var(--text-label); line-height: var(--leading-label); }
.detail-name { font-size: var(--text-title); line-height: var(--leading-title); font-weight: var(--weight-title); color: var(--heading); }
.detail-line { display: grid; grid-template-columns: 6em minmax(0, 1fr); gap: var(--space-sm); font-size: var(--text-small); line-height: var(--leading-small); }
.detail-k { color: var(--muted); }
.detail-verdict { color: var(--heading); font-weight: var(--weight-label); }
.detail.tone-strong .detail-verdict { color: var(--strong); }
.detail.tone-gap .detail-verdict { color: var(--danger); }

/* ───── 说明栏 ───── */
blockquote { background: var(--panel); padding: var(--space-md) var(--space-lg); border-radius: var(--radius-md); }
.src { color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); }
.facts { display: grid; gap: var(--space-xs); }
.facts > div { display: grid; grid-template-columns: 5em minmax(0, 1fr); gap: var(--space-sm); }
.facts dt { color: var(--muted); }
.facts dd { margin: 0; }
.us { display: grid; gap: var(--space-xs); padding: var(--space-md); border: var(--border-w) dashed var(--strong); border-radius: var(--radius-md); }
.us .tag { color: var(--strong); font-weight: var(--weight-label); font-size: var(--text-small); line-height: var(--leading-small); }
.gap { color: var(--danger); font-weight: var(--weight-label); }
.pillars { display: grid; gap: var(--space-sm); }
.pillars li { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); gap: var(--space-sm); }
.pillars b { color: var(--primary); }
.table-wrap { overflow-x: auto; }
table.data { width: 100%; border-collapse: collapse; font-size: var(--text-small); line-height: var(--leading-small); }
.table-wrap table.data th, .table-wrap table.data td { padding: var(--space-sm) var(--space-sm); border-bottom: var(--border-w) solid var(--border); text-align: left; vertical-align: top; }
.table-wrap table.data th { color: var(--muted); font-weight: var(--weight-label); border-bottom-color: var(--control-border); }
.table-wrap table.data tbody th { color: var(--primary); font-weight: var(--weight-title); white-space: nowrap; }

.foot { display: grid; gap: var(--space-sm); padding-top: var(--space-xl); border-top: var(--border-w) solid var(--border); color: var(--muted); font-size: var(--text-small); line-height: var(--leading-small); max-width: var(--measure); }

/* 短标签折行时让各行长度接近，避免最后一个字单独成行 */
.part-name, .part-sub, .node, .map-chip, .tg-label, .btn, .cap-name, .cell-name, .cell-verdict, .layer-title, .detail-name, .detail-verdict, h3 { text-wrap: balance; }

/* ───── 窄屏 ───── */
@media (max-width: 760px) {
  .page { padding: var(--space-lg) var(--space-md) var(--space-2xl); }
  .hero { gap: var(--space-md); padding-block: var(--space-sm) var(--space-xl); }
  .section { padding-block: var(--space-xl); }
  .section-body { margin-top: var(--space-md); grid-template-columns: minmax(0, 1fr); }
  .notes { max-width: var(--measure); }
  .stage--scroller .stage-label, .stage--scroller .flow, .stage--scroller .equation, .stage--scroller .map, .stage--scroller .part--wide { display: none; }
  .stage-caption { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-xs) var(--space-sm); min-height: 0; }
  .cap-art { flex-basis: 100%; }
  .stage { gap: var(--space-sm); }
  .stack { gap: var(--space-sm); }
  .row-3, .quad { gap: var(--space-xs); }
  .part { padding-inline: var(--space-xs); }
  .heart { flex-direction: column; gap: 0; padding-inline: var(--space-xs); }
  .part--host { padding: var(--space-xs); }
  .heart .part-name { font-size: var(--text-small); }
  .chain { gap: var(--space-md); }
  .node { font-size: var(--text-label); line-height: var(--leading-label); }
  .detail-line { grid-template-columns: 1fr; }
}
@media (max-width: 480px) {
  .quad { grid-template-columns: minmax(0, 1fr); }
  .cell-name { font-size: var(--text-small); line-height: var(--leading-small); }
}
@media (max-height: 520px) {
  :root { --sticky-offset: 0px; --step-margin: 24px; }
  .stage { position: static; }
}

/* ───── 高对比 / 打印 / 减少动态效果 ───── */
@media (prefers-contrast: more) {
  :root { --border: var(--control-border); }
  .part, .node, .layer, .btn { border-width: var(--focus-w); }
}
@media (forced-colors: active) {
  .part, .node, .layer, .btn, .tg-label, .cell { border-color: ButtonText; }
  .tg-label::before, .cell-body::before { border-color: ButtonText; }
  .tg-label::after, .cell-body::after { color: ButtonText; background: Canvas; }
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
  .progress, .stepper, .skip, .stage-label { display: none; }
  .stage { position: static; }
  .step { min-height: 0; }
  .js .cell-now { display: block; }
  .section-body { grid-template-columns: minmax(0, 1fr); }
}
</style>
</head>
<body>
<a class="skip" href="#main">跳到正文</a>
<div class="progress" aria-hidden="true"></div>

<div class="page">
  <header class="hero">
    <h1><span class="p-primary">Palantir 用引擎把语义变成产品；</span><span class="p-strong">我们用语义把工程变成标准。</span></h1>
    <p class="lede">《Palantir 对标洞察》全文很长。这一页只把它的四个关键结构做成能动手试的图，不是全文的镜像。读的时候滚动说明，图会跟着切换；也可以直接点图里的模块，或用"上一步 / 下一步"。</p>
    <nav class="toc" aria-label="四个结构">
      <ol>
        <li><a href="#s1">1 产品版图</a></li>
        <li><a href="#s2">2 本体架构</a></li>
        <li><a href="#s3">3 机制</a></li>
        <li><a href="#s4">4 追赶</a></li>
      </ol>
    </nav>
    <p class="legend">标注沿用原文：<span class="mark" role="img" aria-label="✅ 公开可确认">✅</span> = 公开可确认（官方页面/官方纪要/可逐字核对的英文来源）；<span class="mark" role="img" aria-label="⚠️ 推断或未能独立验证">⚠️</span> = 推断或未能独立验证。每段末尾标了它在原文里的位置。</p>
  </header>

  <main id="main">

    <!-- ═══ 1 产品版图 ═══ -->
    <section class="section" id="s1" aria-labelledby="s1-h">
      <h2 id="s1-h">1. 产品版图：三个平台，一颗心脏</h2>
      <div class="section-body">
        <div class="stage stage--scroller" id="s1-stage">
          <p class="stage-label" id="s1-label">点图里的模块，说明会跳到对应的一段</p>
          <div class="stack" role="group" aria-labelledby="s1-label">
            <a class="part part--wide step-link" href="#s1-industry" data-step="5" data-name="行业产品">
              <span class="part-name">行业产品</span>
              <span class="part-sub">含 Hospital Operations</span>
            </a>
            <p class="flow" aria-hidden="true">在其上延伸 ↓</p>
            <div class="row-3">
              <a class="part step-link" href="#s1-aip" data-step="2" data-name="AIP">
                <span class="part-name">AIP</span>
                <span class="part-sub">生成式 AI 平台</span>
              </a>
              <div class="part part--host">
                <a class="part part--title step-link" href="#s1-foundry" data-step="1" data-name="Foundry">
                  <span class="part-name">Foundry</span>
                  <span class="part-sub">数据运营平台</span>
                </a>
                <a class="heart part step-link" href="#s1-ontology" data-step="4" data-name="Ontology">
                  <span class="part-name">Ontology</span>
                  <span class="part-sub">架构的心脏</span>
                </a>
              </div>
              <a class="part step-link" href="#s1-apollo" data-step="3" data-name="Apollo">
                <span class="part-name">Apollo</span>
                <span class="part-sub">持续交付平台</span>
              </a>
            </div>
            <a class="part equation step-link is-active" href="#s1-all" data-step="0" data-name="全景" aria-current="step">AIP + Foundry + Apollo = 企业操作系统<span class="equation-more"> · <span class="num">300+</span> 微服务</span></a>
            <a class="part map step-link" href="#s1-map" data-step="6" data-name="OntoNexus 对标">
              <span class="map-title">OntoNexus 对标</span>
              <span class="map-chip">业务/技能 Agent</span>
              <span class="map-chip">四域数据平台</span>
              <span class="map-chip">Nexent Runtime</span>
            </a>
          </div>
          <p class="stage-caption" aria-live="off">
            <span class="step-count">第 1 步 / 共 7 步</span>
            <span class="cap-name">全景</span>
          </p>
          <div class="stepper">
            <button type="button" class="btn" data-move="-1" aria-disabled="true" hidden>上一步</button>
            <button type="button" class="btn" data-move="1" aria-disabled="false" hidden>下一步</button>
          </div>
        </div>

        <div class="notes">
          <div class="step" id="s1-all">
            <h3>全景：三个平台组成一台企业操作系统</h3>
            <blockquote>AIP（生成式 AI 平台）+ Foundry（数据运营平台）+ Apollo（持续交付平台）构成企业操作系统，<span class="num">300+</span> 微服务跑在高可用 autoscaling compute mesh 上，行业产品（含 Hospital Operations）在其上延伸。</blockquote>
            <p class="src"><span class="mark" role="img" aria-label="✅ 公开可确认">✅</span> Architecture Center · §2.1「图解读」</p>
          </div>
          <div class="step" id="s1-foundry">
            <h3>Foundry：数据 + 本体 + 应用的操作系统</h3>
            <dl class="facts">
              <div><dt>一句话</dt><dd>数据 + 本体 + 应用的操作系统</dd></div>
              <div><dt>位置</dt><dd>L1–L4（数据、内核、工具链、应用）+ L6 治理</dd></div>
            </dl>
            <p class="src">§4.1.1 三平台的分工</p>
          </div>
          <div class="step" id="s1-aip">
            <h3>AIP：建在本体之上的生成式 AI 效应层</h3>
            <dl class="facts">
              <div><dt>一句话</dt><dd>建在本体之上的生成式 AI 效应层</dd></div>
              <div><dt>位置</dt><dd>L5（并复用 L3 的工具链与 L6 的治理）</dd></div>
            </dl>
            <p>六平面图里最重要的一条边：L5 → L3 → L2，L5 没有到 L1 的边。AIP 拿不到原始表，只能经本体（对象/链接/动作/查询函数）看世界。</p>
            <p class="src">§4.1.1、§4.1.2</p>
          </div>
          <div class="step" id="s1-apollo">
            <h3>Apollo：把两个平台持续交付到任意环境</h3>
            <dl class="facts">
              <div><dt>一句话</dt><dd>把上面两个平台持续交付到任意环境的控制面</dd></div>
              <div><dt>位置</dt><dd>L0 的交付子平面（+ 发布治理）</dd></div>
            </dl>
            <p class="src">§4.1.1 三平台的分工</p>
          </div>
          <div class="step" id="s1-ontology">
            <h3>Ontology：架构的心脏</h3>
            <p>"Ontology 是架构的心脏"是官方叙事，不是推断。<span class="mark" role="img" aria-label="✅ 公开可确认">✅</span></p>
            <p>在 Part 4 的六平面图里，Ontology 是全部视图的公共锚点。</p>
            <p class="src">§2.1、§4.1.1、Part 3 篇首</p>
          </div>
          <div class="step" id="s1-industry">
            <h3>行业产品：医疗在其上延伸</h3>
            <p>医疗业务在 Palantir 内部的位置：Q2-2026 CEO 信 0 处提及 healthcare（<span class="mark" role="img" aria-label="✅ 公开可确认">✅</span> 全文核查），医疗叙事全由产品页承担——医疗是"被平台能力顺带吃掉"的行业，医院客户拿到的是一套"通用本体 + 行业模板"。</p>
            <p>医疗产品线里，Palantir for Hospitals 是 Foundry/AIP 之上的行业解决方案包。</p>
            <p class="src">§2.1、§2.2.4</p>
          </div>
          <div class="step" id="s1-map">
            <h3>OntoNexus 对标：轻量 Palantir</h3>
            <blockquote>对应物是「业务/技能 Agent（AIP 层）+ 四域数据平台（Foundry 层）+ Nexent Runtime（Apollo 层）」——但 OntoNexus 用开放标准（A2A/FHIR/MCP）替代专有协议，这是"轻量 Palantir"的定位差异。</blockquote>
            <p class="src">§2.1「OntoNexus 对标」</p>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══ 2 本体架构 ═══ -->
    <section class="section" id="s2" aria-labelledby="s2-h">
      <h2 id="s2-h">2. 本体架构：四重集成</h2>
      <div class="section-body">
        <div class="stage stage--widget" id="s2-stage">
          <input class="tg" type="checkbox" id="tg-data" checked aria-label="Data 集成（四重集成之一，取消勾选即关掉这一重）">
          <input class="tg" type="checkbox" id="tg-logic" checked aria-label="Logic 集成（四重集成之一，取消勾选即关掉这一重）">
          <input class="tg" type="checkbox" id="tg-action" checked aria-label="Action 集成（四重集成之一，取消勾选即关掉这一重）">
          <input class="tg" type="checkbox" id="tg-security" checked aria-label="Security 集成（四重集成之一，取消勾选即关掉这一重）">
          <div class="toggles">
            <p class="stage-label" id="s2-label">四重集成。取消勾选，就关掉一重，看剩下什么。</p>
            <div class="tg-row" role="group" aria-labelledby="s2-label">
              <label class="tg-label" for="tg-data">Data</label>
              <label class="tg-label" for="tg-logic">Logic</label>
              <label class="tg-label" for="tg-action">Action</label>
              <label class="tg-label" for="tg-security">Security</label>
            </div>
          </div>
          <div class="diagram quad">
            <div class="layer layer-security">
              <div class="layer-body">
                <p class="layer-title">Security</p>
                <p class="layer-text">行/列级、marking、purpose</p>
                <p class="layer-text">动态安全贯穿 data/logic/action；人类与 Agent 同受约束</p>
              </div>
              <p class="layer-off">Security 已关闭</p>
            </div>
            <div class="layer layer-data">
              <div class="layer-body">
                <p class="layer-title">Data</p>
                <p class="layer-kicker">名词</p>
                <p class="layer-text">Objects / Properties / Links</p>
                <p class="layer-text">把 ERP、CRM、工业库、GIS、实时传感器、文档统一为"名词"</p>
              </div>
              <p class="layer-off">Data 已关闭</p>
            </div>
            <div class="layer layer-logic">
              <div class="layer-body">
                <p class="layer-title">Logic</p>
                <p class="layer-text">业务规则 / ML / LLM 函数 / 多步编排</p>
                <p class="layer-text">为每个 Action 或 Object 提供可演进逻辑</p>
              </div>
              <p class="layer-off">Logic 已关闭</p>
            </div>
            <div class="layer layer-action">
              <div class="layer-body">
                <p class="layer-title">Action</p>
                <p class="layer-kicker">动词</p>
                <p class="layer-text">简单事务 → 多步写回</p>
                <p class="layer-text">把决策写回操作系统与边缘系统（实时）</p>
              </div>
              <p class="layer-off">Action 已关闭</p>
            </div>
          </div>
        </div>

        <div class="notes">
          <div class="note">
            <h3>官方定义</h3>
            <blockquote lang="en">The Palantir <strong>Ontology</strong> is an <strong>operational layer</strong> for the organization. … In many settings, the Ontology serves as a <strong>digital twin</strong> of the organization, containing both the <strong>semantic elements</strong> (objects, properties, links) and <strong>kinetic elements</strong> (actions, functions, dynamic security).</blockquote>
            <p class="src"><span class="mark" role="img" aria-label="✅ 公开可确认">✅</span> Foundry 文档原文 · §3.1.1。语义元素 = objects, properties, links；动力学元素 = actions, functions, dynamic security。</p>
          </div>
          <div class="note">
            <h3>六个构件</h3>
            <div class="table-wrap">
              <table class="data">
                <caption class="sr-only">本体的六个构件：作用与医疗对应</caption>
                <thead><tr><th scope="col">构件</th><th scope="col">作用</th><th scope="col">医疗对应</th></tr></thead>
                <tbody>
                  <tr><th scope="row">Object types</th><td>把数据源映射为业务对象</td><td>Patient / Encounter / Bed / Order / Staff / Claim</td></tr>
                  <tr><th scope="row">Properties</th><td>对象属性（含派生属性）</td><td>患者年龄、床状态、排班偏好</td></tr>
                  <tr><th scope="row">Link types</th><td>对象间语义关系</td><td>Patient—has→Encounter—treated_by→Provider</td></tr>
                  <tr><th scope="row">Action types</th><td>"组织的动力学"——变更 + 治理</td><td>床位置换、出院、排班写回 EPR</td></tr>
                  <tr><th scope="row">Functions</th><td>业务逻辑载体（TS/Python）</td><td>需求预测、容量计算</td></tr>
                  <tr><th scope="row">Interfaces</th><td>对象类型多态</td><td>不同科室的"可调度资源"统一接口</td></tr>
                </tbody>
              </table>
            </div>
            <p class="src">§3.1.1</p>
          </div>
          <div class="note">
            <h3>三支柱</h3>
            <ul class="pillars">
              <li><b>Language</b><span>建模语义对象/链接/属性 + 动力学动作/自动化 + 定义逻辑</span></li>
              <li><b>Engine</b><span>高规模<strong>读</strong>（SQL、状态变更实时订阅、面向人+AI 的物化）+ 可扩展<strong>写</strong>（原子持久事务、批量变更、高规模流、CDC 低延迟镜像）</span></li>
              <li><b>Toolchain</b><span>OSDK + DevOps 工具，把 Ontology 当<strong>后端</strong>构建应用</span></li>
            </ul>
            <p class="src">§3.1.2</p>
          </div>
          <div class="note">
            <h3>四重里只有一重是存储问题</h3>
            <blockquote>四条里只有 data 是"存储问题"，logic/action/security 都是<strong>编译目标</strong>——这解释了为什么单纯的图数据库/三元组库永远做不成"本体操作系统"。</blockquote>
            <p class="src">§3.4.2。编译目标是什么，见下一节。</p>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══ 3 机制 ═══ -->
    <section class="section" id="s3" aria-labelledby="s3-h">
      <h2 id="s3-h">3. 机制：本体是可编译的源码</h2>
      <div class="section-body">
        <div class="stage stage--scroller" id="s3-stage">
          <p class="stage-label" id="s3-label">编译链共五步。点节点，或用下面的按钮逐步走。</p>
          <ol class="chain" aria-labelledby="s3-label">
            <li><a class="node step-link is-active" href="#s3-step-1" data-step="0" data-name="定义" data-art="输入：本体定义（OMA / ontology-as-code）" aria-current="step">定义</a></li>
            <li><a class="node step-link" href="#s3-step-2" data-step="1" data-name="编译" data-art="产物：definition file · Ontology SDK · reference / 文档">编译</a></li>
            <li><a class="node step-link" href="#s3-step-3" data-step="2" data-name="SDK" data-art="去向：应用 / 函数 / 前端">SDK</a></li>
            <li><a class="node step-link" href="#s3-step-4" data-step="3" data-name="后端实现" data-art="产出：后端 ontology implementation（运行期类型 + 索引契约）">后端实现</a></li>
            <li><a class="node step-link" href="#s3-step-5" data-step="4" data-name="治理评审" data-art="去向：评审 / 外部实现者">治理评审</a></li>
          </ol>
          <p class="stage-caption" aria-live="off">
            <span class="step-count">第 1 步 / 共 5 步</span>
            <span class="cap-name">定义</span>
            <span class="cap-art">输入：本体定义（OMA / ontology-as-code）</span>
          </p>
          <div class="stepper">
            <button type="button" class="btn" data-move="-1" aria-disabled="true" hidden>上一步</button>
            <button type="button" class="btn" data-move="1" aria-disabled="false" hidden>下一步</button>
          </div>
        </div>

        <div class="notes">
          <div class="note">
            <blockquote>Foundry 的本质不是"N 个微服务"，而是一条围绕「声明式语义制品」的编译器 / 运行时工具链——本体被当作<strong>可编译的源码</strong>（definition → build → definition file + SDK + backend implementation），运行时再把它<strong>实例化成可查 / 可写 / 可授权的对象库</strong>。</blockquote>
            <p class="src">§3.4.0 一句话结论。下面五步的顺序取自 §8.2.0：「定义 → 编译 → SDK → 后端实现 → 治理评审」。</p>
          </div>

          <div class="step" id="s3-step-1">
            <h3>定义：本体是可编译的源码</h3>
            <p>本体定义写在 OMA 或 ontology-as-code 里，它是整条链的输入。按编译的视角看，Language 是"源语言 + 类型系统"。</p>
            <p class="us"><span class="tag">OntoNexus · 2026-12-02 实码</span><span>没有规范化的中间表示（IR），每个生成器直接读注册表 dict。<span class="gap">差距性质：缺 IR。</span></span></p>
            <p class="src">§4.4.1、§3.4.2、§8.6.1</p>
          </div>

          <div class="step" id="s3-step-2">
            <h3>编译：一次 build，三件产物</h3>
            <p>build 编译产出三件：definition file（后端实现输入）、Ontology SDK（开发环境类型面）、reference / 文档（人读）。<span class="mark" role="img" aria-label="✅ 公开可确认">✅</span> 专利 US 2026/0236234 A1 claim 1。</p>
            <p>这条"编译"是一条多目标降级管线（multi-target lowering），不是一次 codegen：声明被降级成存储与索引、查询、API、写入、安全五类目标。</p>
            <p class="us"><span class="tag">OntoNexus · 2026-12-02 实码</span><span><code>toolchain/build.py</code> 只编排两个独立生成器。<span class="gap">差距性质：缺"编译管线"。</span></span></p>
            <p class="src">§4.4.1、§3.4.3、§8.6.1</p>
          </div>

          <div class="step" id="s3-step-3">
            <h3>SDK：把 Ontology 当后端</h3>
            <p>Ontology SDK 是开发环境的类型面，供应用、函数、前端使用。Toolchain 这一支柱就是 OSDK + DevOps 工具，让开发者把 Ontology 当作后端（backend）来构建应用。</p>
            <p class="us"><span class="tag">OntoNexus · 2026-12-02 实码</span><span><code>toolchain/osdk.py</code> 已有。<span class="gap">差距性质：与 IR 未贯通。</span></span></p>
            <p class="src">§4.4.1、§3.1.2、§3.4.2、§8.6.1</p>
          </div>

          <div class="step" id="s3-step-4">
            <h3>后端实现：把定义实例化成对象库</h3>
            <p>definition file 是后端实现的输入，产出后端 ontology implementation（运行期类型 + 索引契约）。运行时把本体实例化成可查、可写、可授权的对象库。</p>
            <p>本体不是图数据库。它是"实例化管道 + 对象索引库 + 读服务 + Action 服务 + OLDK 运行时"五件套。</p>
            <p class="us"><span class="tag">OntoNexus · 2026-12-02 实码</span><span>存储/索引产物这一行：<code>schema/funnel.py</code> 是纯函数模拟。<span class="gap">差距性质：未接线。</span></span></p>
            <p class="src">§4.4.1、§3.4.0、§8.6.1</p>
          </div>

          <div class="step" id="s3-step-5">
            <h3>治理评审：本体变更像代码一样评审</h3>
            <p>reference / 文档给人读，用于评审和外部实现者。开启保护后，变更必须落在独立分支，并提交 proposal 合并回主分支。</p>
            <blockquote lang="en">An ontology proposal is analogous to a Pull Request in a version control system.</blockquote>
            <p class="us"><span class="tag">OntoNexus · 2026-12-02 实码</span><span><code>schema/branch_workspace.py</code> 存在。<span class="gap">差距性质：缺"版本=编译快照"语义。</span></span></p>
            <p class="src"><span class="mark" role="img" aria-label="✅ 公开可确认">✅</span> <code>review-ontology-proposals/</code> · §3.2.3、§4.4.1、§8.6.1</p>
          </div>

          <div class="note">
            <h3>我们的真实位置</h3>
            <div class="table-wrap">
              <table class="data">
                <caption class="sr-only">OntoNexus 在机制层、接线层、外部证明三层的现状</caption>
                <thead><tr><th scope="col">层</th><th scope="col">状态</th></tr></thead>
                <tbody>
                  <tr><th scope="row">机制层</th><td>已立住：200/200 轮，每轮一条可证伪神谕</td></tr>
                  <tr><th scope="row">接线层</th><td>几乎为零：分支/沙箱/包/开发者面/权限判定都是纯函数或内存模型</td></tr>
                  <tr><th scope="row">外部证明</th><td>一条腿绿、一条腿红</td></tr>
                </tbody>
              </table>
            </div>
            <blockquote>追赶的最贵动作不是"再加 200 个功能"，而是把已经建模的 8 条机制接到 PG / HTTP / MCP / UI 上。</blockquote>
            <p class="src">§8.2.0。第一条优先级是"先接线，后扩面"。</p>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══ 4 追赶 ═══ -->
    <section class="section" id="s4" aria-labelledby="s4-h">
      <h2 id="s4-h">4. 追赶：九宫格里我们站在哪</h2>
      <div class="section-body">
        <div class="stage stage--widget" id="s4-stage">
          <p class="stage-label" id="s4-label">把鼠标移到格子上预览；点选或用方向键选定一格。</p>
          <table class="grid9" id="grid9" aria-describedby="s4-label">
            <caption class="sr-only">Palantir 九宫格，以及 OntoNexus 在每一格的现状</caption>
            <thead>
              <tr>
                <th scope="col">第 1 列</th><th scope="col">第 2 列</th><th scope="col">第 3 列</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><label class="cell"><input type="radio" name="grid9" id="c-analytics" value="analytics" aria-describedby="grid-detail"><span class="cell-body"><span class="sr-only">第 1 行，第 1 列：</span><span class="cell-name">Analytics</span><span class="cell-verdict">够用</span><span class="cell-now">Catalog + View Contract + 图表/图/地图首版</span></span></label></td>
                <td><label class="cell"><input type="radio" name="grid9" id="c-agents" value="agents" aria-describedby="grid-detail"><span class="cell-body"><span class="sr-only">第 1 行，第 2 列：</span><span class="cell-name">Agents &amp; Automations</span><span class="cell-verdict"><span class="mark" role="img" aria-label="⚠️ 推断或未能独立验证">⚠️</span> 异构路线</span><span class="cell-now">域包 + SKILL + A2A；可视化作者面缺</span></span></label></td>
                <td><label class="cell tone-strong"><input type="radio" name="grid9" id="c-delivery" value="delivery" aria-describedby="grid-detail" checked><span class="cell-body"><span class="sr-only">第 1 行，第 3 列：</span><span class="cell-name">Product Delivery</span><span class="cell-verdict"><span class="mark" role="img" aria-label="⚠️ 推断或未能独立验证">⚠️</span> Palantir 没有的格子，我们反而有</span><span class="cell-now">Connect + Local Demo + cicd</span></span></label></td>
              </tr>
              <tr>
                <td><label class="cell tone-strong"><input type="radio" name="grid9" id="c-language" value="language" aria-describedby="grid-detail"><span class="cell-body"><span class="sr-only">第 2 行，第 1 列：</span><span class="cell-name">Ontology Language</span><span class="cell-verdict"><span class="mark" role="img" aria-label="⚠️ 推断或未能独立验证">⚠️</span> 相对最强的一格，是差异化而非短板</span><span class="cell-now">强（值类型/Struct/接口/共享属性/TOGAF 分类）</span></span></label></td>
                <td><label class="cell tone-gap"><input type="radio" name="grid9" id="c-engine" value="engine" aria-describedby="grid-detail"><span class="cell-body"><span class="sr-only">第 2 行，第 2 列：</span><span class="cell-name">Ontology Engine</span><span class="cell-verdict"><span class="mark" role="img" aria-label="⚠️ 推断或未能独立验证">⚠️</span> 最大缺口</span><span class="cell-now">规格齐、执行缺（<code>query_plan</code> 纯函数未接）</span></span></label></td>
                <td><label class="cell"><input type="radio" name="grid9" id="c-toolchain" value="toolchain" aria-describedby="grid-detail"><span class="cell-body"><span class="sr-only">第 2 行，第 3 列：</span><span class="cell-name">Ontology Toolchain</span><span class="cell-verdict"><span class="mark" role="img" aria-label="⚠️ 推断或未能独立验证">⚠️</span> 商业化关键</span><span class="cell-now">机制齐、产物弱（bundle 有、SDK 桩）</span></span></label></td>
              </tr>
              <tr>
                <td><label class="cell"><input type="radio" name="grid9" id="c-data" value="data" aria-describedby="grid-detail"><span class="cell-body"><span class="sr-only">第 3 行，第 1 列：</span><span class="cell-name">Data Services</span><span class="cell-verdict">半格</span><span class="cell-now">5 适配器强，管道/健康/血缘弱</span></span></label></td>
                <td><label class="cell"><input type="radio" name="grid9" id="c-logic" value="logic" aria-describedby="grid-detail"><span class="cell-body"><span class="sr-only">第 3 行，第 2 列：</span><span class="cell-name">Logic Services</span><span class="cell-verdict">强于 Palantir 的显式化</span><span class="cell-now">规则链强（Rule→Decision→Action）</span></span></label></td>
                <td><label class="cell"><input type="radio" name="grid9" id="c-workflow" value="workflow" aria-describedby="grid-detail"><span class="cell-body"><span class="sr-only">第 3 行，第 3 列：</span><span class="cell-name">Workflow Services</span><span class="cell-verdict">概念有、执行弱</span><span class="cell-now">通知有、写回无、调度散</span></span></label></td>
              </tr>
            </tbody>
          </table>
          <p class="stage-label">深青底 = 原文说的"已经更强的那两格"；红框 = 原文说的"最大缺口"。其余格子不分级，判断以格内文字为准。</p>
          <output class="detail tone-strong" id="grid-detail" for="c-analytics c-agents c-delivery c-language c-engine c-toolchain c-data c-logic c-workflow" aria-live="off">
            <span class="detail-label">所选格子</span>
            <span class="detail-name">Product Delivery</span>
            <span class="detail-line"><span class="detail-k">我们的现状</span><span class="detail-now">Connect + Local Demo + cicd</span></span>
            <span class="detail-line"><span class="detail-k">判断</span><span class="detail-verdict">⚠️ Palantir 没有的格子，我们反而有</span></span>
          </output>
        </div>

        <div class="notes">
          <div class="note">
            <blockquote>这张图不是技术栈，是<strong>报价单</strong>——每一格都对应一个可售卖的能力面。</blockquote>
            <p><span class="mark" role="img" aria-label="✅ 公开可确认">✅</span> 图：<code>palantir-nine-grid.png</code>。横切六类：Storage · Compute · Networking ｜ Workspace · Security · Governance；底座：Apollo。</p>
            <p class="src">§8.1.2.1。本节的标注口径：✅ 图/文档/代码可核；⚠️ 本洞察判断（评分与排序均属此类）。</p>
          </div>
          <div class="note">
            <h3>结论：Product Delivery 是非对称优势</h3>
            <blockquote><strong>Product Delivery 这一格是我们的非对称优势。</strong>Palantir 用 B2B/high-side/edge 三个渠道芯片表达它；我们用 Connect + 离线包表达。优先级上，不应该去补 Engine 的"面子"，而应该把 Product Delivery 做成"里子"。</blockquote>
            <p class="src">§8.1.2.1</p>
          </div>
          <div class="note">
            <h3>该长哪一块</h3>
            <blockquote>Palantir 的图告诉你"能力可以长成什么样"，但不会告诉你"你该长哪一块"。对我们的答案不是补齐 9 宫格，而是把已经更强的那两格（Ontology Language、Product Delivery）接上能写、能读、能评、能交付的四条管道。</blockquote>
            <p class="src">§8.1 一句话收束</p>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="foot">
    <p>来源：ontonexus <code>docs/50-insights/palantir/palantir-insight.md</code>（v3.0，2026-12-09），只读引用。数字、名称与 ✅/⚠️ 标注逐条取自原文。</p>
    <p>键盘：Tab 在控件间移动，Enter 或空格激活；九宫格里用方向键换格子，按格子所在的行和列移动。</p>
  </footer>
</div>

<script>
(function () {
  'use strict';
  var doc = document;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function list(nodes) { return Array.prototype.slice.call(nodes); }

  /* ── 滚动叙事（结构 1、3）：滚动位置决定当前步；按钮只是把页面滚到那一步 ── */
  function initScroller(section) {
    var stage = section.querySelector('.stage');
    var notes = section.querySelector('.notes');
    var steps = list(section.querySelectorAll('.step'));
    var links = list(section.querySelectorAll('.step-link')).sort(function (a, b) { return Number(a.getAttribute('data-step')) - Number(b.getAttribute('data-step')); });
    var prev = section.querySelector('[data-move="-1"]');
    var next = section.querySelector('[data-move="1"]');
    var caption = section.querySelector('.stage-caption');
    var count = section.querySelector('.step-count');
    var capName = section.querySelector('.cap-name');
    var capArt = section.querySelector('.cap-art');
    if (!stage || !notes || !steps.length || steps.length !== links.length || !prev || !next) return;

    var current = -1, lock = -1, lockTimer = 0, liveTimer = 0;

    function armLive() {                /* 打开播报，1.5 秒后关掉 */
      caption.setAttribute('aria-live', 'polite');
      clearTimeout(liveTimer);
      liveTimer = setTimeout(function () { caption.setAttribute('aria-live', 'off'); }, 1500);
    }

    function render(i) {
      if (i === current) return;
      current = i;
      links.forEach(function (link, k) {
        link.classList.toggle('is-active', k === i);
        link.classList.toggle('is-done', k < i);
        if (k === i) { link.setAttribute('aria-current', 'step'); } else { link.removeAttribute('aria-current'); }
      });
      steps.forEach(function (step, k) { step.classList.toggle('is-active', k === i); });
      count.textContent = '第 ' + (i + 1) + ' 步 / 共 ' + steps.length + ' 步';
      capName.textContent = links[i].getAttribute('data-name');
      if (capArt) { capArt.textContent = links[i].getAttribute('data-art') || ''; }
      prev.setAttribute('aria-disabled', i === 0 ? 'true' : 'false');
      next.setAttribute('aria-disabled', i === steps.length - 1 ? 'true' : 'false');
    }

    function nearest() {
      var viewport = window.innerHeight;
      var line = viewport * 0.45;     /* 触发线：视口高度的 45% */
      var sr = stage.getBoundingClientRect();
      var nr = notes.getBoundingClientRect();
      if (sr.bottom > 0 && sr.bottom < viewport && nr.left >= sr.right - 1) {
        line = Math.max(line, sr.bottom + (viewport - sr.bottom) * 0.45);   /* 单列：图钉在顶部，触发线下移 */
      }
      var best = 0, bestDistance = Infinity;
      for (var k = 0; k < steps.length; k++) {
        var r = steps[k].getBoundingClientRect();
        var distance = Math.abs((r.top + r.bottom) / 2 - line);
        if (distance < bestDistance) { bestDistance = distance; best = k; }
      }
      return best;
    }

    function update() {
      var i = nearest();
      if (lock >= 0) {                /* 按键触发的滚动途中不逐步闪过 */
        if (i !== lock) return;
        lock = -1;
      }
      render(i);
    }

    function go(i) {
      i = Math.max(0, Math.min(steps.length - 1, i));
      if (i === current) { steps[i].scrollIntoView({ block: 'start', behavior: reduceMotion.matches ? 'auto' : 'smooth' }); return; }
      lock = i;
      clearTimeout(lockTimer);
      lockTimer = setTimeout(function () { lock = -1; }, 1500);
      armLive();                      /* 只在读者主动切换时播报；滚动路过时不打扰 */
      render(i);
      try { history.replaceState(null, '', '#' + steps[i].id); } catch (error) { /* file:// 下个别浏览器不允许改 hash，忽略 */ }
      steps[i].scrollIntoView({ block: 'start', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    }

    links.forEach(function (link) {
      link.addEventListener('click', function (event) {  /* 点节点：页面滚到那一步，焦点留在节点上，方便接着点 */
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        var i = steps.indexOf(doc.getElementById(link.getAttribute('href').slice(1)));
        if (i < 0) return;
        event.preventDefault();                          /* 无脚本时走原生锚点跳转 */
        go(i);
      });
    });
    prev.addEventListener('click', function () { if (current > 0) { go(current - 1); } });
    next.addEventListener('click', function () { if (current < steps.length - 1) { go(current + 1); } });
    prev.hidden = false;
    next.hidden = false;

    var ticking = false;
    function schedule() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; update(); });
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('load', schedule);
    update();
  }

  /* ── 九宫格（结构 4）：原生单选按钮；悬停只预览，点选或方向键才选定 ── */
  function initGrid() {
    var table = doc.getElementById('grid9');
    var pane = doc.getElementById('grid-detail');
    if (!table || !pane) return;
    var radios = list(table.querySelectorAll('input[type="radio"]'));
    var fields = {
      name: pane.querySelector('.detail-name'),
      now: pane.querySelector('.detail-now'),
      verdict: pane.querySelector('.detail-verdict')
    };

    function show(radio) {
      var cell = radio.parentNode;
      fields.name.textContent = cell.querySelector('.cell-name').textContent;
      fields.now.textContent = cell.querySelector('.cell-now').textContent;
      fields.verdict.textContent = cell.querySelector('.cell-verdict').textContent;
      pane.classList.toggle('tone-strong', cell.classList.contains('tone-strong'));
      pane.classList.toggle('tone-gap', cell.classList.contains('tone-gap'));
    }
    function selected() {
      for (var k = 0; k < radios.length; k++) { if (radios[k].checked) { return radios[k]; } }
      return radios[0];
    }

    radios.forEach(function (radio) {
      radio.addEventListener('change', function () { show(radio); });
      radio.addEventListener('focus', function () { show(radio); });
    });
    table.addEventListener('pointerover', function (event) {
      if (event.pointerType !== 'mouse') return;
      var cell = event.target.closest('.cell');
      if (cell && table.contains(cell)) { show(cell.querySelector('input')); }
    });
    table.addEventListener('pointerleave', function () { show(selected()); });
    var COLS = 3;
    table.addEventListener('keydown', function (event) {   /* 方向键按格子所在的行列移动，到边就停 */
      var moves = { ArrowDown: COLS, ArrowUp: -COLS, ArrowRight: 1, ArrowLeft: -1 };
      if (!(event.key in moves)) return;
      var i = radios.indexOf(doc.activeElement);
      if (i < 0) return;
      event.preventDefault();
      var target = i + moves[event.key];
      if (event.key === 'ArrowRight' && i % COLS === COLS - 1) return;
      if (event.key === 'ArrowLeft' && i % COLS === 0) return;
      if (target < 0 || target >= radios.length) return;
      radios[target].focus();
      radios[target].checked = true;
      radios[target].dispatchEvent(new Event('change', { bubbles: true }));
    });
    show(selected());
  }

  list(doc.querySelectorAll('.stage--scroller')).forEach(function (stage) {
    initScroller(stage.closest('.section'));
  });
  initGrid();
})();
</script>
</body>
</html>
```

---

## 五、自包含核对

| 检查 | 结果 |
|---|---|
| 源码里的 `http://` 或 `https://` | 0 处 |
| `<link>`、`<img>`、`@import`、`url()`、`<iframe>`、带 `src` 的 `<script>` | 0 处 |
| 资源引用 | 无。图形全部用 HTML 元素和 CSS 画出 |
| 浏览器实际发出的请求 | 只有 `file://` 地址：页面自己，以及为「无脚本」测试生成的去掉脚本的副本。测试时浏览器以「所有域名解析为不存在」启动，任何外网请求都会失败并被记录 |

---

## 六、事实零漂移核对

| 页面上的事实 | 原文位置 | 标注 | 保留 |
|---|---|:---:|---|
| AIP + Foundry + Apollo = 企业操作系统，300+ 微服务 | §2.1 L188 | ✅ | ✅ |
| 三个平台各自的一句话和所在平面 | §4.1.1 L1672–1674 | — | ✅ |
| L5 没有到 L1 的边，AIP 只能经本体看世界 | §4.1.2 L1710 | — | ✅ |
| Ontology 是架构的心脏 | §2.1 L182、§4.1.1 L1676 | ✅ | ✅ |
| Q2-2026 CEO 信 0 处提及 healthcare | §2.1 L195 | ✅ | ✅ |
| OntoNexus 对标：业务/技能 Agent + 四域数据平台 + Nexent Runtime | §2.1 L189 | — | ✅ |
| Ontology 的官方定义 | §3.1.1 L713 | ✅ | ✅ |
| 四重集成、六个构件、三支柱 | §3.1.1–3.1.2 L715–741 | — | ✅ |
| 本体被当作可编译的源码 | §3.4.0 L1162–1164 | — | ✅ |
| 定义 → 编译 → SDK → 后端实现 → 治理评审 | §8.2.0 L3518 | — | ✅ |
| 一次 build 三件产物；专利 US 2026/0236234 A1 claim 1 | §4.4.1 L2009 | ✅ | ✅ |
| 本体变更像 Pull Request（英文原句） | §3.2.3 L910 | ✅ | ✅ |
| OntoNexus 五处差距 | §8.6.1 L4120–4126（2026-12-02 实码） | — | ✅ |
| 机制层已立住、接线层几乎为零、外部证明一腿绿一腿红 | §8.2.0 L3524–3528 | — | ✅ |
| 九宫格的九个格子和横切六类 | §8.1.2.1 L3131–3137 | ✅ | ✅ |
| 九格各自的现状和判断 | §8.1.2.1 L3143–3151 | 5 格带 ⚠️，4 格不带 | ✅ |
| Product Delivery 是非对称优势 | §8.1.2.1 L3153 | — | ✅ |

**facts_preserved = true**。页面没有新增事实。⚠️ 只出现在原文带 ⚠️ 的五格（Language、Engine、Toolchain、Agents & Automations、Product Delivery），半格、够用等四格照原文不带。

九宫格的配色只表达原文明确说过的两件事：深青底标出「已经更强的那两格」（§8.1 收束，L3504），红框标出「最大缺口」（L3144）。其余七格不做分级，页面上写明了这一点。

---

## 七、规则覆盖

| 技能规则 | 应用点 | 达标 |
|---|---|---|
| 单文件，内联 CSS/JS，双击可开 | 一个 `.html`，0 外部请求 | ✅ |
| 令牌在 `:root` | 颜色、字号、间距、圆角、动效各一组变量；深色值在 `prefers-color-scheme: dark` 里覆盖 | ✅ |
| 无内联魔法值 | 浏览器实测：全页 13 个颜色值全部来自令牌，圆角 4 种，线宽 1 种 | ✅ |
| 语义色，一色一义 | primary = Palantir，strong = OntoNexus，accent = 交互，danger = 缺口 | ✅ |
| 复用画师令牌，不另起色板 | 见第三节的出处表 | ✅ |
| 标题承载一个核心观点 | h1 用原文的一句话收束：「Palantir 用引擎把语义变成产品；我们用语义把工程变成标准。」 | ✅ |
| 一节一个概念，一个控件演示一件事 | 四节四控件 | ✅ |
| 第一帧就有内容 | 1440×900 下首屏能看到标题、目录和第一张图 | ✅ |
| 默认状态已经正确，交互只揭示后果 | 四重集成默认全开；九宫格默认选中 Product Delivery | ✅ |
| 每个控件键盘可用，不困住焦点 | Tab 依次经过 26 个停靠点，顺序与 DOM 一致 | ✅ |
| 动效有含义，尊重 `prefers-reduced-motion` | 只保留滚动驱动的进度条和状态切换的过渡；减少动态效果时全部关闭 | ✅ |
| 事实零漂移，保留 ✅/⚠️ | 见第六节 | ✅ |

**rule_coverage = 12/12**。

---

## 八、可访问性核对（WCAG 2.2 AA）

「证据」一列是 2026-12-12 的浏览器实测，方法见第九节。

| # | 要求 | 证据 | 结果 |
|---|---|---|---|
| 1 | 语义结构：`header`、`nav`、`main`、`footer`，每节 `aria-labelledby`；标题 h1 → h2 → h3 不跳级 | 标题序列 H1, H2, H3×7, H2, H3×4, H2, H3×6, H2, H3×2 | ✅ |
| 2 | 每个控件有可访问名称；`aria-labelledby`、`aria-describedby`、`for` 指向的 id 都存在 | 34 个可聚焦控件，0 个缺名称，0 个断引用 | ✅ |
| 3 | 2.1.1 键盘：全部功能可用键盘操作 | 点选、开关、逐步、九宫格都做了键盘实测；Tab 走完 26/26 个停靠点，无陷阱 | ✅ |
| 4 | 2.4.7 焦点可见 | 焦点环 2px；隐藏的原生复选框和单选按钮把焦点环画在各自的标签上，已实测 | ✅ |
| 5 | 2.4.11 焦点不被遮挡（2.2 新增） | 每个控件聚焦时都完整在视口内，没有被钉住的图盖住；手机上钉住的图下方的说明也可见 | ✅ |
| 6 | 1.4.3 文字对比度 ≥ 4.5:1 | 浅色桌面 269 个文本节点、深色桌面 269 个、手机 257 个、320 宽 257 个，全部达标 | ✅ |
| 7 | 1.4.11 非文字对比度 ≥ 3:1 | 29 个控件的边界与相邻颜色之比都 ≥ 3:1 | ✅ |
| 8 | 1.4.1 不只靠颜色 | 当前步有「第 n 步」文字和加粗；选中的格子有 ✓ 记号；关掉的一重写着「已关闭」 | ✅ |
| 9 | 2.5.8 目标尺寸 ≥ 24×24 CSS px（2.2 新增） | 34 个控件都 ≥ 24×24，高度都 ≥ 44px | ✅ |
| 10 | 1.4.10 重排：320 CSS px 宽下不出横向滚动条 | 320、390、720 三种宽度下页面宽度都等于视口宽度 | ✅ |
| 11 | 1.4.12 文本间距：放大行高和字距后不丢内容 | 行高 1.5 倍、字距 0.12em、词距 0.16em 下无溢出、无裁切 | ✅ |
| 12 | 减少动态效果 | `prefers-reduced-motion: reduce` 下进度条不显示、过渡关闭、「下一步」直接跳到目标 | ✅ |
| 13 | 不依赖脚本 | 去掉全部 `<script>` 后：12 段说明和 9 格现状都在；四重集成仍可开关；步骤链接仍能跳转 | ✅ |
| 14 | 2.2.2 没有自动开始的动画 | 页面没有自动播放的动画；进度条只随读者滚动变化 | ✅（按构造） |
| 15 | 深浅色都达标 | `prefers-color-scheme: dark` 下同样跑了第 6、7 项 | ✅ |

读屏相关的语义按 ARIA 1.2 和 APG 的规定写：步骤指示器的链接用 `aria-current="step"`，九宫格用原生单选按钮放在原生 `<table>` 里，详情用 `<output>` 并通过 `aria-describedby` 关联到每个单选按钮。

**没有验证的部分**：

- 没有用真实的读屏软件测试（VoiceOver、NVDA）。名称、角色、状态、描述是按结构核对的。
- 只在 Chromium 159（无头模式）里测过，Firefox 和 Safari 没有测。
- 没有在真实手机上测过，手机尺寸是模拟的。
- 截图的目视检查见第九节。

---

## 九、验证记录

**怎么测的**：用本机的 Chromium 无头浏览器加载页面，通过 DevTools 协议发送真实的鼠标和键盘事件。浏览器启动时把所有域名解析设为失败，并记录每一个网络请求。共 80 项检查，80 项通过。

| 范围 | 检查数 | 内容 |
|---|:---:|---|
| 静态与加载 | 9 | 无外部地址；无异常；默认状态正确 |
| 桌面浅色整体检查 | 1 | 标题层级、名称、对比度、目标尺寸、重排，以及文字不溢出、不贴边、同行对齐、无孤字 |
| 结构 1 | 11 | 点 Foundry、心脏；上下步；键盘 Enter；滚动驱动；焦点留在链接上 |
| 结构 2 | 6 | 点选和空格键开关；Tab 移动；恢复默认 |
| 结构 3 | 5 | 点节点；上下步到头；已走过的节点标记 |
| 结构 4 | 19 | 悬停预览、移开恢复、点选、四个方向键、到边停止、焦点环 |
| 键盘与重排 | 4 | 跳过链接；Tab 全程；焦点不被遮挡；文本间距 |
| 设计 | 4 | 字号逐级 ≥ 1.25 倍；标题上方留白 ≥ 1.5 倍下方；一种字体；无阴影；颜色和圆角全部来自令牌；文本块无重叠（1440 和 720 两种宽度各查一遍，720 宽再查一次重排） |
| 深色与手机 | 13 | 深色桌面和手机；手机上钉住的图不超过视口 30%；390 和 320 宽下无横向滚动 |
| 减少动态效果 | 3 | 进度条隐藏；过渡关闭；直接跳转 |
| 无脚本 | 3 | 内容完整；开关仍可用；链接仍可跳转 |
| 整轮 | 2 | 全程没有异常；全程没有外部请求 |

测试过程中修掉的问题（都是先在浏览器里复现，再改）：

- 九宫格的脚本没有找到表格（表格缺 `id`），悬停和方向键都不生效。
- 手机宽度下节内仍是两栏，编译链的节点被挤到 10px 宽，页面出现横向滚动。
- Foundry 这一块里的心脏链接盖住了 Foundry 链接的中心，点 Foundry 会点到心脏。现在两个链接上下排列，不重叠。
- 手机上「上一步」到头后按钮边框对比度只有 1.31:1，已改成 3:1 以上的边框色。
- 390 和 320 宽度下，九宫格格子里的英文长词溢出格子，几个短标签折行后最后一行只剩一个字。已让长词可以断行、窄屏缩小格子标题，并让短标签各行的长度接近。

**目视检查**：**没有做成。** 本次会话里能用的模型都不能看图，派出去复核的 agent 也不能，所以 23 张截图没有被任何人眼或能看图的模型看过。作为替代，做了两层数值检查：

- 对渲染结果逐项量：没有内容溢出所在的框；文字离框边至少 3px；同一行的框顶部对齐、高度一致；界面上的短标签最后一行不是孤字。1440、720、390、320 四种宽度都查过，其中 1440 和 390 两种宽度深浅各查了一次。
- 对每张截图做像素统计：23 张都能解码，浅色图的平均亮度在 230–244 之间，深色图在 15–30 之间，有内容的像素占 3%–12%，每张图有 77–216 种颜色。

这些检查能说明页面渲染出了内容、主题正确、没有量得出来的排版错误。它们不能代替审美判断。请打开页面看一眼观感。截图只存在于测试时的临时目录，没有入库。

**没有做的验证**见第八节末尾。

---

## 十、结论

HTML-EXPLAIN 技能在《Palantir 对标洞察》的四个结构上验证通过：

- 产出一个真实的单文件页面，离线可用，四个结构都能点、能切换、能逐步走。
- 版式和取舍有出处：钉住的图、不劫持滚动、正文不做滚动动画、脚本不运行时内容仍完整。
- 令牌沿用画师已有的一组色值，深浅两套。
- 事实零漂移：数字、名称和 ✅/⚠️ 逐条对回原文。
- WCAG 2.2 AA 的 15 项要求逐项有实测证据；读屏软件、Firefox、Safari 和真机没有测，已如实列出。

`npm run check` 结果：通过。输出是 `check ok: 60 skills, 22 playbooks, 2 agents, 11 guide pages, 97 commands, deterministic rebuild, zero unadapted cursor-isms`，退出码 0。运行前后，构建生成目录的摘要一致（`e907821a…`）。这次新增的文档不在检查范围内，也没有触动任何构建产物。
