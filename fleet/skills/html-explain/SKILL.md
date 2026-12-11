---
name: html-explain
description: "Turn one topic into a beautiful, interactive single-page HTML explainer. Reuse the designer's Stitch design tokens when a host design system exists; only build new tokens when there is none."
license: MIT
---

# HTML explain

Turn one topic into a beautiful, interactive single-page HTML explainer. This is level 3 of the Karpathy 4-level explanation model (L1 prose → L2 diagram → L3 interactive HTML → L4 video). HTML is the right level when the reader must explore, change a parameter, or try things — when the reader drives, not just reads. A static page that reads like a document is L1 in disguise; the interaction is the point.

## When to use HTML (vs prose vs diagram vs video)

| The reader needs... | Use | Why |
| --- | --- | --- |
| to read at their own pace, copy a command, look a fact up | L1 prose (`ste100`) | Text is searchable and copyable; HTML is not. |
| to see a structure at a glance, on one screen | L2 diagram (`diagram`) | A static shape is the point; interaction adds nothing. |
| to explore, change a parameter, try things | L3 interactive HTML (`html-explain`) | The reader drives; a fixed page cannot respond. |
| to watch a process unfold, a transformation, a build-up | L4 video (`explainer-video`) | The idea is temporal; motion and voice carry it. |

HTML is the right tool when the idea has a parameter the reader can tune (a budget, a threshold, a timeline), a state the reader can toggle (before/after, on/off), or a path the reader can choose (a decision tree). It is the wrong tool when the reader must copy a command or look a fact up — that is L1.

## Design system first (Stitch tokens)

Do not invent a look per page. Reuse the designer's Stitch design tokens when a host design system exists; only build new tokens when there is none.

1. **Host tokens first.** If the host already has a design system (e.g. `onx-ui-shell`'s `var(--onx-*)`, or a `tokens.json`), consume its tokens. Do not build a competing palette. Read the host's `:root` and theme file, and use the same variables.
2. **No host → build a token block.** Only when there is no host design system, write a small `:root` token block at the top of the page: colors (primary, secondary, neutral, on-*), typography (display, headline, body, label), rounded, spacing, motion. Keep it in one `:root` block so it is diffable and reusable.
3. **Tokens are values, not decoration.** A token is a规范值: `--space-md: 16px`, not `gap: 16px` scattered inline. Reference tokens (`var(--space-md)`) so the page can be re-themed by editing one block.
4. **Semantic color, not rainbow.** One color, one meaning (primary = the subject, accent = the interactive element, danger = the limit). Hold the meaning for the whole page.

## Page structure

1. **One governing thought at the top.** The page's title states the one thing the reader should leave with. Everything below supports it.
2. **One interactive element per idea.** Each control (slider, toggle, tab, input) demonstrates one concept. If a control needs an "and", split it.
3. **The first frame carries the idea.** The page's initial state already shows the point; do not open on an empty or loading screen.
4. **Interaction reveals, not hides.** The reader changes a parameter to see the consequence, not to uncover a secret. The default state is already correct.

## Interaction patterns

| Concept | Interaction | Implementation |
| --- | --- | --- |
| a parameter the reader tunes (budget, threshold) | slider | `<input type="range">` + a value readout + a consequence that updates |
| a state the reader toggles (before/after, on/off) | toggle | `<button aria-pressed>` or a checkbox that swaps a class |
| a path the reader chooses (decision tree) | tabs / steps | a tab row or a stepper that shows one branch at a time |
| a comparison (A vs B) | side-by-side | two columns that highlight the difference |
| a quantity the reader should feel | animated bar / counter | a number that animates from 0 to the value on scroll into view |

Every interaction must be keyboard-accessible (tab order, `aria-pressed`, `aria-selected`) and must not trap focus. A control that only responds to a mouse is a defect.

## Visual grammar

1. **One concept per section.** A section holds one idea. If a section needs an "and", split it.
2. **Whitespace is a component.** Use the spacing tokens (`--space-sm/md/lg`) consistently; do not eyeball gaps.
3. **Type hierarchy, not size soup.** Display for the title, headline for sections, body for prose, label for controls. Do not use five sizes arbitrarily.
4. **Motion is semantic.** Animate to show a change (a value rising, a state swapping), not to decorate. Respect `prefers-reduced-motion: reduce`.
5. **Color carries meaning.** Primary = the subject, accent = interactive, danger = the limit. Do not color for prettiness.

## Correctness

1. **Single file.** The page is one `.html` file with inline CSS and JS (no external build, no CDN dependency unless the host already uses one). It must open by double-click.
2. **Tokens in `:root`.** All custom properties live in one `:root` block; components reference them.
3. **No inline magic values.** A repeated number (a color, a gap, a duration) becomes a token.
4. **Accessibility.** Semantic HTML (`header`, `main`, `section`), heading order (h1 → h2, no skips), `aria` on controls, keyboard operability, `prefers-reduced-motion`.
5. **No fact drift.** Every number, name, and claim on the page comes from the source and keeps its ✅/⚠️ mark. The interaction simplifies the presentation; it does not drop or invent a fact.

## How to apply

1. Read the topic. Decide whether the reader needs to explore (L3) or just read (L1) or watch (L4). If L3 is right, continue.
2. Check for a host design system. If present, read its `:root` and theme; if absent, write a small `:root` token block.
3. Name the one governing thought. Put it in the title.
4. List the concepts (one per section) and the interactions (one per tunable idea). Cap the controls; more than ~4 controls becomes a dashboard, not an explainer.
5. Build the page: tokens → structure → interactions → motion. Semantic color, type hierarchy, whitespace.
6. Check: single file, tokens in `:root`, accessible, `prefers-reduced-motion` respected, facts preserved.
7. Verify in a browser: keyboard through every control, toggle every state, confirm the default state already carries the idea.

## Before / after

Before (a prose paragraph):

> "The fleet has a daily budget of 10 dollars. Each role has its own daily cap. Before a role calls a model, the budget preflight estimates the cost and compares it to the remaining allowance. If the estimate exceeds the remaining, the preflight returns BUDGET_EXCEEDED and the call is refused. The verification share is at least 20 percent."

After (an interactive single-page HTML explainer):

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

The reader drags the slider and sees the preflight decision flip at the boundary. The default state (estimate $3) already shows the pass path; the interaction reveals the fail path. The facts (fleet cap 10, role cap 2.5, BUDGET_EXCEEDED) are on the page, not dropped.

## What this skill does not do

- It does not fabricate facts. Every number, name, and claim comes from the source and keeps its ✅/⚠️ mark.
- It does not build a dashboard. More than ~4 controls is a dashboard, not an explainer; split the topic.
- It does not compete with a host design system. If the host has tokens, consume them; do not build a second palette.
- It does not hide the idea behind interaction. The default state already carries the point; interaction reveals the consequence, not the idea.
- It does not ship an inaccessible page. Keyboard, ARIA, heading order, and `prefers-reduced-motion` are required, not optional.

## Sources

- Google Stitch (AI-native design tool) — DESIGN.md first: tokens before screens; three-layer framework (Anatomy / Vibe / Content); cross-screen token reuse.
- Edward Tufte, *The Visual Display of Quantitative Information* — data-ink ratio, chartjunk, small multiples.
- Barbara Minto, *The Pyramid Principle* — governing thought at the top, key lines below.
- W3C WCAG 2.2 — keyboard operability, ARIA, heading order, `prefers-reduced-motion`.
- 3Blue1Brown (Grant Sanderson) — the first-frame principle; color as semantic, not decorative.
- Observable (observablehq.com) and NYT graphics — direct labeling, annotation, interaction that reveals.
