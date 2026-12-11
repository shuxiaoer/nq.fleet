# STE100 最佳化验证 — 可度量规则 + checker API + palantir 实测
<!-- lint: no-author-required -->

> 验证项: REQ-EXP-STE100-001 / REQ-EXP-L1-VERIFY-001 · 技能: `ste100` · 执行: 墨客（fleet-moke）
> 说明: 本页记录 STE100 从「散文规则」升级为「可度量能力」——deterministic checker + 真实评分。

---

## 一、可度量规则（checker 强制执行）

| 规则 | checker 实现 | 判定 |
|---|---|---|
| 一句一件事 | `multiIdea()`: 事实分隔符 ≥ 3（，,：:；; 与/和/及）或 句长 ≥ 30 词单位 | 超标即 multi-idea |
| 操作句短 | `overLength()`: CJK ≥ 40 词单位；ASCII > 20 词 | 超标即 over-length |
| 主动语态 | `passiveVoice()`: 英文 be+过去分词；中文 被+动词 | 命中即 passive |
| 引文/事实豁免 | `isExempt()`: 整句引文、长引文段（≥10 字符）、✅/⚠️ 引用标记 | 豁免不计入覆盖 |
| 一词一义 | 人工/LLM 规则（checker 不强制，需词表） | 技能正文说明 |

> 设计：`、` 是枚举（一个动词下的对象列表），不算事实分隔符；`《》「」` 与引用括号豁免，避免把引文当作者散文。

## 二、checker API（fleet/ste100.js）

```js
import { splitSentences, sentenceStats, passiveVoice, multiIdea, ruleCoverage, score } from './fleet/ste100.js';

score(text) -> { coverage: 0..1, stats: { sentences, avg_words, max_words, over_20, passive, multi_idea }, issues: [{ sentence, words, issues: ['passive','multi-idea','over-length'] }] }
```

技能里的「Measure it」命令：`node --input-type=module -e "import('./fleet/ste100.js').then(m=>{const r=m.score(process.argv[1]);console.log('coverage',r.coverage,'| issues',r.issues.length)})" "<text>"`

## 三、palantir 实测（原文 vs 改写）

来源：`fleet/docs/trials/ste100-palantir-rewrite.md` §一（原文）/ §二（改写）。

| 指标 | 原文（§一） | 改写（§二） |
|---|---|---|
| coverage | **0.82** | **1.00** |
| 句数 | 11 | 17 |
| avg_words | 18.6 | 16.0 |
| max_words | 34 | 25 |
| over_20 | 0 | 0 |
| passive | 0 | 0 |
| multi_idea | 2 | 0 |

**结论**：改写把两句「一句多事实」拆成一句一句，覆盖从 0.82 升到 1.00；数字、引文、✅ 标注、人名、代号全部保留（见 ste100-palantir-rewrite.md §三 事实零漂移核对）。

## 四、测试（test/ste100.test.mjs，7 项全绿）

| 测试 | 断言 |
|---|---|
| splitSentences | 。!? 与 ASCII 终端正确切分 |
| passiveVoice | `is signed by` 命中；主动句不命中 |
| multiIdea | 3+ 事实分隔符的多事实句命中；单事实句不命中 |
| palantir | original < rewrite 且 rewrite ≥ 0.8 |
| score() | coverage + stats + issues 确定性返回 |
| EN before/after | 打包被动句 0，干净改写 1 |
| sentenceStats | 两次调用结果一致 |

## 五、best-in-class 依据

- **ASD-STE100**（Simplified Technical English，Aerospace standard ASD-STE100）是工业界公认的可读性标准：一句一件事、操作句 ≤ 20 词、主动语态、一词一义。checker 把这些规则变成可度量。
- **Deterministic + dependency-free**：纯 Node stdlib，无第三方依赖；同一输入同一输出，适合 CI 门禁。
- **Measurable, not eyeball**：技能要求 agent 跑 checker 报数字，而不是「我觉得更清晰了」。
- **Facts outrank rules**：引文、数字、✅/⚠️ 豁免——规则服务于事实，不覆盖事实。
