// STE100 checker — deterministic, dependency-free (Node stdlib only).
// Measures how close reader-facing text is to ASD-STE100 simplified standard:
//   one idea per sentence, operation sentences short, active voice, no packed facts.
// The checker is the measurable backbone behind the `ste100` skill; the skill
// tells an agent to RUN this and report coverage, not just eyeball.

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

function hasCJK(s) {
  return CJK_RE.test(s);
}

// Strip markdown scaffolding so the checker can be pointed at a raw report file.
export function stripMarkdown(text) {
  return String(text)
    .split("\n")
    .map((line) => line.replace(/^\s*(>+|#+|\||-|\*\*)\s*/, "").replace(/\*\*/g, ""))
    .join("\n");
}

// Split into sentences. CJK terminals (。！？) and ASCII (!?；;) always split;
// an ASCII period splits only when followed by whitespace and a capital, so
// abbreviations and decimals stay intact. Newlines split too.
export function splitSentences(text) {
  const clean = stripMarkdown(text).replace(/\r/g, "");
  const parts = clean.split(/(?<=[。！？!?；;])|(?<=\.)\s+(?=[A-Z])|\n+/);
  return parts
    .map((s) => s.trim())
    .map((s) => s.replace(/^["'“”‘’「」『』\s]+|["'“”‘’「」『』\s]+$/g, "").trim())
    .filter(Boolean);
}

// A sentence that is a pure quote, a long quotation, or a citation carries no
// author prose to grade (STE100 rule 5: quoted text / facts outrank rules).
function isExempt(sentence) {
  if (/^["'“”「」『』].*["'”」』『』]$/.test(sentence)) return true; // fully quoted
  if (/["'“”][^"'”]{10,}["'”]/.test(sentence)) return true; // long quotation span
  if (/^[（(]\s*(✅|⚠️|\[S\d)/.test(sentence)) return true; // citation marker
  if (/^\[S\d+\]$/.test(sentence)) return true;
  return false;
}

// Length in "words": CJK characters count as word-units; ASCII whitespace tokens
// count as words. Mixed sentences sum both.
export function wordCount(sentence) {
  const cjk = (sentence.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const ascii = (sentence.match(/[A-Za-z0-9][A-Za-z0-9'’\-]*/g) || []).length;
  return cjk + ascii;
}

// Passive voice: English "be + past participle"; Chinese "被 + verb".
export function passiveVoice(sentence) {
  if (/被[^\s，。！？、；]{0,8}/.test(sentence)) return true;
  if (/\b(am|is|are|was|were|be|been|being)\s+([a-z]+(ed|en)|written|given|made|seen|done|known|taken|born|put|set)\b/i.test(sentence)) return true;
  return false;
}

// Fact separators: commas, colons, semicolons, and clause-joining 与/和/及.
// Enumeration 、 is NOT a separator (a list under one verb is one idea).
// Citation parens and book/quote marks are excluded so they do not inflate the count.
export function factSeparators(sentence) {
  let s = sentence.replace(/[（(]\s*(✅|⚠️|\[S\d+\])[^）)]*[）)]/g, ""); // drop citations
  const clauses = (s.match(/[，,：:；;]/g) || []).length;
  const joins = (s.match(/(?:^|[^《》「」])与|和|及(?![^「」]*「」)/g) || []).length;
  return clauses + joins;
}

// Multi-idea: a sentence that packs 2+ facts. Heuristic: 3+ fact separators, or a
// long sentence (>= 30 word-units) that almost certainly carries more than one idea.
export function multiIdea(sentence) {
  if (factSeparators(sentence) >= 3) return true;
  if (wordCount(sentence) >= 30) return true;
  return false;
}

// Over-length: operation sentences must stay short. CJK >= 40 word-units, ASCII > 20 words.
export function overLength(sentence) {
  const words = wordCount(sentence);
  if (hasCJK(sentence)) return words >= 40;
  const asciiWords = (sentence.match(/[A-Za-z0-9][A-Za-z0-9'’\-]*/g) || []).length;
  return asciiWords > 20;
}

// Per-sentence pass: not passive, not multi-idea, not over-length.
export function sentenceStats(text) {
  const sentences = splitSentences(text);
  const graded = sentences.filter((s) => !isExempt(s));
  let over20 = 0;
  let passive = 0;
  let multi = 0;
  let totalWords = 0;
  let maxWords = 0;
  for (const s of graded) {
    const w = wordCount(s);
    totalWords += w;
    maxWords = Math.max(maxWords, w);
    if (overLength(s)) over20 += 1;
    if (passiveVoice(s)) passive += 1;
    if (multiIdea(s)) multi += 1;
  }
  const n = graded.length || 1;
  return {
    sentences: graded.length,
    avg_words: Math.round((totalWords / n) * 10) / 10,
    max_words: maxWords,
    over_20: over20,
    passive,
    multi_idea: multi,
  };
}

// Fraction of graded sentences that pass every rule (0..1).
export function ruleCoverage(text) {
  const sentences = splitSentences(text).filter((s) => !isExempt(s));
  if (!sentences.length) return 1;
  const passing = sentences.filter(
    (s) => !passiveVoice(s) && !multiIdea(s) && !overLength(s),
  );
  return Math.round((passing.length / sentences.length) * 100) / 100;
}

// Single call: score(text) -> { coverage, stats, issues[] }.
export function score(text) {
  const stats = sentenceStats(text);
  const issues = [];
  for (const s of splitSentences(text)) {
    if (isExempt(s)) continue;
    const why = [];
    if (passiveVoice(s)) why.push("passive");
    if (multiIdea(s)) why.push("multi-idea");
    if (overLength(s)) why.push("over-length");
    if (why.length) issues.push({ sentence: s, words: wordCount(s), issues: why });
  }
  return { coverage: ruleCoverage(text), stats, issues };
}
