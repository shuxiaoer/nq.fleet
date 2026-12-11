---
name: ste100
description: "Rewrite technical prose to ASD-STE100 simplified standard: one idea per sentence, operation sentences under 20 words, active voice, one word one meaning. Use for any reader-facing text (reports, docs, marketing)."
license: MIT
---

# STE100

Apply the ASD-STE100 (Aerospace Simplified Technical English) rules to reader-facing text. The goal is a reader who understands each sentence on first read, with no re-reading.

## Rules

1. **One idea per sentence.** Split any sentence that carries two or more facts. If you see "and", "which", or a comma chain joining separate facts, split it.
2. **Operation sentences: 20 words or fewer.** A sentence that says how to do something (imperative, a step, a procedure) stays under 20 words. For Chinese, the equivalent is one short clause: one subject, one verb, one object.
3. **Active voice.** Say who does what. "The judge signs the receipt" not "the receipt is signed by the judge".
4. **One word, one meaning.** Pick one term per concept and use only that term for it. Do not let a word mean two things (e.g. "close" only means "shut", never "near"). Do not swap synonyms for the same thing.
5. **Facts outrank rules.** Keep every number, every quoted source, and every confidence mark (✅ confirmed / ⚠️ inferred) exactly as the source states it. If a rule and a fact conflict, keep the fact.
6. **80% is the floor.** You do not have to reach 100%. If a sentence cannot obey all rules and still stay accurate and natural, obey at least 80% and keep the meaning.

## How to apply

- Work sentence by sentence. For each sentence: does it carry one idea? Is it active? Is the term used consistently? Is an operation sentence over the limit?
- Rewrite, do not just annotate. Output the cleaned text, not a list of complaints.
- Keep the source's structure (headings, tables, ✅/⚠️ marks) unless the structure itself breaks a rule.

## Before / after

Before (two ideas, passive, 34 words):
> "The receipt, which is signed by the judge after the author commits the code, is then stored in the ledger so that it can be verified offline."

After (one idea per sentence, active, short):
> "The author commits the code. The judge signs the receipt. The ledger stores the receipt. A reader can verify the receipt offline."

## What this skill does not do

It does not change facts, drop citations, or soften a confidence mark. It does not translate. It does not add sentences that carry no fact. It makes the same facts easier to read.
