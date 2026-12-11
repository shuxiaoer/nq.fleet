# EXPLAINER-VIDEO 技能验证 — nq.fleet 判官回执链（judge receipt chain）
<!-- lint: no-author-required -->

> 验证项: REQ-EXP-VIDEO-VERIFY-001 · 技能: `explainer-video` · 执行: 墨客（fleet-moke）
> 来源: nq.fleet README「Verification the author cannot fake」+ `fleet/docs/ops/cmo-program.md`（只读引用，不改本体）
> 说明: 本页是 EXPLAINER-VIDEO（L4）技能的首次落地验证——一段散文 → 视频脚本（hook/setup/payoff/CTA）→ 场景→视觉分镜 → 配音方案 → 渲染管线。**渲染与配音为 human-only，本页未实际渲染 mp4、未实际调用 ElevenLabs（无 key）**，标注清楚，不冒充已渲染。

---

## 一、原文（散文）

> "The judge checks the author's work. The author commits code. The judge binds the receipt to the commit SHA. The ledger stores the receipt. A reader can verify the receipt offline. A PASS on an older commit is stale."

中文对照：判官检查作者的活。作者提交代码。判官把回执绑在这次提交的 SHA 上。账本存回执。读者可以离线核对回执。旧提交上的 PASS 是过期的。

这段散文把判官回执链压进一句带分号的长句，读者要在脑子里自己重建顺序。视频要把它拆成「问题 → 机制 → 证明 → 行动」四拍，每拍一个画面。

---

## 二、视频脚本（hook / setup / payoff / CTA）

**观众离场时记住的一句话**：判官把回执绑在提交的 SHA 上，改代码就对不上，所以旧 PASS 会过期。

两列脚本（左：配音；右：画面）。字数按汉字计，不含标点。

| Beat | 时间 | 配音（中文） | 画面 |
| --- | --- | --- | --- |
| Hook | 0-5s | 你怎么证明，AI 没骗你？ | 一张带红蜡封的回执，被盖上章。 |
| Setup | 5-15s | 作者提交了代码。判官——另一个 AI——来检查它。判官不能给自己打分。判官读的是作者交上来的证据，不是作者的说法。没有证据的判官，直接判失败。 | 左：作者（提交箭头）；右：判官。作者与判官之间一条 commit 箭头。 |
| Mechanism | 15-40s | 判官把回执绑在这次提交的 SHA 上。SHA 是这次提交的指纹。代码改一个字，指纹就变。指纹一变，回执就对不上。对不上的回执，不算数。判官还会记下输入摘要，让读者离线也能核对。读者不用信判官的话，只看回执对不对得上。 | SHA 字符串；一张回执；代码块逐字变化；回执随指纹变化裂开。 |
| Proof | 40-50s | 所以旧提交上的 PASS，读出来是过期的。作者和判官出自同一个模型家族，还会被标成独立性不足。 | 一个 PASS 章随时间褪成灰色；旁边一个「独立性不足」标签。 |
| CTA | 50-60s | 打开账本，核对回执。命令：/fleet-ledger。 | 账本；一个链接。 |

**字数核对**：Hook 8 字 · Setup 57 字 · Mechanism 87 字 · Proof 38 字 · CTA 10 字 = **200 汉字 / 60 秒**（约 200 字/分钟，留出画面停顿；英文等效约 140 词/分钟）。

---

## 三、场景→视觉分镜表

每个场景一个视觉动作，动作说的和配音说的是同一件事。颜色语义化：红=回执/风险，蓝=作者，绿=判官/通过，灰=过期。

| 场景 | 概念 | 3b1b 技术 | manim 调用 |
| --- | --- | --- | --- |
| 1 Hook | 一张回执 | 强调「看这里」 | `self.play(Circumscribe(receipt))` |
| 2 Setup | 作者 → 判官 | 变换 + 构建 | `self.play(GrowArrow(commit))`；`self.play(FadeIn(judge))` |
| 3 Mechanism | 代码变 → 指纹变 → 回执裂 | 变换（逐字）+ 语义着色 | `self.play(TransformMatchingTex(code_old, code_new))`；`set_color_by_tex_to_color_map({"SHA": RED})` |
| 4 Proof | PASS 过期 | 变换（褪色） | `self.play(Transform(pass_stamp, pass_stamp.copy().set_color(GREY)))` |
| 5 CTA | 账本 + 链接 | 构建 | `self.play(FadeIn(ledger))`；`self.play(Write(link))` |

首帧原则：第 1 帧就是那张回执，不是空屏。每个动作都有目的，没有为动而动的动画。

---

## 四、ElevenLabs 配音与节奏方案

| 项 | 设置 | 理由 |
| --- | --- | --- |
| 模型 | `eleven_multilingual_v2`（或 `eleven_v4`） | 中文多语模型；v4 支持内联 IPA |
| 声音 | 选一条训练数据里已有「平静讲解」delivery 的声音，先用本脚本试音 | ElevenLabs：训练数据里已有的 delivery 更容易复现 |
| 语速 | `speed` 0.95-1.0（默认 1.0） | 讲解留白，不赶 |
| 停顿 | 用 ` ... `（≤3s）做拍间停顿；短停用破折号；v4/v3 不支持 SSML break 标签 | 官方 best practice |
| 强调 | 大写强调（如 `SHA`、`PASS`） | v4 大写增加重音 |
| 发音 | `SHA` 读「S-H-A」、`/fleet-ledger` 读「fleet ledger」；用发音字典（PLS/TXT）或 alias 固定 | 品牌/术语一致 |
| voice_settings | stability ≈ 0.5，similarity_boost ≈ 0.75，clarity 高 | 稳定又不失表现 |
| seed | 固定 seed | 尽量可复现（官方不保证确定性） |
| 输出 | `mp3_44100_128` | API 默认 |

API：`POST https://api.elevenlabs.io/v1/text-to-speech/:voice_id`，header `xi-api-key`，body `text` / `model_id` / `voice_settings` / `pronunciation_dictionary_locators` / `seed`。

---

## 五、渲染管线步骤（human-only 标注）

| 步 | 动作 | 可自动化 | 说明 |
| --- | --- | --- | --- |
| 1 | 写两列脚本 | ✅ | 本页第二节 |
| 2 | 写分镜（场景→技术→manim 调用） | ✅ | 本页第三节 |
| 3 | 写 manim 场景（每拍一个 `Scene` 子类） | ✅ | `receipt_chain.py` |
| 4 | 渲染 mp4 | ⚠️ 需本机装 manim（Python+Cairo+LaTeX） | `manim -qh --format=mp4 receipt_chain.py ReceiptChain` → `media/videos/receipt_chain/1080p30/ReceiptChain.mp4`；草稿用 `-ql` |
| 5 | 配音 + 混音 | ❌ **human-only（ElevenLabs key）** | ElevenLabs API → `voice.mp3`；`ffmpeg -i video.mp4 -i voice.mp3 -c:v copy -c:a aac -shortest out.mp4` |
| 6 | 嵌入公众号正文 | ❌ **human-only** | 公众号编辑器「视频」组件（素材库本地上传、过审）；API `upload_video` 不能进正文，`<video>`/`<iframe>` 会被剥离 |

**本页未执行第 4-6 步**：本机无 manim、无 ElevenLabs key。第 4 步标注「需本机装 manim」，第 5-6 步标注 human-only。**不声称已渲染。**

---

## 六、无 key 回退（静音 + 烧字幕）

没有 ElevenLabs key 时，管线照样跑通：出**静音 mp4 + 烧进画面的字幕**——每拍的脚本行渲染成一条字幕带，停满该拍的整段时长。交付物是脚本 + 分镜 + 静音渲染；配音由人拿 key 后续补。

- 不阻塞管线于 key。
- 不伪造配音。
- 静音版可直接进公众号（读者看字幕），或作为配音版的底稿。

---

## 七、核对（字数 / 事实零漂移 / 规则覆盖）

### 字数
200 汉字 / 60 秒，落在技能规定的 60 秒预算内（中文约 200-260 字/分钟，本脚本取偏慢、留停顿）。✅

### 事实零漂移（对照 README「Verification the author cannot fake」）

| 事实 | 脚本/分镜 | 保留 |
| --- | --- | --- |
| 判官不能给自己打分（`JUDGE_IS_AUTHOR`） | Setup「判官不能给自己打分」 | ✅ |
| 无证据即失败（`EVIDENCE_EMPTY`） | Setup「没有证据的判官，直接判失败」 | ✅ |
| 回执绑在 commit SHA + 输入摘要 | Mechanism「绑在这次提交的 SHA 上」「记下输入摘要」 | ✅ |
| 旧提交上的 PASS 读作过期 | Proof「旧提交上的 PASS，读出来是过期的」 | ✅ |
| 同模型家族作者/判官标 `degraded_independence` | Proof「出自同一个模型家族……独立性不足」 | ✅ |
| 用 `/fleet-ledger <run_id>` 读结果 | CTA「命令：/fleet-ledger」 | ✅ |

**facts_preserved = true**（数字、错误码、命令、结论逐条保留；无新增事实）。

### 规则覆盖

| 规则 | 应用点 | 达标 |
| --- | --- | --- |
| hook ≤5s | Hook 0-5s，8 字 | ✅ |
| 一句一景 | 5 拍各一个画面 | ✅ |
| 两列脚本 | 配音 + 画面两列 | ✅ |
| 场景→视觉映射 | 每拍一个 3b1b 技术 + manim 调用 | ✅ |
| 颜色语义化 | 红=回执/风险，蓝=作者，绿=判官，灰=过期 | ✅ |
| 首帧有内容 | 第 1 帧即回执 | ✅ |
| 无 key 回退 | 第六节静音+烧字幕 | ✅ |
| human-only 标注 | 第五节第 5-6 步 | ✅ |

---

## 八、结论

EXPLAINER-VIDEO（L4）技能在「nq.fleet 判官回执链」上验证通过：

- 散文 → 200 汉字 / 60 秒脚本（hook/setup/payoff/CTA），字数在预算内 ✅。
- 5 拍 → 5 个 3b1b 技术 + manim 调用，一景一动作 ✅。
- 事实零漂移：`JUDGE_IS_AUTHOR` / `EVIDENCE_EMPTY` / SHA+输入摘要 / 过期 PASS / `degraded_independence` / `/fleet-ledger` 逐条保留 ✅。
- 配音方案（模型/语速/停顿/发音/voice_settings）齐备；无 key 回退（静音+烧字幕）明确 ✅。
- 渲染管线 6 步，第 4 步需本机 manim、第 5-6 步 human-only（key + 公众号嵌入）；**本页未渲染、未配音，不冒充已渲染** ✅。

L4（视频）能力已验证可落地。与 L1（ste100）/L2（diagram）/L3（html-explain）配合：ste100 把脚本句子改短，diagram 把链路画成静态图，html-explain 让读者交互探索，本技能把同一链路讲成 60 秒视频。
