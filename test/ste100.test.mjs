import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitSentences, sentenceStats, passiveVoice, multiIdea, ruleCoverage, score } from "../fleet/ste100.js";

const md = readFileSync(new URL("../fleet/docs/trials/ste100-palantir-rewrite.md", import.meta.url), "utf8");

function prose(section) {
  return section
    .split("\n")
    .filter((l) => {
      const t = l.trim();
      if (!t) return false;
      if (/^>\s/.test(t)) return false; // blockquote = quotation, not author prose
      if (/^#{1,6}\s/.test(t)) return false; // heading
      if (/^\|/.test(t)) return false; // table row
      if (/^---/.test(t)) return false;
      return true;
    })
    .join("\n");
}

const sec1 = md.split("## 一、原文")[1].split("## 二、")[0];
const sec2 = md.split("## 二、STE100 改写后")[1].split("## 三、")[0];

test("splitSentences handles 。!? and ASCII terminals", () => {
  assert.deepEqual(splitSentences("第一句。第二句!第三句?"), ["第一句。", "第二句!", "第三句?"]);
  assert.equal(splitSentences("One. Two. Three.").length, 3);
});

test("passiveVoice catches English be+participle", () => {
  assert.equal(passiveVoice("the receipt is signed by the judge"), true);
  assert.equal(passiveVoice("the judge signs the receipt"), false);
});

test("multiIdea catches a packed two-fact sentence", () => {
  const packed = "FDE 模式公认开创者是 Shyam Sankar，2006 年加入，员工号 13，现任 CTO。";
  assert.equal(multiIdea(packed), true, "3+ fact separators => multi-idea");
  const single = "FDE 模式公认开创者是 Shyam Sankar。";
  assert.equal(multiIdea(single), false);
});

test("palantir original scores LOWER coverage than the STE100 rewrite", () => {
  const original = ruleCoverage(prose(sec1));
  const rewrite = ruleCoverage(prose(sec2));
  assert.ok(original < rewrite, `original ${original} should be < rewrite ${rewrite}`);
  assert.ok(rewrite >= 0.8, `rewrite ${rewrite} should be >= 0.8`);
});

test("score() returns coverage + stats + issues deterministically", () => {
  const s = score(prose(sec2));
  assert.equal(typeof s.coverage, "number");
  assert.equal(s.coverage, ruleCoverage(prose(sec2)));
  assert.ok(Array.isArray(s.issues));
  assert.equal(s.stats.sentences >= 1, true);
});

test("EN before/after: packed passive sentence scores 0, clean rewrite scores 1", () => {
  const before = "The receipt, which is signed by the judge after the author commits the code, is then stored in the ledger so that it can be verified offline.";
  const after = "The author commits the code. The judge signs the receipt. The ledger stores the receipt. A reader can verify the receipt offline.";
  assert.equal(ruleCoverage(before), 0);
  assert.equal(ruleCoverage(after), 1);
});

test("sentenceStats is deterministic across calls", () => {
  const text = prose(sec2);
  const a = sentenceStats(text);
  const b = sentenceStats(text);
  assert.deepEqual(a, b);
  assert.equal(a.sentences, b.sentences);
});
