# Ambition Framework

> 把"有野心地使用 AI"落地到 Fleet 角色：三种野心（Altitude / Depth / Range）的决策框架、Altitude 三级升阶阶梯、注入机制、per-role 指引、内联 Depth 四问、以及判官设计边界。方法来源：Felix Rieseberg（Anthropic 工程主管，Claude Code 桌面版负责人）*"How to be more ambitious: A tutorial for humans with models"*，并对照科普中国中文详述（kepuchina.cn）补全。

## 一句话原理

模型能力在某些方向惊人、在另一些方向不足（Terence Tao 语）。"有野心"不是更努力，而是把任务往上、往深、往宽三个方向推。Fleet 把这三种野心编码进每个角色的 system prompt，让角色默认按野心工作，而不是只完成被要求的任务。

## 四种野心（Speed 略）

| 野心 | 回答的问题 | 触发条件 | 动作 |
|---|---|---|---|
| **Speed** | （同样活干得更快） | 已成熟，略过 | — |
| **Altitude（高度）** | **目标本身对不对？** | 任务是症状（一个 bug、一个一次性请求），照做之后人类还得重复同一类工作 | 找目标之上的目标：让这一类不再发生，或留下 durable workflow 把人类从循环里去掉；走三级升阶阶梯（理解 → 决策 → 重设计） |
| **Depth（深度）** | **方法对不对？** | 正要用默认/朴素工具执行（猜、printf、markdown 表格、给自己打分） | 换专家工具；设不合理但可解的目标；对抗性挑战假设；产出新知识；交外部判官 |
| **Range（广度）** | **组队对不对？** | 任务需要你不拥有的领域，或验证会变成自评 | 名词换动词；**在输出里请求组队**（列需要的 fleet 角色），由**编排器**用 `task(subagent_type="fleet-<roleId>")` 派发；不角色扮演 |

**决策顺序：Altitude → Depth → Range。** 目标错了，方法和组队都无意义。每种野心给一个二元触发测试，角色无需重新推导即可判断何时用哪一种。

## Altitude 三级升阶阶梯

Felix 原文用 Acme 季度复盘（QBR）举例，nq.fleet 把它抽象成通用模式（去掉 PPT  specifics），注入每个角色的 Altitude 段——**理解 → 决策 → 重设计**，按需往上走，不必每次走满三级：

| 级 | 动作 | 通用化后的问法 |
|---|---|---|
| **第 1 级 理解** | 把手上能拿到的全部原始数据交给模型，让它真正理解发生了什么，而不是只更新被要求的那个数字/那一行 | "告诉我发生了什么、为什么、我们该怎么做" |
| **第 2 级 决策** | 让它基于理解指出当下最关键的几个决策，每个方向列出支持与反对的理由（不是"做完任务"，是"产出决策"） | "判断最迫切的决策，给出 for/against" |
| **第 3 级 重设计** | 让它设计一个比现有做法更好的机制，用我们自己的历史数据证明它本可以更早发现问题，并与现有做法并行验证（把做这件事本身变得不再必要） | "设计比现在更好的机制，用历史证明，并行验证" |

> 为什么需要它：原来的 Altitude 只有原则（"往上升一层"）和终点（"让这一类不再发生"），缺中间的**分级路径**——角色不知道推多远、按什么顺序。阶梯补上了这个操作层。
>
> 来源：科普中国对 Felix 原文的中文详述（kepuchina.cn，2026-10-19），比英文原文多了这个分步示例。

## 注入机制（技术细节）

野心内容通过三个位置进入角色 prompt，全部在 `fleet/agents.js` 运行时构建（fleet/ 不在 build 的生成集内，改它不影响确定性门禁）：

| 位置 | 内容 | 渲染函数 |
|---|---|---|
| `AMBITION_FRAMEWORK` const | 共享框架：前置条件 + 三种野心的定义 + 决策测试 + 内联四问 + 判官/派发接线 | `buildFleetRolePrompt` 注入到每个角色 prompt |
| `ROLE_SKILLS[roleId].ambition` | per-role 一条 Altitude + 一条 Depth（按职能定制） | `buildRoleSkillSection` 渲染为 `### 本角色野心指引` |
| `PSTACK_AMBITION_BLOCK` const | pstack 委托（poteto-agent / pstack-*）用的简版：前置条件 + 三型 + 内联四问 | `tool.execute.before` 追加到非 fleet 派发 prompt |

注入顺序（`buildFleetRolePrompt`）：身份 → 人设 → 决策权 → worker 规则 → pstack 能力指引（含 `AMBITION_FRAMEWORK`）→ 角色 skill + 野心指引 → 其他 skill → 协作指南 → 约束。

> **历史**：早期版本把 Depth 四问做成独立 playbook `fleet/playbooks/depth.md`，按需 `Read`。审计发现它是**孤儿文件**——skill 工具只加载 `skills-auto`（pstack 构建镜像），`fleet/playbooks` 未注册，`skill(name="depth")` 用不了，角色只能靠相对路径碰运气 Read。已改为**四问直接内联进 Depth 段**（每次派发都可靠拿到），`depth.md` 删除，避免两份真源。

### 判官与派发接线

- **外部判官**：Depth 的"用外部判官"接 `fleet-panguan`（判官，L0 read-only，作者≠判官，SHA 绑定，回执验证）—— Fleet 已有的独立裁决角色，正好是"永远不要让模型给自己打分"的落地。
- **组队**：Range 的"assemble the crew"接 Fleet 派发机制。**注意**：Fleet 角色 agent 定义里没有 `tools.task`（只有 poteto/pstack 且 `nestedTasks` 开启时才有），所以**角色自己不能 spawn 子 agent**——角色在输出里**请求组队**（列出需要的 fleet 角色与理由），由**编排器（父会话 / Sisyphus）**用 `task(subagent_type="fleet-<roleId>", ...)` 派发。用 `category=` 会落到 Sisyphus-Junior（见 [AI编队Dispatch错误案例](./AI编队Dispatch错误案例)）。

## Per-role 野心指引（全部 10 个角色）

| 角色 | Altitude（目标之上的目标） | Depth（领域专家的硬工具） |
|---|---|---|
| `fleet-xiaomantou` 小馒头 | 不只交付功能——端到端闭环（从需求到合并后送达）；不只做完——留下可复用的路径 | 用全栈硬工具（前后端契约、测试、部署检查），不是拼凑 |
| `fleet-ningque` 寕缺 | 不只选技术——做让未来变更变便宜的解耦决策；不只画边界——设计能自验证的架构 | 用架构硬工具（blast-radius、依赖图、迁移成本模型），不是感觉 |
| `fleet-tingtingyuli` 亭亭玉立 | 不只样式——设计交互模型；不只好看——设计可访问性和信息层级 | 用设计硬方法（HIG、token 系统、可用性检查），不是感觉 |
| `fleet-zhuomuniao` 啄木鸟 | 不只清理——防复发；不只治理——让仓库自维持 | 用治理硬工具（历史搜索、漂移检测、声明式 lint），不是手工 |
| `fleet-luban` 鲁班 | 不只修这个 bug——让这一类 bug 不可能再发生（加测试、加 lint 规则、加类型）；不只交付功能——留下 durable workflow | 用真正的工具（调试器、profiler、类型系统、property test），不是 printf 调试；选不合理目标并坚持可解 |
| `fleet-moke` 墨客 | 不只写 spec——设计能自验证的变更（每个 requirement 有可执行 scenario） | 用规格驱动硬方法（delta spec、可执行 scenario），不是散文 |
| `fleet-huashi` 画师 | 不只建页面——设计组件系统；不只实现 UI——留下可复用的设计令牌 | 用前端工程硬工具（组件树、状态模型、性能预算），不是堆代码 |
| `fleet-suanpan` 算盘 | 不只查积压——决定什么不该建；不只准入——做需求侧闸门 | 用需求评估硬方法（价值/成本矩阵、背压门），不是拍脑袋 |
| `fleet-maotouying` 猫头鹰 | 不只找这个 bug——找这一类 bug；不只审计——设计防复发的门禁 | 用审查硬工具（blast-radius、vulture、lint 规则），不是读代码 |
| `fleet-panguan` 判官 | 不只验证这个主张——验证产出本身；不只判 PASS——保证证据可复现 | 用判官硬方法（SHA 绑定、回执、输入摘要、作者≠判官），不是自评 |

## Depth 四问（内联在 Depth 段）

用户的"四问改写"提示词**直接内联在 `AMBITION_FRAMEWORK` 的 Depth 段**里（每个角色每次派发都可靠拿到，不依赖外部文件加载）。四问：

1. **What would a top pro do that I'm not asking for?** —— 这个领域的第一名会做什么，是任务描述里没要求的？（Q1 是 persona 里原本缺的一条）
2. **Rawest material.** —— 我拿到的是加工过的材料，还是最原始的？回到原始数据/日志/复现，不从二手摘要推断。
3. **Specific methods + tools.** —— 点名工具（数据库、统计模型、profiler、property test、blast-radius），不是"我会认真做"。
4. **What besides me would prove it right?** —— 外部判官（`fleet-panguan`）、可复现证据、SHA 绑定回执。永远不要让模型给自己打分。

回答完四问，重写交付物：把"我会做 X"改写成"我用工具 T 在原始材料 M 上，产出可复现的证据 E，交外部判官 J 验证"。

> 低价值任务不必走全流程——用 persona 里的 Depth stance 即可；高价值任务才走完整四问。

## Persona vs 任务提示词边界（4-gate 测试）

什么注入 persona（永久），什么留在任务提示词（单次）？内容注入 persona 必须**同时**满足四条：

| Gate | 含义 |
|---|---|
| **Standing** | 对角色的每一次执行都成立，不是只对一个任务 |
| **Role-derived** | 来自角色职能（scorecard_dim / 域），不是来自具体交付物 |
| **Non-redundant** | 不被其他 persona 块已覆盖 |
| **Token-justified** | 每次派发的 token 成本值得这个行为改变（persona 每次派发都注入） |

应用到四问：

| 内容 | Standing | Role-derived | Non-redundant | Token-justified | 结论 |
|---|---|---|---|---|---|
| 三型框架 + 决策测试 | ✓ | ✓ | ✓ | ✓ | **注入**（已在 `AMBITION_FRAMEWORK`） |
| 判官/派发接线 | ✓ | ✓ | ✓ | ✓ | **注入**（已存在） |
| per-role Altitude + Depth | ✓ | ✓ | ✓ | ✓ | **注入**（已存在，10 个角色都点名了硬工具） |
| 四问**程序** | ✓ | ✓ | ✓（重叠部分已重构为自问，Q1 是净新增） | ✓（四问紧凑，~8 行，内联代价小） | **内联 persona**（已从 playbook 改为内联） |
| 四问**实例**（showcase PRD） | **✗**（一次交付、一个域） | **✗**（任务派生） | — | — | **只做任务提示词，永不注入** |

**结论**：注入方法（四问程序内联进 Depth 段），不注入实例（showcase PRD 留在单次任务提示词）。Q1 是 persona 里原本缺的，四问把重叠的动作重构为自问 + 显式改写步骤，紧凑到值得常驻。原先把四问做成独立 playbook 的做法因**加载不到**（skill 目录不含 fleet/playbooks）已废弃。

## 编队调度表接线（`src/index.js`）

`fleetBlock()`（每轮注入的 `<fleet-delegation-table>`）加了一行野心原则，让调度器也按野心路由：

```
野心框架（Felix Rieseberg）：Fleet 角色按 Altitude（目标之上的目标）/ Depth（像领域专家那样用硬工具）/ Range（调多个领域组队）工作，不只完成任务。
```

## 如何使用

野心框架**默认生效**——它已经在每个 Fleet 角色的 system prompt 里，不需要你做任何额外配置。你只要正常派发角色，角色就会按 Altitude → Depth → Range 的顺序自检并应用。要**主动引导**野心方向，有三种用法。

### 1. 自动生效（默认，无需操作）

派发任何 Fleet 角色，框架自动在场：

```
task(subagent_type="fleet-luban", prompt="修这个登录 bug")
```

鲁班收到后会自检：这是症状吗（Altitude）→ 我要用朴素工具吗（Depth，如 printf 调试）→ 需要别的领域吗（Range）。命中触发条件就自动往对应方向推，不命中就正常完成。

### 2. 显式指定野心类型（在任务提示词里点名）

当你确定该用哪种野心，直接在派发提示词里点名，角色会优先按你指定的类型走：

| 想要 | 提示词关键词 | 效果 |
|---|---|---|
| 往上升一层 | "用高度 / altitude"、"目标之上的目标是什么"、"让这一类不再发生" | 角色先重述目标之上的目标，再动手 |
| 往深一层 | "用深度 / depth"、"按四问改写"、"像专家那样" | 角色触发 Depth 流程（见用法 3） |
| 往宽一层 | "用广度 / range"、"组队"、"还需要哪些领域" | 角色识别缺失领域并并行派发其他 Fleet 角色 |

示例（深度）：
```
task(subagent_type="fleet-ningque", prompt="用深度：这个缓存层设计按四问改写——顶尖架构师会额外要求什么、最原始的约束素材是什么、用哪些硬方法、除了你还有什么能证明方案对。然后给出设计。")
```

示例（高度）：
```
task(subagent_type="fleet-suanpan", prompt="用高度：这个'加一个报表需求'——目标之上的目标是什么？能不能让这类报表需求不再需要人工提？先重述再评估。")
```

### 3. 触发 Depth 四问（内联，无需加载）

四问程序**直接内联在 Depth 段**，每个角色每次派发都已在场，不需要 Read 任何文件。两种触发方式：

- **角色自动触发**：当 Depth 触发条件命中（正要用朴素工具 / 任务值得专家级方法），角色直接走内联的四问 + 改写。
- **你显式触发**：提示词里说"按四问改写"或"用深度"，角色即走四问流程。

四问（回答后重写交付物）：

1. **What would a top pro do that I'm not asking for?** —— 第一名会做什么我没要求的？
2. **Rawest material.** —— 最原始的素材是什么，而不是我已加工过的？
3. **Specific methods + tools.** —— 具体方法和工具是什么，不是"认真做"？
4. **What besides me would prove it right?** —— 除了我，还有什么能证明结果对（外部判官 / 可复现证据）？

改写格式：把"我会做 X"改写成"我用工具 T 在原始材料 M 上，产出可复现的证据 E，交外部判官 J 验证"。

> 低价值任务不必走全流程——用 persona 里的 Depth stance 即可；高价值任务才走完整四问。

### 4. 组队（Range / 多角色并行）

Range 的落地是 Fleet 已有的派发机制。需要多领域时，让主角色组队，或你直接并行派发多个 Fleet 角色：

```
task(subagent_type="fleet-maotouying", prompt="审计这个模块的并发风险")   // 洞察
并行 task(subagent_type="fleet-luban",    prompt="按猫头鹰的发现修复")      // 工程
task(subagent_type="fleet-panguan",        prompt="验证修复的回执（SHA 绑定）") // 判官
```

派发 Fleet 角色**必须**用 `subagent_type="fleet-<roleId>"`；用 `category=` 会落到 Sisyphus-Junior 通用执行器（见 [AI编队Dispatch错误案例](./AI编队Dispatch错误案例)）。

### 速查

| 我想要 | 怎么做 |
|---|---|
| 什么都不做也想有野心 | 正常派发即可，框架默认在场 |
| 指定往上升 / 往深 / 往宽 | 提示词点名 `altitude` / `depth` / `range` |
| 跑深度四问 | 说"按四问改写"——四问已内联，无需加载任何文件 |
| 多领域组队 | 角色在输出里请求组队，编排器并行派发多个 `fleet-*` 角色（用 `subagent_type`，不用 `category`） |

## 验证

| 项 | 结果 |
|---|---|
| `npm run check` | 60 skills, 22 playbooks, 2 agents, 11 guide, 97 commands, deterministic rebuild, zero cursor-isms |
| `npm test` | **119 pass / 0 fail**（含 `fleet role prompt carries the ambition framework and per-role ambition` 结构契约、`a dispatched fleet role keeps its ambition framework in the registered agent` 派发不变量） |
| `npm run verify` | check + tests + smoke（source + tarball）全绿 |
| 真机渲染 | fleet-luban / ningque / panguan / huashi 的 prompt 均含 `## 野心框架`、`### 前置条件`、`### Altitude/Depth/Range`、内联四问、`fleet-panguan`、`### 本角色野心指引`；`depth.md` 指针已移除 |
| 结构契约（可失败，非同义反复） | ambition 测试断言：四型按 `Altitude → Depth → Range → 前置条件` **依赖序**出现且各带核心问题；Altitude 阶梯三级 `理解→决策→重设计` **有序**；Depth 四问 `1-4` **编号有序**；前置条件含两条款。**证明可失败**：人为把 Depth 段搬到 Altitude 前 → 测试转红（117 pass / 1 fail），还原后回绿 |
| 行为验证（观测输出，非自报） | 给 fleet-luban 症状级任务"修 parseConfig 第 42 行空指针"，其输出含 Altitude 重构（类=边界信任违规，拒绝症状补丁）、Depth 硬工具（zod / fast-check / jsfuzz / discriminated union）、Range（fleet-panguan 判官 + fleet-ningque 条件）、前置条件检查、T/M/E/J 改写任务 |
| 判官独立裁决 | fleet-panguan（pangu≠glm，作者≠判官）对 G1-G5 实现 **PASS 7/7**，回执 `0e2592c5…` |

**判官设计边界（已写入 `fleet/docs/architecture.md`，commit `015c816`）**：Fleet **永不自己调模型**——`LLMEngine` 是 fail-closed 桩（`LLM_UNAVAILABLE`），不是缺功能。Fleet 的价值主张是确定性、可移植、零网络的运行时（CI 里离线跑、无密钥、无外部依赖），把 LLM 塞进判官引擎会破坏这三点。真实 LLM 判官委托给 plugin 层 `task` 工具派独立判官角色（`fleet-panguan`，作者≠判官、模型族不同）——比进程内引擎 lane 更强的独立性保证。`DeterministicEngine` 是出厂默认，按关键词用 criteria 评估证据，所以回执只跟喂进去的 criteria 一样强（短关键词式 criteria + 对应证据）。**不要"修"那个桩去加模型调用——那是边界不是缺口。**

## 文件

| 文件 | 改动 |
|---|---|
| `fleet/agents.js` | `AMBITION_FRAMEWORK` const（前置条件 + 决策框架 + 内联四问）；`ROLE_SKILLS` 10 个角色的 `ambition` 字段；`PSTACK_AMBITION_BLOCK`（pstack 委托简版，含前置条件 + 内联四问）；`buildRoleSkillSection` 渲染 `### 本角色野心指引`；`buildFleetRolePrompt` 注入框架 |
| ~~`fleet/playbooks/depth.md`~~ | **已删除**——原 Depth 四问 playbook 是孤儿文件（skill 目录不含 fleet/playbooks），四问已内联进 Depth 段 |
| `src/index.js` | `fleetBlock()` 加一行野心原则；`tool.execute.before` 给 pstack 委托追加 `PSTACK_AMBITION_BLOCK` |
| `test/plugin.test.mjs` | ambition 渲染断言 + 派发路径不变量断言（注册的 fleet agent 携带框架） |

## 变更记录（G1-G7 审计闭合 + 中文详述对照 + CTO 决策，2026-12-10）

对照 Felix 原文 + 科普中国中文详述逐条审计后闭合的 7 个缺口（PR #88）：

| # | 缺口 | Felix 原文 | 修复 |
|---|---|---|---|
| G1 | 前置条件缺失 | "a computer with the ability to install software and access to all kinds of relevant data (either using MCP connectors or other means)"（文章强调两次） | 新增 `### 前置条件（Prerequisite）` 段 + PSTACK 简版一行 |
| G2 | depth.md 孤儿（加载不到） | 四问程序 | 四问内联进 Depth 段，删除 `fleet/playbooks/depth.md` |
| G3 | Altitude"喂数据"缺失 | "give the model as much data as you can get your hands on" | 补进 Altitude 动作 |
| G4 | 创意任务边界缺失 | "works less well for creative endeavors" | 补进 Altitude 注意 |
| G5 | Range 组队不可执行 | 角色无 `tools.task`，不能自己 spawn | 改为诚实版：角色请求组队，编排器派发 |
| G6 | Altitude 只有原则无分级路径 | 中文详述的 QBR 三级阶梯（理解→决策→重设计） | 新增 `三级升阶阶梯`（通用化后注入 Altitude 段） |
| G7 | 验证只断言文本在场（子串测试在退化框架上也过） | 行为改变才是野心生效 | 新增**结构契约**测试：四型依赖序 + 阶梯三级有序 + 四问 1-4 有序 + 前置条件两条款；证明可失败（人为破坏顺序 → 转红） |

**CTO 决策（从价值角度，2026-12-10）**：两个剩余项做了取舍——
- **不做** LLM 判官 seam（把模型塞进 `engine.js`）：那是**有意的设计边界**（architecture.md：真实 LLM 判官委托给 plugin 层 `task` 工具派判官角色），硬接会破坏 Fleet 的确定性/可移植/零外部依赖属性，且真实判官路径（`fleet-panguan` 独立裁决）已存在且更强。
- **做** 结构契约（G7）：证据链的真洞是"所有测试断言文本在场，无一断言行为改变"——同 Felix 原文"只换专业词汇、方法没变"的陷阱。把"框架结构完整且有序到达被派发角色"变成 CI 可失败的不变量，是 fleet/ 运行时内能独立做的最高价值项。

**未采纳（诚实记录）**：中文详述结尾的"自我效能感"整段（Locke & Latham 目标设定研究、Dantzig、Bannister、Inner Game of Tennis）——它是对**人**的动机论述，不是角色指令。按本框架的 4-gate 测试，它过不了 `Role-derived`（来自角色职能？否）和 `Token-justified`（每次派发值得？否，是背景语境），故**不注入**角色 prompt。它是给人类读者看的"为什么需要野心"，留在本文档与 Felix 原文里即可。

## 相关

- [Fleet-Persona-Dispatch](./Fleet-Persona-Dispatch) — Fleet 人设设计 + 长任务派发实战
- [AI编队Dispatch错误案例](./AI编队Dispatch错误案例) — category vs subagent_type 派发（Range 组队机制的基础）
- [Governance-Hardening](./Governance-Hardening) — 决策权 / 判官 / 账本等治理加固
- 方法来源：Felix Rieseberg, *"How to be more ambitious: A tutorial for humans with models"*（Anthropic 工程主管）
