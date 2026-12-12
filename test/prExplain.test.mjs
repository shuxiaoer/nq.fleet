import test from "node:test";
import assert from "node:assert/strict";
import { explainPR, mergeAdvice, buildMergeCard, buildPRComment, buildPRHtml } from "../fleet/prExplain.js";

// ── mergeAdvice: deterministic merge recommendation ─────────────────────

test("mergeAdvice: single commit -> 直接合并", () => {
  const a = mergeAdvice([{ headline: "feat: one thing" }]);
  assert.equal(a.strategy, "直接合并");
  assert.equal(a.count, 1);
});

test("mergeAdvice: empty -> 直接合并 (count 0)", () => {
  const a = mergeAdvice([]);
  assert.equal(a.strategy, "直接合并");
  assert.equal(a.count, 0);
});

test("mergeAdvice: clean atomic commits -> rebase", () => {
  const a = mergeAdvice([{ headline: "feat: a" }, { headline: "fix: b" }, { headline: "docs: c" }]);
  assert.equal(a.strategy, "rebase 合并");
  assert.equal(a.count, 3);
  assert.match(a.reason, /原子 commit/);
});

test("mergeAdvice: fixup! marker -> squash", () => {
  assert.equal(mergeAdvice([{ headline: "feat: a" }, { headline: "fixup! feat: a" }]).strategy, "squash 合并");
});

test("mergeAdvice: squash! marker -> squash", () => {
  assert.equal(mergeAdvice([{ headline: "feat: a" }, { headline: "squash! feat: a" }]).strategy, "squash 合并");
});

test("mergeAdvice: wip marker -> squash", () => {
  assert.equal(mergeAdvice([{ headline: "feat: a" }, { headline: "wip: b" }]).strategy, "squash 合并");
});

test("mergeAdvice: Chinese 待整理 marker -> squash", () => {
  assert.equal(mergeAdvice([{ headline: "feat: a" }, { headline: "feat: b（待整理）" }]).strategy, "squash 合并");
});

// ── explainPR: carries commit count + advice ────────────────────────────

test("explainPR: returns commits count and advice", () => {
  const pr = { number: 7, title: "feat: x", url: "u", age_hours: 1 };
  const detail = {
    body: "## Why\nDo the thing.",
    files: ["a.js", "b.js"],
    commits: [{ headline: "feat: a" }, { headline: "fix: b" }],
  };
  const e = explainPR(pr, detail);
  assert.equal(e.commits, 2);
  assert.equal(e.advice.strategy, "rebase 合并");
  assert.equal(e.advice.count, 2);
});

test("explainPR: no commits -> 直接合并, count 0", () => {
  const pr = { number: 7, title: "feat: x", url: "u", age_hours: 1 };
  const e = explainPR(pr, { body: "", files: [], commits: [] });
  assert.equal(e.commits, 0);
  assert.equal(e.advice.strategy, "直接合并");
});

// ── renderers surface 合并建议 ──────────────────────────────────────────

test("buildMergeCard: section contains 【合并建议】 with strategy", () => {
  const pr = { number: 7, title: "feat: x", url: "u", age_hours: 1 };
  const detail = { body: "## Why\nDo.", files: ["a.js"], commits: [{ headline: "feat: a" }] };
  const e = { ...explainPR(pr, detail), priority: "READY" };
  const card = buildMergeCard([e]);
  const content = card.elements[0].text.content;
  assert.match(content, /【合并建议】/);
  assert.match(content, /直接合并/);
});

test("buildMergeCard: 改动分布 shows full file paths, capped at 4 + 文件", () => {
  const pr = { number: 7, title: "feat: x", url: "u", age_hours: 1 };
  const detail = {
    body: "## Why\nDo.",
    files: ["fleet/agents.js", "scripts/check.mjs", "fleet/docs/wiki.md", "test/x.test.mjs", "README.md"],
    commits: [{ headline: "feat: a" }],
  };
  const e = { ...explainPR(pr, detail), priority: "READY" };
  const card = buildMergeCard([e]);
  const content = card.elements[0].text.content;
  // full paths present, not bare dir+count
  assert.match(content, /fleet\/agents\.js/);
  assert.match(content, /scripts\/check\.mjs/);
  // overflow uses 文件 not 模块
  assert.match(content, /\+1 文件/);
  assert.doesNotMatch(content, /模块/);
});

test("buildMergeCard: 改动分布 no files -> （无文件列表）", () => {
  const pr = { number: 7, title: "feat: x", url: "u", age_hours: 1 };
  const detail = { body: "## Why\nDo.", files: [], commits: [{ headline: "feat: a" }] };
  const e = { ...explainPR(pr, detail), priority: "READY" };
  const card = buildMergeCard([e]);
  const content = card.elements[0].text.content;
  assert.match(content, /【改动分布】\*\* （无文件列表）/);
});

test("buildPRComment: contains 合并建议 line", () => {
  const pr = { number: 7, title: "feat: x", url: "u", age_hours: 1 };
  const detail = { body: "## Why\nDo.", files: ["a.js"], commits: [{ headline: "feat: a" }, { headline: "feat: b" }] };
  const comment = buildPRComment(explainPR(pr, detail));
  assert.match(comment, /\*\*合并建议\*\*：rebase 合并/);
});

test("buildPRHtml: contains 合并建议 meta + commit count", () => {
  const pr = { number: 7, title: "feat: x", url: "u", age_hours: 1 };
  const detail = { body: "## Why\nDo.", files: ["a.js"], commits: [{ headline: "feat: a" }] };
  const html = buildPRHtml(explainPR(pr, detail));
  assert.match(html, /合并建议：直接合并/);
  assert.match(html, /1 commit/);
});
