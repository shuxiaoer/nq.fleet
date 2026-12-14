# 飞书卡片视觉规范（ONE Visual Language）

> 状态：定稿 v1.3 · 定稿：2026-12-12 · 维护：亭亭玉立（fleet-tingtingyuli）执笔
> 适用：所有经**自定义机器人**推送的交互卡片 —— PR 合并队列卡（`tools/nq.fleetcli/merge_watch.py` → `build_merge_card`）+ CMO 日报卡（`scripts/cmo-daily.mjs`）
> 真源：本文件。改任何卡片样式，先改这里并升版本号，再改代码。
> 范围外：`scripts/announce.mjs` 的"闪亮登场"海报卡（一次性发布卡，海报风格，不纳入本规范）。

---

## 一、目标与原则

**目标**：董事长在飞书里收到任何一张 nq.fleet 卡片，**3 秒内**回答三个问题——

1. **这是什么卡？**（合并队列 / CMO 日报）→ 看 header 标题前缀
2. **要我做什么？**（合并哪篇 / 写第几篇）→ 看第一行加粗标签
3. **点哪里？**（PR 链接 / 公众号后台）→ 看最后一行链接

**原则**（违反任一条 = 不合规）：

| # | 原则 | 含义 |
|---|---|---|
| P1 | **一种格式** | 所有通知卡共用同一模板：header + sections + footer。不因卡片类型而变结构 |
| P2 | **标签固定** | 加粗标签只用固定词汇表（§五），不临时造词 |
| P3 | **顺序固定** | 标题行 → 为什么 → 改了什么 → 链接，永不调换 |
| P4 | **一事实一行** | 每行只讲一件事；行数有上限（§七） |
| P5 | **零重复** | PR 标题在卡里只出现一次；一句话不复述标题 |
| P6 | **层级靠加粗，不靠颜色** | lark_md 只有加粗/链接/换行可用；颜色语义只由 header 承载 |

---

## 二、现状（为什么要统一）

`buildMergeCard` 现状（2026-12-12 dry-run 实测，见 §九样例前的"现状 JSON"）：

| 问题 | 现状 | 后果 |
|---|---|---|
| header 无类型标记、无状态 | 恒 blue；单 PR 标题 `#192 · …`，多篇 `【待你合并 · 编队】N 篇待合并` | 群聊里分不清卡类型；冲突不可见 |
| 多篇之间无 hr | 3 篇以上糊成一片 | 扫读失败 |
| footer 是长 div 文本墙 | "每篇用 ste100…完整图表见…" | 元信息抢正文 |
| 改动分布不设上限 | 10 模块 PR 一行 10 项 | 文字墙 |
| 篇数不设上限 | 10 篇 = 40 行 | 文字墙 |

CMO 日报卡（`cmo-daily.mjs`）尚未建——**建的时候直接套本规范**，不再发明第三种样式。

---

## 三、卡片解剖（ONE 模板）

```
┌─ header（彩色标题条，唯一颜色来源）──────────────┐
│ 【待合并】3 篇待处理 · 1 篇冲突                 │   ← 是什么 + 紧急度
├──────────────────────────────────────────────┤
│ **#199 · fix: ruff 门禁误报**                 │   ← 哪一篇（多篇卡才有）
│ **【一句话】** 修掉误报门禁规则，恢复合并通道  │   ← 为什么
│ **【改动分布】** ci-workflow 2 · scripts 1    │   ← 改了什么
│ [打开 PR →](https://github.com/…/pull/199)   │   ← 点哪里（每节最后一行）
├──────────────────────────────────────────────┤   ← hr（篇与篇之间）
│ …（第 2 篇，同结构）…                          │
├──────────────────────────────────────────────┤   ← hr（正文与 footer 之间）
│ 来源：gh PR 元数据 · 合并后自动销账 · …       │   ← note（最小灰字，一行）
└──────────────────────────────────────────────┘
```

**JSON 骨架**（只允许这三种 element + header + config）：

```json
{
  "config": { "update_multi": false, "wide_screen_mode": true },
  "header": { "template": "<blue|orange>", "title": { "tag": "plain_text", "content": "【类型】摘要" } },
  "elements": [
    { "tag": "div", "text": { "tag": "lark_md", "content": "<section>" } },
    { "tag": "hr" },
    { "tag": "div", "text": { "tag": "lark_md", "content": "<section>" } },
    { "tag": "hr" },
    { "tag": "note", "elements": [{ "tag": "plain_text", "content": "<footer 一行>" }] }
  ]
}
```

---

## 四、Header 规则

### 4.1 颜色语义（按类型固定，只用两色）

| template | 语义 | 适用 |
|---|---|---|
| `blue` | 需你动作 | 待合并卡（单篇/多篇） |
| `orange` | 例行信息 | CMO 日报 |

> 颜色**按类型固定**，不随篇数/状态变。冲突状态以文字进 header（见 §4.2 `· 冲突`），不用第三色——颜色只标"这是哪类卡"，状态由文字表达。

### 4.2 标题规则（动态，但模式固定：`【类型】摘要`）

| 卡片 | 标题 | 上限 |
|---|---|---|
| 单 PR 合并 | `【待合并】#N · PR 标题`（BLOCKED 时追加 ` · 冲突`） | 60 字，超出截断加 `…` |
| 多 PR 合并 | `【待合并】N 篇待处理`（有冲突时追加 ` · M 篇冲突`） | 60 字 |
| CMO 日报 | `【CMO 日报】MM-DD · 今日任务` | 60 字 |

> `【类型】` 前缀是卡类型标记，群聊里一眼可辨；摘要部分是"主体"（单 PR 用 PR 标题，多篇用计数，日报用日期）。多篇卡的计数会随合并推进而变（3 篇 → 2 篇），读者扫一眼就知道这次和上次有什么不同——这就是"变化信号"，不靠换颜色实现。

---

## 五、Section 结构

### 5.1 标签词汇表（固定，不造词）

| 标签 | 用在哪 | 后面跟什么 |
|---|---|---|
| `**【一句话】**` | 合并卡每节 | Why 首句（≤60 字）；无 Why 则 `（见 PR 说明）` |
| `**【改动分布】**` | 合并卡每节 | 完整文件路径，top 4 + `+N 文件`；无文件列表则 `（无文件列表）` |
| `**【合并建议】**` | 合并卡每节 | 合并策略 + commit 数 + 理由（≤60 字）：`rebase 合并（N 个原子 commit，保留线性历史）` / `squash 合并（N commit 含待整理提交，压缩成一条）` / `直接合并（单 commit，无需整理）` |
| `**【今日任务】**` | CMO 日报 | 第 N 篇〈篇名〉· 渠道 · 动作（≤60 字） |
| `**【数据】**` | CMO 日报 | 关键指标 vs 基线（≤60 字；无数据则整行省略） |
| `**【改进建议】**` | CMO 日报 | 数据驱动建议（≤60 字） |

### 5.2 节内顺序（P3 固定）

```
（多篇卡）**#N · PR 标题**          ← 标题行：多篇卡才有；单 PR 卡标题在 header，节内不重复
**【一句话】** …                   ← 为什么（第二行）
**【改动分布】** …                 ← 改了什么（第三行）
**【合并建议】** …                 ← 怎么合（第四行）
[打开 PR #N →](url)              ← 链接（最后一行，固定句式，带 PR 号）
```

CMO 日报节：`**【今日任务】**` → `**【数据】**` → `**【改进建议】**` → `[打开公众号后台 →](https://mp.weixin.qq.com)`。

### 5.3 间距（hr）规则

| 位置 | 规则 |
|---|---|
| 多篇卡：篇与篇之间 | 每两节之间一个 hr；最后一篇与 footer 之间共用 footer 前的 hr（不额外加） |
| 正文与 footer 之间 | 恒有一个 hr（单篇卡也如此） |
| 节内（标题/一句话/分布/链接之间） | 无 hr——它们是一体的 |

---

## 六、视觉层级

| 层级 | 元素 | 视觉手段 |
|---|---|---|
| L1 是什么 | header 标题 | 彩色标题条 + 【类型】前缀 |
| L2 为什么 | `**【一句话】**` / `**【今日任务】**` | 加粗标签 + 常规正文，节内第二行 |
| L3 改了什么 | `**【改动分布】**` / `**【改进建议】**` | 加粗标签 + 常规正文，节内第三行 |
| L4 点哪里 | `[打开 …](url)` | 链接样式（蓝色可点），节内最后一行 |
| L5 元信息 | footer note | note 组件（小号灰字），一行 |

> 层级只靠**位置 + 加粗**区分，不引入新颜色/字号（lark_md 也不支持字号）。颜色只属于 header。

---

## 七、可读性规则

| # | 规则 | 上限 |
|---|---|---|
| R1 | header 标题 | ≤60 字（超出 `…`） |
| R2 | 节标题行（多篇） | ≤60 字（超出 `…`） |
| R3 | 一句话 / 今日任务 / 数据 / 建议正文 | ≤60 字（超出 `…`；GitHub 评论保留 120） |
| R4 | 改动分布 | top 4 文件路径 + `+N 文件`；分隔符 ` · `；无文件列表则 `（无文件列表）` |
| R5 | 每节行数 | ≤5 行（多篇）/ ≤4 行（单篇） |
| R6 | 每卡节数 | ≤6 节；超出加一行 `+N 篇` |
| R7 | 零重复 | PR 标题只出现一次（header 或节标题行）；一句话 ≠ 标题复述（`l1Lead` 已守卫） |
| R8 | 禁用 | emoji、表格、mermaid、图片、action 按钮、`---`（lark_md 不支持，用 hr 元素） |

---

## 八、两类卡片映射

### 8.1 PR 合并卡（`buildMergeCard`）

| 字段 | 来源 | 规则 |
|---|---|---|
| header.template | 固定 | `blue`（待合并卡恒蓝） |
| header.title | 篇数/状态 | §4.2 |
| 节标题行 | `pr.title` | 多篇卡才有，≤60 字 |
| 一句话 | `l1Lead`（Why 首句） | ≤60 字；为空则 `（见 PR 说明）` |
| 改动分布 | `files`（排序后） | top 4 文件路径 + `+N 文件`；无文件列表则 `（无文件列表）` |
| 合并建议 | `mergeAdvice(commits)` | 策略 + commit 数 + 理由，≤60 字 |
| 链接 | `pr.url` | `[打开 PR #N →](url)` |
| footer | 固定 | `来源：gh PR 元数据 · 合并后自动销账 · 未合并按退避提醒` |

### 8.2 CMO 日报卡（`cmo-daily.mjs`，待建）

| 字段 | 来源 | 规则 |
|---|---|---|
| header.template | 固定 | `orange`（CMO 日报恒橙） |
| header.title | 日期 | `【CMO 日报】MM-DD · 今日任务` |
| 今日任务 | cmo-program §五 | `第 N 篇〈篇名〉· 公众号 · 写 / 推草稿箱 / 发表`（≤60 字） |
| 数据 | cmo-program §三 | 关键指标 vs 基线（≤60 字；无数据省略） |
| 改进建议 | cmo-program §五 | 数据触发的建议（≤60 字） |
| 链接 | 固定 | `[打开公众号后台 →](https://mp.weixin.qq.com)` |
| footer | 固定 | `来源：cmo-program.md · 每日 9:00-21:00 推送` |

> 两类卡共用：同一 header 模式（【类型】摘要）、同一节结构（加粗标签 + 链接收尾）、同一 footer 形态（note 一行）。差异只在标签词汇与字段来源。

---

## 九、样例 JSON

### 9.1 现状（当前 `buildMergeCard` 输出，2026-12-12 dry-run）

```json
{
  "config": { "wide_screen_mode": true },
  "header": { "template": "blue", "title": { "tag": "plain_text", "content": "【待你合并 · 编队】2 篇待合并" } },
  "elements": [
    { "tag": "div", "text": { "tag": "lark_md", "content": "**#199 · fix: ruff 门禁误报修复**\n**【一句话】** 修掉 ruff 在 CI 里误报的门禁规则，恢复自动合并通道\n**【改动分布】** .github/workflows/ci.yml · scripts/check.mjs\n[打开 PR #199](https://github.com/shuxiaoer/nq.fleet/pull/199)" } },
    { "tag": "div", "text": { "tag": "lark_md", "content": "**#192 · fix: 多终端并行提交**\n**【一句话】** 跨终端文件归属按提交批次切分，避免脏文件混入\n**【改动分布】** fleet/agents.js · tools/nq.fleetcli/merge_watch.py · fleet/report.js · scripts/check.mjs · +1 文件\n[打开 PR #192](https://github.com/shuxiaoer/nq.fleet/pull/192)" } },
    { "tag": "hr" },
    { "tag": "div", "text": { "tag": "lark_md", "content": "合并后自动销账；未合并按退避提醒。每篇用 ste100（一句话）+ 改动分布讲清 PR 核心；完整图表见 GitHub 评论与 HTML。" } }
  ]
}
```

### 9.2 规范样例 A：多篇合并卡（3 篇，1 篇冲突 → blue，冲突进标题）

```json
{
  "config": { "update_multi": false, "wide_screen_mode": true },
  "header": {
    "template": "blue",
    "title": { "tag": "plain_text", "content": "【待合并】3 篇待处理 · 1 篇冲突" }
  },
  "elements": [
    {
      "tag": "div",
      "text": {
        "tag": "lark_md",
        "content": "**#199 · fix: ruff 门禁误报**\n**【一句话】** 修掉 ruff 在 CI 里误报的门禁规则，恢复自动合并通道\n**【改动分布】** .github/workflows/ci.yml · scripts/check.mjs\n[打开 PR #199 →](https://github.com/shuxiaoer/nq.fleet/pull/199)"
      }
    },
    { "tag": "hr" },
    {
      "tag": "div",
      "text": {
        "tag": "lark_md",
        "content": "**#195 · feat: 台账写失败不致命**\n**【一句话】** 台账写失败时保守不丢提醒，下一轮重推\n**【改动分布】** fleet/ledger.js\n[打开 PR #195 →](https://github.com/shuxiaoer/nq.fleet/pull/195)"
      }
    },
    { "tag": "hr" },
    {
      "tag": "div",
      "text": {
        "tag": "lark_md",
        "content": "**#192 · fix: 多终端并行提交**\n**【一句话】** 跨终端文件归属按提交批次切分，避免脏文件混入\n**【改动分布】** fleet/agents.js · tools/nq.fleetcli/merge_watch.py · fleet/report.js · scripts/check.mjs · +1 文件\n[打开 PR #192 →](https://github.com/shuxiaoer/nq.fleet/pull/192)"
      }
    },
    { "tag": "hr" },
    {
      "tag": "note",
      "elements": [{ "tag": "plain_text", "content": "来源：gh PR 元数据 · 合并后自动销账 · 未合并按退避提醒" }]
    }
  ]
}
```

### 9.3 规范样例 B：单篇合并卡（1 篇可合并 → blue）

```json
{
  "config": { "update_multi": false, "wide_screen_mode": true },
  "header": {
    "template": "blue",
    "title": { "tag": "plain_text", "content": "【待合并】#192 · fix: 多终端并行提交" }
  },
  "elements": [
    {
      "tag": "div",
      "text": {
        "tag": "lark_md",
        "content": "**【一句话】** 跨终端文件归属按提交批次切分，避免脏文件混入\n**【改动分布】** fleet/agents.js · tools/nq.fleetcli/merge_watch.py · fleet/report.js · scripts/check.mjs · +1 文件\n**【合并建议】** rebase 合并（3 个原子 commit，保留线性历史）\n[打开 PR #192 →](https://github.com/shuxiaoer/nq.fleet/pull/192)"
      }
    },
    { "tag": "hr" },
    {
      "tag": "note",
      "elements": [{ "tag": "plain_text", "content": "来源：gh PR 元数据 · 合并后自动销账 · 未合并按退避提醒" }]
    }
  ]
}
```

### 9.4 规范样例 C：CMO 日报卡（→ orange）

```json
{
  "config": { "update_multi": false, "wide_screen_mode": true },
  "header": {
    "template": "orange",
    "title": { "tag": "plain_text", "content": "【CMO 日报】12-12 · 今日任务" }
  },
  "elements": [
    {
      "tag": "div",
      "text": {
        "tag": "lark_md",
        "content": "**【今日任务】** 第 6 篇〈怎么证明 AI 没骗你〉· 公众号 · 写完推草稿箱\n**【数据】** 第 5 篇读完率 32%（基线 40%）\n**【改进建议】** 下一篇开头 100 字内给痛点+结论\n[打开公众号后台 →](https://mp.weixin.qq.com)"
      }
    },
    { "tag": "hr" },
    {
      "tag": "note",
      "elements": [{ "tag": "plain_text", "content": "来源：cmo-program.md · 每日 9:00-21:00 推送" }]
    }
  ]
}
```

---

## 十、Schema 白名单（自定义机器人卡片）

**允许**（飞书卡片 JSON 1.0，自定义机器人实测可用）：

| 组件/字段 | 用法 |
|---|---|
| `config.update_multi` / `config.wide_screen_mode` | `false` / `true` |
| `header.template` | `blue` \| `orange`（本规范两色，按类型固定；schema 另含 wathet/turquoise/green/yellow/red/carmine/violet/purple/indigo/grey/default，**不用**） |
| `header.title` | `plain_text` 内容 |
| `div` + `text.lark_md` | 节正文：`**加粗**`、`[文字](url)`（http/https）、`\n` 换行 |
| `hr` | 分割线元素 |
| `note` + `plain_text` | footer（小号灰字） |

**禁止**（自定义机器人不支持或本规范禁用）：

| 禁止项 | 原因 |
|---|---|
| `img` / 图片 | 自定义机器人无 app token，传不了 img_key |
| 表格 / mermaid | lark_md 不支持；结构图放 GitHub 评论与 HTML |
| action 按钮（回调型） | 自定义机器人只支持跳转，不支持回调；本规范统一用文字链接 |
| `---`（lark_md 内） | 不支持；分割线用 `hr` 元素 |
| emoji / text_tag / 彩色文字 | 本规范禁用（P6：层级靠加粗，颜色只属 header） |

> 可选增强（不改结构）：卡片内 `@` 提及走 `lark_md` 语法 `<at id="ou_xxx"></at>`（自定义机器人仅支持 open_id/user_id）。当前推送未 @；如需 @ 董事长，加在节首行，不新增元素。

---

## 十一、落地清单（follow-up 代码改动，本次不实施）

| # | 改动点 | 内容 |
|---|---|---|
| 1 | `tools/nq.fleetcli/pr_explain.py` `build_merge_card` | header 颜色按 §4.1；标题按 §4.2；节间 hr；改动分布 top 4 文件路径 + `+N 文件`；节数上限 6 + `+N 篇` 溢出行；footer 改 note；`l1Lead` 卡片用上限 60（GitHub 评论保留 120） |
| 2 | `scripts/cmo-daily.mjs`（待建） | 直接套 §8.2 模板 |
| 3 | `test/` 新增卡片形状测试 | 断言：header 颜色语义、标题前缀、标签词汇、链接末行、footer note、hr 位置、节数上限 |
| 4 | `announce.mjs` | 不动（范围外，一次性海报卡） |

**验收检查单**（改完后逐项过）：

- [ ] header.template：待合并卡恒 `blue`，CMO 日报恒 `orange`
- [ ] header.title 以【待合并】/【CMO 日报】开头，≤60 字；冲突以 ` · 冲突` / ` · M 篇冲突` 文字表达
- [ ] 标签只用 §5.1 词汇表
- [ ] 链接恒为每节最后一行，句式 `[打开 PR #N →](url)`（带 PR 号）
- [ ] footer 是 note 元素、一行、≤40 字符、以 `来源：` 开头
- [ ] 多篇卡节间有 hr；正文与 footer 间有 hr；节内无 hr
- [ ] 无 emoji / 表格 / mermaid / 图片 / 按钮
- [ ] 单 PR 卡标题不重复出现（header 一次，节内无标题行）
- [ ] 一句话 ≤60 字（无 Why 则 `（见 PR 说明）`）；改动分布 top 4 文件路径 + `+N 文件`（无文件列表则 `（无文件列表）`）；每卡 ≤6 节

---

## 十二、整合记录（2026-12-12）

同目录 `feishu-notification-format.md`（寕缺定稿）与本文件目标相同、规则有冲突。两卡并存 = 样式继续漂移，故整合为**本文件唯一真源**：

| 决策点 | 采纳（来自 feishu-notification-format.md） | 保留本文件（任务要求/现状兼容） |
|---|---|---|
| 颜色 | 按类型固定：蓝 = 待合并（需动作），橙 = CMO 日报（例行）；冲突以文字进 header，不用第三色 | — |
| 上限 | 一句话 ≤60；改动 top 4 + `+N`；块数 ≤6；footer ≤40 | header ≤30（更紧）；节标题 ≤60 |
| footer | `来源：… · 合并后自动销账 · 未合并按退避提醒`（note 一行） | — |
| 链接 | `[打开 … →](url)` 箭头句式 | — |
| CMO 节 | 今日任务 / 数据 / 改进建议 三行 | — |
| header 标题 | — | 单 PR = PR 标题、多篇 = 计数（任务要求；对方"状态进 header"方案弃用） |
| 标签 | — | `【一句话】`/`【改动分布】` 带【】（与现网一致；对方无括号短标签弃用） |
| 样例/白名单 | — | 本文件独有（对方无样例 JSON） |

> `feishu-notification-format.md` 已标注"并入本文件、保留为决策记录"，不再单独生效。

---

## 十三、变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1 | 2026-12-12 | 定稿：统一模板、颜色语义、固定标签、上限规则、两类卡映射、样例 JSON |
| v1.1 | 2026-12-12 | 整合 feishu-notification-format.md：颜色按类型固定（蓝=待合并、橙=CMO）、一句话≤60、改动 top4、块数≤6、footer 来源格式、链接箭头、CMO 数据行；本文件成为唯一真源 |
| v1.2 | 2026-12-12 | 合并卡每节加 `**【合并建议】**`（rebase/squash/直接合并 + commit 数 + 理由）；R5 行数上限 4→5（多篇）/ 3→4（单篇）；来源 `mergeAdvice(commits)` |
| v1.3 | 2026-12-12 | 改动分布从「模块 文件数」改为「完整文件路径」（top 4 + `+N 文件`）；来源 `files`（排序后），废除 `moduleGroups` 在卡片文本中的使用 |

> 规则：任何卡片样式改动必须先更新本文件、升版本号，再改代码。样式漂移 = 规范失守。
