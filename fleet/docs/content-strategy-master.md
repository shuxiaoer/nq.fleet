# nq.fleet 深度分析与同源内容规划

> 目标：判断 nq.fleet 是否达到「有价值的实现深度」的 vibe coding 意图理解；定位价值点；规划 wiki/公众号/知乎 同源推广体系。
> 方法：Altitude（目标之上的目标=让 nq.fleet 的价值可被开发者理解并采用）→ Depth（专家式证据分析）→ Range（编队/内容/推广多域）。
> 诚实基线：所有判断基于已读源码/README/architecture.md，不吹嘘。

---

## 一、价值深度分析（CTO 视角）

### 1.1 「vibe coding 意图理解」——真的做到了吗？

**结论：做到了。意图路由由编排器层（Sisyphus）实现，是 LLM 语义级的，是 nq.fleet 的核心价值之一。需要和「判官引擎」分开讲——后者才是关键词级。**

证据（源码核实）：
- `fleet/metadata.js` 用自然语言写每个角色的 `triggers / useWhen / avoidWhen`（例如 fleet-ningque 的 domain 是「技术架构/技术选型/编队意图」）。
- `src/index.js:168` 的 `experimental.chat.system.transform` 钩子**每轮**把 `<fleet-delegation-table>` 注入系统提示——意图描述确实到达了模型。
- **真正做路由的是 Sisyphus（oh-my-openagent 的编排器，一个 LLM）**：它读 delegation table，按语义把请求的每一部分匹配到对应角色的 domain，再 `task(subagent_type="fleet-<roleId>")` 派发。architecture.md 第 14-18 行明确：Sisyphus 是 framework 层、负责路由；Fleet 是 governance 层、负责治理；pstack 是 capability 层。三层各司其职，意图理解在编排器层成立。

所以「Sisyphus 理解长任务、派发合适的编队」**就是意图理解，这是 nq.fleet 的真价值，不是弱项。** 一个模糊的长任务描述，编排器拆成 spec→moke、架构→ningque、实现→luban——按 domain 语义匹配。这正是「vibe coding 意图理解」的实现。

唯一的诚实保留（是依赖，不是缺陷）：意图路由依赖 oh-my-openagent 的 Sisyphus（nq.fleet 不打包它，README 第 59 行）。准确说法是「意图理解由编排器层提供，需搭配 oh-my-openagent」——而不是「意图理解弱」。装上 oh-my-openagent，意图路由就是 LLM 语义级的、有效的。

### 1.2 实现深度：真融合还是松散拼装？

| 层 | 真实深度 | 证据 |
|---|---|---|
| **意图路由（Sisyphus 编排器）** | **真价值，LLM 语义级** | delegation table 每轮注入（`src/index.js`）；Sisyphus 读自然语言 domain/trigger 做语义匹配派发。这是 nq.fleet 的核心卖点，成立 |
| pstack（能力） | **真** | 60 skills / 22 playbooks，vendor/pstack 是 Lauren Tan 上游快照，build 确定性重建，check 校验零 cursor 残留 |
| Fleet 治理（权限/预算/判官） | **真引擎，非 prompt 装饰** | `fleet/registry.js` 权限检查、`budget.js` preflight、`judge.js` 三道闸 + SHA 绑定回执，全部有测试（118 pass） |
| 判官引擎（验证代码） | **关键词级（唯一真弱项）** | `engine.js` 是关键词匹配（STOPWORDS+tokens），LLMEngine 是 fail-closed 桩，真实 LLM 判官明确「out of scope」，委托给 plugin 层。**注意：这是判官的边界，不是意图路由的** |
| 三层融合 | **接口清晰，Sisyphus 在 framework 层** | delegation table 注入是真的，消费它的编排器是 oh-my-openagent（需单独安装），三层各司其职 |

**判断（修正后）**：意图路由（Sisyphus）+ 治理引擎（权限/预算/判官/ledger）都是有真深度的实现——它们是函数+测试+LLM 语义路由，不是 prompt 里的空话。**唯一的真弱项是判官引擎的关键词匹配**（不是意图理解）。推广时：意图路由是卖点，判官要诚实讲边界。两者不能混为一谈。

### 1.3 价值点（对开发者真正有用的，每个带「没有它会怎样」）

1. **意图路由（Sisyphus 按语义派发编队）**——没有它：你得自己判断「这个任务该找哪个 AI」，长任务要手动拆。nq.fleet 让编排器读 delegation table，把模糊请求按 domain 语义拆派给对应角色。**这是「vibe coding 意图理解」的核心实现，搭配 oh-my-openagent 生效。**

2. **角色化治理边界（权限/自治/预算）**——没有它：一个 AI agent 可以无限烧钱、merge 到 main、写生产数据。nq.fleet 把「谁能做什么」变成可注册的规则（L0-L3，9 类 human-only 动作）。**这是最硬的价值，竞品（AutoGen/CrewAI）没有的内建治理。**

3. **独立判官 + SHA 回执（作者≠判官）**——没有它：AI 自己写代码自己验，「我测过了」不可信。nq.fleet 的判官三道闸（JUDGE_IS_AUTHOR / EVIDENCE_EMPTY / fail-closed）+ 回执绑定 commit SHA，PASS 在旧 commit 上会读成 stale。**这是「验证不可伪造」的真机制（判官是关键词级，语义判官委托 plugin 层）。**

4. **工程严谨栈（pstack 60 skills + 24 principle 技能）**——没有它：AI 写代码靠临时发挥。`/principle-prove-it-works`、`/principle-fix-root-causes` 等方法论可中途点名。**这是 Lauren Tan 工程哲学的资产化。**

5. **10 个中文拟人角色 IP**——没有它：冷冰冰的 agent 列表。鲁班/墨客/画师/判官/猫头鹰… 每个有 persona、人设、autonomy、预算。**这是传播价值（差异化、易记、易讲故事），不是技术价值。**

6. **预算 preflight + 日账本**——没有它：AI 烧钱无底洞。`BUDGET_EXCEEDED` 在调用 provider 前返回，verification 花销单独追踪（20% 下限）。**这是「AI 编队可运营」的基础。**

### 1.4 离「非常有价值的实现深度」还差什么（诚实局限）

1. **判官引擎是关键词匹配，可被措辞绕过**——真实语义判官需要接 plugin 层 LLM，nq.fleet 故意不做（保持确定性）。推广时若说「智能判官」会被打假。**这是判官的局限，不是意图路由的。**
2. **意图路由依赖外部编排器**——不装 oh-my-openagent 就没有自动派发（这是依赖不是缺陷，但要在推广里讲清）。README 徽章 CI=pending、npm pending_publish，项目未正式发布。
3. **「三系统融合」中 Sisyphus 不在包内**——融合是接口层面的，不是开箱即用的完整体。
4. **野心框架是 prompt 注入，非行为强制**——框架到达角色 prompt（CI 锁定），但角色是否真按野心工作取决于模型，不是硬保证。

---

## 二、批判性诚实审计（防止推广翻车）

### 2.1 「不能这么写」清单（会被懂行开发者一眼看穿）

| ❌ 不能写 | ✅ 真实情况 |
|---|---|
| 「AI 自动按意图派发角色」 | 意图描述注入是真的，但自动路由要装 oh-my-openagent 的 Sisyphus |
| 「智能判官验证代码」 | 判官是关键词匹配 + SHA 回执，不是 LLM 语义判断 |
| 「开箱即用的多智能体编队」 | 需单独安装 oh-my-openagent 才有编排；npm 已发布（v0.2.0） |
| 「10 个 AI 角色协同工作」 | 角色可点名 spawn，但「协同/组队」由编排器或用户手动做 |
| 「治理 AI 烧钱」 | 预算引擎是真的，但前提是用户配置 pstack-models.json |

### 2.2 隐藏弱点（推广时迟早被问）

1. **npm 已发布（v0.2.0）**——可写「一键安装」（`opencode plugin nq.fleet`），也可从 git 安装。
2. **判官关键词匹配**——被问「判官能理解语义吗」→ 诚实答：「确定性关键词引擎 + SHA 回执，语义判官委托 plugin 层 LLM，这是有意的边界（保持 Fleet 零网络可运行）」。
3. **Cursor 移植痕迹**——check 校验「zero cursor-isms」，但 origin 是 Cursor 的 pstack。被问「和 Cursor 什么关系」→ 诚实答：「pstack 是 Lauren Tan 的 Cursor 插件快照，我们做了 opencode 适配 + Fleet 治理层，MIT，非官方」。

### 2.3 竞品真实差异（AutoGen/CrewAI/LangGraph）

| 维度 | AutoGen/CrewAI | nq.fleet 真差异 |
|---|---|---|
| 治理 | 无内建权限/预算 | **真有**（L0-L3 + human-only + 预算 preflight）——这是唯一硬差异 |
| 判官 | 无独立验证 | **有**（但关键词级，非语义） |
| 技能库 | 需自建 | **pstack 60 skills 现成**（但绑定 opencode） |
| 意图路由 | 编程式编排 | **依赖 LLM 编排器**（不是优势，是依赖） |
| 成熟度 | 高 | **早期**（npm 已发 v0.2.0，CI 半建：发布流水线已加，测试 CI 待建） |

**结论**：nq.fleet 真正的、经得起推敲的价值有**两个**：① 意图路由（Sisyphus 按语义派发编队，LLM 语义级，是核心卖点）② 治理引擎（权限/预算/判官，内建且竞品没有）。两者都是真价值。推广时意图路由可以正面讲（但要说清依赖 oh-my-openagent），治理引擎是最硬的信任锚点。判官引擎的关键词边界要诚实讲，但不能因此否定意图路由。

### 2.4 信任红线（绝对不能出现的夸大）

- ❌「智能 AI 编队自动理解你的意图」→ 会被问「没有 oh-my-openagent 呢」
- ❌「AI 自我验证保证代码质量」→ 判官是关键词，不是质量判断
- ❌「成熟稳定开源项目」→ npm 已发布、CI 半建（发布流水线已加，测试 CI 待建）
- ❌「颠覆 Cursor/Claude Code」→ 是 opencode 插件 + pstack 移植，不是颠覆

---

## 三、wiki 信息架构重规划（从试水到体系）

### 3.1 现状审计（现有 10 页）

| 现页面 | 状态 | 问题 |
|---|---|---|
| Home | 可用 | 导航零散，无读者旅程 |
| Ambition-Framework | 好（本轮已完善） | 孤页，未接入体系 |
| Fleet-Persona-Dispatch | 好 | 与 AI编队Dispatch错误案例 部分重叠 |
| AI编队Dispatch错误案例 | 好 | 定位不清（教程还是案例？） |
| Architecture | 好 | 太技术，无导览 |
| Community-Strategy | 通用模板 | 未扎根技术价值，要重写 |
| Configuration-Principles | 零散 | 缺体系 |
| Governance-Hardening | 零散 | 缺体系 |
| Luban / Luban-PR-Principle | 角色页 | 缺 10 角色统一模板 |

**诊断**：10 页是「点」，不是「面」。没有分层、没有读者旅程、没有同源结构。

### 3.2 目标 IA（读者旅程分层，≥8 目标页）

| 层 | 目标页 | 回答的读者问题 |
|---|---|---|
| **L0 认知** | `What-Is-NQFleet` | 这项目是什么？和普通 AI 编程差在哪？ |
| | `Why-Governance` | 为什么 AI 编队需要权限/预算/判官？ |
| **L1 理解** | `Three-System-Architecture` | pstack + Fleet + Sisyphus 怎么融合的？ |
| | `The-10-Roles` | 10 个角色分别是谁、干什么、怎么选？ |
| **L2 上手** | `Install-and-First-Dispatch` | 怎么装、怎么第一次派发角色？ |
| | `Delegation-and-Intent` | 意图路由怎么工作？为什么需要编排器？ |
| **L3 深潜** | `Governance-Engine`（权限/预算/判官） | 治理引擎真实实现到什么程度？ |
| | `Judge-And-Receipts` | 判官怎么工作？SHA 回执是什么？ |
| | `Ambition-Framework`（保留） | 野心框架怎么注入角色？ |
| **L4 传播** | `Community-Strategy`（重写） | 如何参与/推广？ |
| | `Case-Study` | 真实使用案例（待补） |

### 3.3 同源映射（wiki 母体 → 公众号 → 知乎）

| wiki 母体 | 公众号角度（故事化） | 知乎角度（理性深度） |
|---|---|---|
| What-Is-NQFleet | 「我给 AI 配了 10 个同事，每个有编制」 | 「AI 编队为什么需要治理层？」 |
| Why-Governance | 「一个 AI 烧光我预算的那晚」 | 「多智能体系统的权限与预算设计」 |
| The-10-Roles | 角色 IP 系列：10 篇逐个亮相 | 「角色化 agent 设计的边界」 |
| Governance-Engine | 「我怎么让 AI 不能乱 merge」 | 「AI 编队治理引擎的实现剖析」 |
| Judge-And-Receipts | 「怎么证明 AI 没骗我」 | 「独立判官与 SHA 回执机制」 |

### 3.4 前 5 篇起步 wiki 母体（每篇 H2 大纲）

1. **What-Is-NQFleet**：一句话定位 → 和普通 AI 编程的三差异 → 三层架构图 → 10 角色速览 → 安装（git 路径）→ 第一次点名派发
2. **Why-Governance**：无治理的三个故事（烧钱/乱 merge/自评不可信）→ L0-L3 自治 → human-only 九动作 → 预算 preflight → 判官三道闸
3. **The-10-Roles**：角色设计哲学 → 10 角色表（persona/触发/自治/预算）→ 三个选型示例 → 组队模式（编排器）
4. **Governance-Engine**：registry 权限检查 → budget 账本 → judge 闸序列 → receipt SHA 链 → 确定性边界（诚实：判官是关键词）
5. **Delegation-and-Intent**：意图描述注入机制 → Sisyphus 路由（需 oh-my-openagent）→ 手动点名 → 诚实：意图理解在编排器层

---

## 四、公众号 + 知乎推广矩阵

### 4.1 公众号（tingtingyuli2822）8 篇起步

| # | 标题（故事化，不标题党） | 角度 | wiki 母体 |
|---|---|---|---|
| 1 | 我给 AI 编程团队配了 10 个「同事」，每个都有自己的编制 | 角色 IP 引入 | What-Is |
| 2 | 一个 AI agent 一夜烧光我的预算之后，我决定给它上规矩 | 治理动机故事 | Why-Governance |
| 3 | 鲁班、墨客、画师：我把 AI 编成了有角色的团队 | 角色 IP 系列开篇 | The-10-Roles |
| 4 | 怎么让 AI「自己写代码自己验」却骗不了我 | 判官故事 | Judge |
| 5 | 判官、猫头鹰、算盘：三个「找茬」的 AI 角色 | 角色 IP 系列 | The-10-Roles |
| 6 | 我用 AI 编队跑了一个通宵，早上看到了什么 | 隔夜 run 案例 | Case-Study |
| 7 | 为什么我不敢让 AI 随便 merge 到 main | 权限边界故事 | Governance |
| 8 | 亭亭玉立：一个只做 UI 的 AI 角色是怎么工作的 | 角色 IP 系列 | The-10-Roles |

### 4.2 知乎专栏 8 篇起步（理性深度，角度不同于公众号）

| # | 标题 | 角度 | wiki 母体 |
|---|---|---|---|
| 1 | AI 编队为什么需要治理层？从权限、预算、判官三个维度看 | 架构分析 | Why-Governance |
| 2 | nq.fleet 的实现剖析：pstack + Fleet + Sisyphus 三层融合 | 技术深潜 | Architecture |
| 3 | 多智能体系统的意图路由：为什么我把「理解」交给编排器 | 机制分析 | Delegation |
| 4 | 独立判官与 SHA 回执：如何让 AI 的「我测过了」变得可信 | 机制深潜 | Judge |
| 5 | 10 个角色、4 级自治、9 个人类专属动作：nq.fleet 的权限设计 | 设计解析 | Governance |
| 6 | 为什么我的判官是关键词匹配而不是 LLM（一个有意的边界） | 诚实设计 | Judge |
| 7 | AutoGen、CrewAI 与 nq.fleet：多智能体治理的真实差异 | 竞品对比 | Why-Governance |
| 8 | 给 AI 编队上预算账本：preflight、日账本、验证份额 | 工程实现 | Governance |

### 4.3 发布节奏（前 3 个月，公众号/知乎错位呼应）

| 周 | 公众号 | 知乎 | 呼应 |
|---|---|---|---|
| W1 | 篇1（角色引入） | 篇1（治理总纲） | 同一主题，双角度 |
| W2 | 篇2（治理故事） | 篇2（三层架构） | — |
| W3 | 篇3（鲁班墨客画师） | 篇3（意图路由） | — |
| W4 | 篇4（判官故事） | 篇4（判官机制） | 判官双视角 |
| W5 | 篇5（三个找茬角色） | 篇5（权限设计） | — |
| W6 | 篇6（通宵案例） | 篇6（判官边界·诚实） | 诚实叙事 |
| W7 | 篇7（权限故事） | 篇7（竞品对比） | — |
| W8 | 篇8（亭亭玉立） | 篇8（预算账本） | — |
| W9-W12 | 角色系列续更 + 用户案例 | 深度续更 + 社区问答 | 观察数据调整 |

### 4.4 同源生产 SOP

1. **先写 wiki 母体**（技术事实基线，所有数字/机制以源码为准）
2. **公众号裁剪**：从母体抽 1 个故事线 → 第一人称叙事 → 情绪钩子开头 → 结尾留互动
3. **知乎裁剪**：从母体抽 1 个机制 → 理性分析 → 讲清原理 + 诚实局限 → 结尾给可验证结论
4. **三端发布**：wiki 定源 → 公众号/知乎 各自裁剪 → 回填链接（知乎引用 wiki，公众号引导知乎）
5. **一致性校验**：三端的数字/机制描述必须一致（以 wiki 母体为真源）

---

## 五、需求准入 + 优先级（算盘视角）

### 5.1 需求准入分类

| 现在做 | 暂缓 | 不做 |
|---|---|---|
| 角色 IP 系列 | 「一键安装」教程（npm 已发 v0.2.0） | 「智能 AI 意图理解」神话 |
| 治理机制科普 | 视频 demo（先验证文字内容） | 「颠覆 Cursor」叙事 |
| 判官/权限诚实解析 | 付费课程/训练营 | 夸大成熟度 |
| 通宵 run 案例（先做一个真的） | — | — |

### 5.2 前 5 篇优先级（带理由）

1. **Why-Governance（治理动机）**——理由：这是经得起推敲的硬价值，建立信任的锚点，且项目现状能支撑（引擎已实现+测试）
2. **The-10-Roles（角色 IP）**——理由：差异化最强、最易传播、公众号吸粉，角色是现成资产
3. **What-Is-NQFleet（定位）**——理由：所有内容的入口，必须先有清晰的一句话
4. **Judge-And-Receipts（判官）**——理由：最独特的机制（竞品无），但要诚实讲关键词边界
5. **Delegation-and-Intent（意图路由）**——理由：最性感的卖点，但必须诚实讲「依赖编排器」，放第 5 避免过度承诺在前

### 5.3 推广前必修清单（否则翻车）

1. **npm 真发布**（或明确「从 git 安装」路径）——否则安装教程翻车
2. **README 徽章转绿**（CI pending → passing）——否则「成熟项目」站不住
3. **至少 1 个真实可复现的 case study**——否则「通宵 run」案例是编的
4. **一个 30 秒的 demo（GIF/视频）**——否则公众号纯文字转化低
5. **知乎账号 + 公众号建立 + 专栏命名统一**——否则同源无载体

### 5.4 止损线

- 某类内容连续 3 篇阅读量低于同类中位数 50% → 换角度
- 出现大量「就这？」「和 XX 没区别」评论 → 回查诚实审计，补差异说明
- 判官/意图相关文章被技术大 V 指出夸大 → 立即收紧措辞，回退到诚实基线

---

## 六、结论

- **价值深度**：意图路由（Sisyphus，LLM 语义级）+ 治理引擎（权限/预算/判官）都是有真价值的实现深度；唯一真弱项是判官引擎的关键词匹配（不是意图理解）。推广时意图路由是卖点（说清依赖 oh-my-openagent），治理引擎是硬锚点，判官诚实讲边界。
- **同源体系**：wiki 是母体，公众号讲故事，知乎讲机制，三端同一事实源。
- **下一步**：先补推广前必修清单（npm 发布、徽章、真案例），再按 5 篇优先级写 wiki 母体。
