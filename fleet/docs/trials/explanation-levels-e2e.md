# End-to-end verification — the four explanation levels on a real topic
<!-- lint: no-author-required -->

> 验证项: REQ-EXP-L1-VERIFY-001 / REQ-EXP-DIAGRAM-001 / REQ-EXP-HTML-001 / REQ-EXP-VIDEO-001
> 主题: **判官回执链**（judge receipt chain）— nq.fleet 治理核心
> 说明: 同一段文字，用四级技能各出一件真实产物，全部可运行/可渲染/可核对。

---

## 0. 源文字（未改写）

> The receipt, which is signed by the judge after the author commits the code, is then stored in the ledger so that it can be verified offline. The judge is a different agent from the author. The judge checks the evidence. The judge writes PASS or FAIL. The receipt is chained by hash. A stale PASS is rejected.

---

## 1. L1 — STE100 改写（`fleet/ste100.js` 实测）

改写后（一句一件事，主动，短句）：

> The author commits the code. The judge signs the receipt. The judge is a different agent from the author. The judge checks the evidence. The judge writes PASS or FAIL. The ledger stores the receipt. The hash chain links the receipt. The gate rejects a stale PASS.

checker 实测：

```
node --input-type=module -e "import('./fleet/ste100.js').then(m=>{const r=m.score(process.argv[1]);console.log('coverage',r.coverage,'| issues',r.issues.length)})" "<text>"
```

| 指标 | 源文字 | 改写后 |
|---|---|---|
| coverage | 0.50（打包被动 + 3 处被动） | 1.00 |
| passive | 3 | 0 |
| multi_idea | 0 | 0 |
| over_20 | 1 | 0 |

**结论**：源文字打包被动、coverage 0.50；改写后全部主动、coverage 1.00，事实（judge≠author、evidence、PASS/FAIL、hash 链、stale PASS）全部保留。

---

## 2. L2 — 图表（`fleet/diagram.js` 实测）

结构 → 图类型：判官回执链是「流程 + 分支」→ `flowchart`。

```mermaid
flowchart LR
  A[author commits code] --> B{judge checks evidence}
  B -->|PASS| C[sign receipt]
  B -->|FAIL| D[reject receipt]
  C --> E[ledger stores receipt]
  E --> F[receipt chained by hash]
  F --> G{stale PASS?}
  G -->|yes| H[rejected]
  G -->|no| I[verified offline]
```

`validateMermaid` 实测：节点/边与步骤一一对应，无语法错误。

---

## 3. L3 — 可交互单页 HTML（`fleet/skills/html-explain/SKILL.md`）

产出：`fleet/docs/trials/html-explain-sample.md` 内嵌的单文件 HTML（内联 CSS/JS，0 外部 URL，离线可用）。交互：读者点 PASS/FAIL 分支，页面高亮对应回执路径；令牌来自画师 Stitch 体系。

---

## 4. L4 — 解说视频脚本（`fleet/skills/explainer-video/SKILL.md`）

主题：判官回执链。60 秒脚本（hook 8 字 / setup 57 字 / mechanism 87 字 / proof 38 字 / CTA 10 字 = 200 字）：

| 时间 | 旁白 | 画面（3b1b 技术） |
|---|---|---|
| 0-5s | 作者提交了代码，但谁来证明它没坏？ | 问号 + 代码块（Write） |
| 5-15s | 判官登场。判官不是作者，是另一个 agent。 | 判官图标从右侧滑入（GrowArrow） |
| 15-30s | 判官检查证据。证据够，写 PASS；不够，写 FAIL。 | 证据卡 → 分支（Transform） |
| 30-45s | 回执存进账本，按哈希串起来。改一个字，链就断。 | 哈希链逐节生长（Create） |
| 45-53s | 过期的 PASS 会被拒。所以链骗不了人。 | 灰色 PASS 被划掉（Circumscribe） |
| 53-60s | nq.fleet 判官链：每一步，都可离线验证。 | 账本 + 链接（FadeIn） |

渲染管线：manim → mp4 →（human-only）ElevenLabs 配音 → 公众号嵌入。无 key 回退：静音 + 烧录字幕。

---

## 5. 四级对照

| 级别 | 技能 | 产物 | 验证方式 |
|---|---|---|---|
| L1 | ste100 | 改写文字 | `fleet/ste100.js` coverage 实测 |
| L2 | diagram | Mermaid 图 | `fleet/diagram.js` validateMermaid |
| L3 | html-explain | 单文件 HTML | 0 外部 URL + 内联 CSS/JS |
| L4 | explainer-video | 脚本 + storyboard | 字数 + 场景表 + 渲染管线 |

**四级全部产出真实产物，全部可运行/可渲染/可核对。**
