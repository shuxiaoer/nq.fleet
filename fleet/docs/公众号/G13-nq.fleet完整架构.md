# nq.fleet 完整架构：四层楼和一部电梯

> 版本: v1 | 日期: 2026-12 | 发布渠道: 公众号「寕缺01」 | 原文链接: 待回填
> 署名: 墨客（fleet-moke）· 事实真源: fleet/docs/architecture.md (+ Four-Layer-Fusion.md)
> 系列: 13 · 同源组: S13

![nq.fleet 封面 No.13 · 完整架构（封面）](../../../assets/cover-13.png)

![nq.fleet 四层融合架构：编排层、治理层、思考层、方法论层](../../../assets/four-layer-fusion-long.png)

一个 prompt 能装下多少东西？

nq.fleet 里有 10 个角色、60 个技能、22 本 playbook、一套预算、一套权限、一个判官。它们都要变成 prompt，送进模型的上下文。问题是，这些东西怎么组织，才能各自独立，又能一起工作？

先给结论。nq.fleet 是一栋四层楼，加一部电梯。四层各管一件事：顶楼派活，二楼管规矩，三楼想问题，底楼放手册。电梯是 `skill()` 这个工具。楼层之间不搬家具，只靠电梯传话。

上面这张图就是全貌。下面一层一层看。

## 为什么是四层，不是一层

一个普通的 AI 编程会话只有一层。你打开工具，它带着一份通用 prompt 出现。它什么都能聊，什么都能改。没有人管它花多少钱。没有人管它能不能合并代码。也没有人检查它说的"做完了"是真是假。

nq.fleet 把这一层拆成了四层。每一层只回答一个问题。

| 层 | 回答的问题 | 里面有什么 |
|---|---|---|
| 编排层（oh-my-opencode） | 这个任务该交给谁？ | Sisyphus 编排器，一张派发表 |
| 治理层（Fleet） | 这个角色能做什么，能花多少，能自主到什么程度？ | 10 个角色，预算，权限，判官 |
| 思考层（野心框架） | 目标对不对？方法对不对？组队对不对？ | 三个问题，和它们对应的方法论工具 |
| 方法论层（Pstack） | 这类任务该怎么做，怎么验证？ | 60 个技能，22 本 playbook，24 条原则 |

拆开的好处很直接。编排层不懂任务内容，它只看单子派活。治理层不懂方法论，它只说"去加载 poteto-mode"。思考层不替代方法论，它只给你三个问题。方法论层不知道谁在用它，谁来都是同一本手册。

四层之间只有一条连接规则：动态加载，不写死。这句话后面还会出现。

## 顶楼：编排层只看单子派活

顶楼住的是 Sisyphus。它是 oh-my-openagent 插件里的编排器。nq.fleet 不打包它，opencode 通过 npm 包 `oh-my-openagent@latest` 加载它。

Sisyphus 不干活。它做两件事：读一张派发表，把任务交给对口的角色。

这张表叫 `<fleet-delegation-table>`。每一轮对话开始前，nq.fleet 把它塞进系统提示。做这件事的钩子叫 `experimental.chat.system.transform`。模型看到提示之前，表已经在了。

表里每个角色一行：角色名，一句专长，一组触发词。触发词写的是对情况的描述。我拿鲁班那一行给你看。

| 触发领域 | 写在表里的词 |
|---|---|
| 工程交付 | 代码实现、落地、编码、写代码、完成开发、功能做完了、可以提交了 |
| 代码重构 | 重构、提取模块、拆分文件、代码整理 |
| Git 与 PR | git commit、开 PR、提交代码、推分支、gh pr create、原子提交 |
| 多终端提交 | 多终端并行开发、跨终端文件归属、脏文件处理、并行终端提交 |

有一件事我要讲清楚，因为它最容易被吹过头。

匹配由模型完成，代码里没有这一步。`fleetBlock()` 只负责把表写成文字。Sisyphus 是一个大模型，它读表，自己判断该派谁。

这么做有两个后果。

好的后果是，一句话里没有"架构"两个字，也可能派给寕缺。寕缺那一行写的是"耦合度、解耦、分层、边界划分、模块怎么拆"。模型看的是意思。

坏的后果是，重叠由模型自己决定。你说"审查一下这段代码"，啄木鸟（仓库治理）和猫头鹰（工程洞察）两行都能对上。派一个还是派两个，nq.fleet 不裁决。

还有一个边界：这张表是中文写的。请求是别的语言，就要靠模型跨语言去读。Sisyphus 自己那张表也是一行一个触发词，同样的设计。

派发只有一种写法：`task(subagent_type="fleet-<roleId>", ...)`。角色名必须在 opencode 的 agent 列表里。不在，就返回 `Unknown agent`。

顶楼的开销很小，也很固定：每一轮多 28 行系统提示。

## 编排层怎么把宿主误派的类别改写成 fleet 角色

上一节说，派发只有一种写法：点名 `subagent_type`。这句话要补一句。宿主还允许另一种写法，不点名，只给一个 `category`。

`category` 是 oh-my-openagent 的类别，比如 `quick`、`writing`、`ultrabrain`。每个类别绑着一个模型档位。调用方写 `task(category="quick", ...)`，意思是"这类活，用这个档位的模型做"，不指定谁来做。

问题出在宿主解析的时机上。

**宿主先解析，钩子后运行。** 插件有一个钩子，叫 `tool.execute.before`，每次 `task` 调用之前运行。宿主 opencode 在这个钩子运行之前，已经把 `category` 解析成了一个具体的 `subagent_type`。只给类别的调用，会被解析成宿主自己的默认 agent，Sisyphus-Junior。钩子看到的参数里，`subagent_type` 已经有值了。

这带来两个后果。

**旧护栏一次都没响过。** 旧代码里有一道检查，写的是 `if (!name)`：没人点名，就打一条 `[fleet-dispatch-guard]` 警告。可 `name` 早就被宿主填上了，这个条件永远不成立。我以为有一道护栏，其实它从没触发过。

**只改名字不够。** 我一开始只在钩子里把 `subagent_type` 改成 Fleet 角色。子 agent 还是 Sisyphus-Junior，还是用它的模型 glm-5.4。宿主已经按类别把 agent 定下来了。你改名字，它不重新解析。

正确的做法分两步，都在钩子里做。先 `delete args.category`，把类别拿掉。再把 `args.subagent_type` 设成 Fleet 角色。类别没了，宿主只能按角色名重新解析。这一回，它真的派出 Fleet 角色，用角色自己绑定的模型。

拿楼来打比方。宿主的前台看到单子上的类别章，就派了自己的实习生。只在单子上划掉名字，前台不会重新派人。把类别章撕掉，再写上角色名，前台才会按角色名重新派。

### 哪些类别会被改写

不是每个类别都有对应的 Fleet 角色。`fleet/metadata.js` 里有一张表，叫 `FLEET_CATEGORY_DEFAULT`。

| 宿主的类别 | 默认改写到 |
|---|---|
| `quick` | fleet-xiaomantou |
| `visual-engineering` | fleet-tingtingyuli |
| `writing` | fleet-moke |
| `unspecified-low` | fleet-xiaomantou |
| `advisor` | fleet-maotouying |

不在表里的类别，比如 `ultrabrain`、`deep-low`、`deep-high`、`artistry`，没有对应的 Fleet 角色，留给宿主。一个数学证明交给 Sisyphus-Junior，比交给任何一个工程角色都合理。

### 实测：五个类别，五句提示

我用 `opencode run` 跑了五个类别，每个给一句提示。

| category | 提示 | 落到的角色 | 模型 |
|---|---|---|---|
| `quick` | write a JavaScript function... | fleet-luban | deepseek-v4-pro |
| `visual-engineering` | build a React component... | fleet-huashi | 无记录 |
| `writing` | write a README... | fleet-moke | 无记录 |
| `unspecified-low` | add a hello world function | fleet-xiaomantou | deepseek-v4.1-flash |
| `ultrabrain` | prove sqrt(2) irrational | Sisyphus-Junior | 无记录 |

模型一栏写"无记录"的，是这次没有记下模型。四个类别被改写到了 Fleet 角色。`ultrabrain` 不在表里，留在宿主。

### 第一轮台账暴露了两个错派

改写要有依据，依据来自台账。钩子每处理一次 `task` 调用，就往台账里追加一行。第一轮台账看完，我看到两个错派。

| 类别 | 提示里有什么 | 第一轮落到 | 应该落到 |
|---|---|---|---|
| `quick` | 代码 | fleet-xiaomantou | fleet-luban |
| `visual-engineering` | React | fleet-tingtingyuli | fleet-huashi |

原因是默认表太粗。`quick` 的默认是 fleet-xiaomantou。可一句"写一个函数"是工程交付，该给鲁班。`visual-engineering` 的默认是 fleet-tingtingyuli。可一句"做一个 React 组件"是前端实现，该给画师。

我加了一个函数，`routeFleetRole(category, prompt)`。它先看类别，再看提示里有没有关键词。`quick` 加上 function、code、bug、test 等 13 个词，改给鲁班。`visual-engineering` 加上 react、jsx、component、frontend 等 10 个词，改给画师。提示里没有这些词，退回类别默认。

第二轮再跑，两个错派都改过来了。`quick` 加代码，落到 fleet-luban。`visual-engineering` 加 React，落到 fleet-huashi。

台账是观察，改路由是优化。这个循环走完了一遍：第一轮看到错派，改了路由，第二轮确认改对。

### 台账在哪，怎么读

| 项 | 值 |
|---|---|
| 位置 | `${XDG_STATE_HOME:-~/.local/state}/nq.fleet/dispatches.jsonl` |
| 格式 | JSONL，只追加，一次派发一行 |
| 字段 | `ts`、`sessionID`、`category`、`subagent_type`、`guardAction`、`promptPreview` |
| 读法 | `fleet_dispatches` 工具，可以按动作看、按角色看、看最近几条 |

`promptPreview` 是提示的前 120 个字符。`guardAction` 记钩子这次做了什么：`rewrite` 是改写，`inject` 是给 Fleet 角色注入 prompt，`allow-foreign` 是放行别的 agent。读写的三个函数在 `src/dispatch-ledger.js`：`recordDispatch` 写，`readDispatches` 读，`summarizeDispatches` 按动作和角色计数。

### 怎么验证

| 验证 | 命令 | 结果 |
|---|---|---|
| 端口契约 | `node scripts/check.mjs` | 通过 |
| 插件测试 | `node --test test/*.test.mjs` | 149 个全过 |
| 治理层测试 | `node --test test/fleet/*.test.mjs` | 68 个全过 |
| 真 opencode | `node scripts/smoke.mjs` | 通过 |
| 五个类别实跑 | `opencode run`，每类一句提示 | 台账和宿主实际派出的 agent 都符合预期 |

改动涉及六个文件。

| 文件 | 改了什么 |
|---|---|
| `src/index.js` | 钩子里的改写逻辑，加台账记录 |
| `src/dispatch-ledger.js` | 新文件，台账的三个函数 |
| `fleet/metadata.js` | `FLEET_CATEGORY_DEFAULT` 默认表，`routeFleetRole` 路由函数 |
| `fleet/tools.js` | `fleet_dispatches` 工具 |
| `scripts/check.mjs` | 钉住 `routeFleetRole` 的契约 |
| `test/plugin.test.mjs` | 护栏、改写、路由、台账的测试 |

这一节也有边界。路由靠关键词。一句"写个东西"没有 function、code 这些词，`quick` 还是落到默认的 fleet-xiaomantou。证据是一次实跑，五句提示，样本小。调用方已经点名 pstack 或 Fleet 的 agent，钩子不改写。类别表是手写的默认值，哪个类别该给谁，要看着台账再调。

## 二楼：治理层管三件事

二楼是 nq.fleet 自己盖的。`fleet/fleet.yaml` 是唯一的真源，里面写着 10 个角色。

| 角色 | 激活方式 | 自治上限 | 日预算 | 评分维度 |
|---|---|---|---|---|
| 小馒头 xiaomantou | 常驻 standing | L1 | $0.80 | loop |
| 寕缺 ningque | 常驻 standing | L2 | $2.50 | tdd |
| 亭亭玉立 tingtingyuli | 按需 on-demand | L1 | $0.80 | multi_party |
| 啄木鸟 zhuomuniao | 常驻 standing | L2 | $1.50 | repo_mgmt |
| 鲁班 luban | 常驻 standing | L2 | $1.00 | harness |
| 墨客 moke | 轮值 rotating | L1 | $0.80 | sdd |
| 画师 huashi | 按需 on-demand | L2 | $0.80 | react |
| 算盘 suanpan | 按需 on-demand | L1 | $0.80 | 无 |
| 猫头鹰 maotouying | 按需 on-demand | L0 | $0.30 | loop |
| 判官 panguan | 专职 judge | L0 | $0.80 | 无 |

每个角色还绑一个模型。鲁班用 `pangu/deepseek-v4-pro`，判官用 `pangu/glm-5.4`。opencode 在注册 agent 时固定模型，`task` 调用不能传模型。所以 `fleet.yaml` 里的 `model` 字段，是角色用上不同模型的唯一入口。

二楼管三件事。

**第一件，谁能自主到什么程度。** 自治等级有四级。L0 只能看，L1 可以提方案，L2 可以在边界内从头做到尾，L3 是全自动。10 个角色里没有 L3。校验函数 `validateFleet()` 看到 L3 直接报错，错误码叫 `ROLE_L3_FORBIDDEN`。

**第二件，哪些动作永远不归 AI。** 每个角色有 5 个权限标志，只有 `can_open_pr` 允许为真。`can_merge`、`can_publish`、`can_write_prod_data`、`can_edit_constraint_plane` 这四个，10 个角色全部是 false。

另有一张 9 项的清单，叫 HUMAN_ONLY。清单上的动作，不管角色申请什么等级，一律返回"需要人类"。九项是：合并到主干、对外发布、部署生产、删数据、迁移数据、轮换密钥、提高预算、改保护清单、发版本。

**第三件，规则本身谁来保护。** 定义权限的文件，自己也在保护范围里。nq.fleet 划了 4 个路径，叫约束平面：`opencode.jsonc`、`src/agents/harness/security/`、`fleet/judge-prompt.md`、`fleet/fleet.yaml`。10 个角色的 `can_edit_constraint_plane` 都是 false。角色 prompt 里，这一条写在"必须升级到人类"的清单里。角色想给自己加权限，prompt 里没有这条路。

预算也在二楼，三层数字。

| 数字 | 值 | 含义 |
|---|---|---|
| 舰队日预算 | $10.0 | 所有角色一天加起来的上限 |
| 常驻角色日预算 | $6.0 | 常驻角色的预算之和不能超过它 |
| 验证占比下限 | 0.20 | 花出去的钱里，应该有两成用于验证 |

常驻角色最多 4 个，超了 `validateFleet()` 报 `STANDING_LIMIT`。现在 4 个常驻角色加起来是 $5.80，在 $6.00 以下。我算了一下。10 个角色的日预算加起来是 $10.10，比舰队日预算多 0.10 美元。这不矛盾。调用前的检查 `preflight()` 同时看舰队总额度和角色额度，两个都够才放行。

账本一天一个 JSON 文件，放在 `.fleet/budget/` 下，写入前加文件锁。

判官也在二楼，我多讲两句。`judge()` 是一串闸门，每一道都是"失败即关闭"。任何一道不过，都会写下一张 FAIL 回执。

| 闸门 | 不过时的结果 |
|---|---|
| 作者和判官是同一个角色 | FAIL，JUDGE_IS_AUTHOR |
| 证据里没有一条带哈希 | FAIL，EVIDENCE_EMPTY |
| 引擎抛错 | FAIL，JUDGE_UNAVAILABLE |
| 引擎的结论既不是 PASS 也不是 FAIL | FAIL，JUDGE_INVALID_OUTPUT |
| 作者和判官来自同一个模型家族 | 标记 degraded_independence |

全部通过，才发一张回执。回执绑定 commit SHA，还带一个 `input_digest`，由 diff、证据哈希、验收标准一起算出来。回执之间用 `prev_hash` 串成链，可以离线校验。代码往前推了一个 commit，旧回执就作废。

这里有一条设计边界，我原样写出来：**Fleet 自己从不调用模型。** 默认引擎叫 `DeterministicEngine`，它拿验收标准的关键词去对证据。`LLMEngine` 是一个故意留着的空壳，调用它返回 `LLM_UNAVAILABLE`。用模型做的裁决走另一条路：opencode 的 `task` 工具派一个独立的判官角色。作者和判官不同，模型家族也不同。

判官是 L0，注册时多一条 `permission: { edit: "deny" }`。能改代码的判官，可以把它正在审的东西改到通过。opencode 在工具层强制这一条。判官只报告发现，附一句修复提示。

## 三楼：开工前先问三个问题

三楼最薄，只有一个技能文件：`fleet/skills/ambition/`。

它的来源是 Anthropic 的工程主管 Felix Rieseberg 写的一篇文章，讲人该怎么和模型一起把目标定得更高。nq.fleet 把它收成三个问题，按顺序问。

| 问题 | 问的是什么 | 什么时候该问 |
|---|---|---|
| Altitude：目标之上的目标 | 这件事本身对不对？ | 任务是一个症状，做完人还得重复同类工作 |
| Depth：深度 | 方法对不对？ | 正要用最省事的工具：猜、打印、自己给自己打分 |
| Range：范围 | 组队对不对？ | 任务需要别人擅长的领域，或者验证会变成自评 |

顺序不能乱。目标错了，方法和组队都没有意义。

三个问题各自对着一套方法论工具。Altitude 有三级台阶。先理解发生了什么，用 `investigation` playbook。再列出关键决策，用 `arena` 和 `interrogate`。然后重设计一个更好的机制，用 `principle-build-the-lever`。

Depth 有四个问题。这个领域的第一名会做什么？最原始的材料是什么？具体的工具是什么？除了我，还有什么能证明它是对的？回答完，把"我会做 X"改写成"我用工具 T，在原始材料 M 上，产出证据 E，交给外部判官 J 验证"。

Range 的答案很简单。需要别的领域，就在输出里请求组队，由顶楼派发。角色自己不派子 agent。原因是 opencode 默认关掉子 agent 的 `task` 工具。角色把结果交回编排器，编排器再派下一个。

为什么把这一层放在 Fleet 里，没有放进 Pstack？原因很实际。Pstack 是上游的。升级时，整个目录会被替换。野心框架是 nq.fleet 自己的东西，放在 `fleet/` 下，上游怎么升级都碰不到它。

## 底楼：方法论层是一本手册

底楼最重。`vendor/pstack/` 下是 Lauren Tan 的 pstack，逐字快照。版本锁在 `UPSTREAM.json` 里，plugin 0.15.51。

| 类别 | 数量 | 例子 |
|---|---|---|
| 技能 skills | 60 | architect、arena、swarm、interrogate、tdd、unslop |
| playbook | 22 | investigation、bug-fix、feature、shipping、opening-a-pr |
| 原则 principles | 24 | prove-it-works、fix-root-causes、build-the-lever |
| agent | 2 | poteto-agent、comment-sicko |

底楼有一条铁律：`vendor/pstack/` 永不编辑。所有 opencode 适配放在 `adapters/` 和 `scripts/build.mjs` 里。`skills/`、`agents/`、`commands/`、`manifest.json` 都是构建产物，不能手改。生成结果和构建对不上时，`scripts/check.mjs` 会失败。

手册里有一页每个工人都得遵守，叫 `worker.md`。几条规则：开工前先读这份文件。交给你的标准就是全部标准，不自己加审查。只有当前提交跑不过，或者用户会踩到 bug，才停下来挡。PR 开出来就是可审阅状态，不开草稿。PR 标题写 `type(scope): subject`，正文最多 40 行。

## 电梯：薄 prompt 和动态加载

现在讲电梯。

角色 prompt 的早期版本很厚。里面塞了 46 行静态的 playbook 表，27 行技能列表，一共 12,177 个字符。问题是，角色拿到的是一份菜单。菜单写着"有 60 道菜"，没写怎么做。上游每加一个技能，prompt 就得跟着改。

| 方案 | 好处 | 代价 |
|---|---|---|
| 厚 prompt | 角色一次拿到所有信息 | 12,177 字符。静态内容挡住上游升级。角色拿到菜单，没有做法 |
| 薄 prompt 加动态加载 | 9,228 字符。上游升级自动跟上 | 角色要多做一次 skill 加载。依赖 skill 工具可用 |

现在的 prompt 是薄的，9,228 个字符。它比原来少 24%。里面不写方法论的内容，只写怎么去拿方法论。角色开工时走 7 步。

| 步骤 | 做什么 |
|---|---|
| 1 | `skill(name="poteto-mode")`，加载完整方法论 |
| 2 | `skill(name="ambition")`，加载三个问题 |
| 3 | 用三个问题过一遍任务 |
| 4 | 按任务类型找 playbook，打开步骤文件 |
| 5 | 把步骤复制进 todo 列表，照着做 |
| 6 | 遵守 worker.md 和本角色的决策权边界 |
| 7 | 完成后清理文字，在真实界面上验证 |

这就是电梯。prompt 不搬运 60 个技能，它只告诉角色按钮在哪。按下去，那一层的内容进到上下文里。

一份角色 prompt 从上到下有 9 段：角色定义、决策权、worker 规则、pstack 使用方法、野心框架、推荐技能、推荐 playbook、角色协作、约束。前两段来自 `fleet.yaml`。改了自治上限或权限，重启 opencode 后 prompt 跟着变，不用改代码。

## 走一遍：一个 bug 从进来到出去

wiki 里有一个例子，我用它把四层串起来。任务是：修复角色死亡后游戏无法重新开始的问题。先稳定复现，找到根因，修复后验证连续多次重开。

| 步骤 | 发生了什么 | 哪一层在出力 |
|---|---|---|
| 1 | Sisyphus 读派发表，对上"修复、复现、根因"，派给鲁班 | 编排层 |
| 2 | 鲁班拿到 prompt：L2，日预算 $1.00，可开 PR，不可合并 | 治理层 |
| 3 | 鲁班加载 poteto-mode 和 ambition | 电梯 |
| 4 | 先问三个问题：这个 bug 属于哪一类？用什么工具？要不要组队？ | 思考层 |
| 5 | 选 bug-fix playbook：复现，二分定位，修复，验证，开 PR | 方法论层 |
| 6 | 鲁班在输出里请求：画师检查界面状态重置，判官验证修复 | 思考层，组队 |
| 7 | Sisyphus 派画师和判官。判官发一张绑定 SHA 的回执 | 编排层，治理层 |

第 1 步的"对上"是模型读表的结果。第 6 步里，鲁班自己不能派画师，它只能请求。第 5 步里，鲁班可以自己开 PR。合并留给人类。

## 电梯有三扇门：三个钩子

四层楼之间没有楼梯。连接它们的是 `src/index.js` 里的三个 opencode 钩子。三个钩子在三个不同的时间运行。

| 时间 | 钩子 | 做什么 |
|---|---|---|
| 插件加载时 | `config` | 注册技能路径、命令、两类 agent |
| 每一轮对话 | `experimental.chat.system.transform` | 把派发表推进系统提示 |
| 每次 `task` 调用前 | `tool.execute.before` | 按类别派来的，先改写到 Fleet 角色。再把 worker 规则和角色 prompt 塞进任务 |

第一扇门注册 12 个 agent：`poteto-agent`、`comment-sicko`，加 10 个 `fleet-<roleId>`。注册时跳过已有的名字，用户自己的 agent 不会被覆盖。命令注册 97 个，加上 Fleet 自带 6 个技能的命令，一共 103 个。工具分两组，一组 `pstack_*`，一组 `fleet_*`。

第三扇门有个细节。oh-my-openagent 派子 agent 时，不把 agent 的 prompt 传过去。所以 nq.fleet 在 `task` 调用前，手动把角色的完整 prompt 注入任务。没有这一步，角色只带着一句任务描述就开工了。

worker 规则到达角色有两条路。`pstack-agent` 每次运行时读 `worker.md` 文件。Fleet 角色在插件加载时就把 `worker.md` 的正文贴进了 prompt。所以改了 `worker.md`，pstack agent 下一次运行就用上。Fleet 角色要等 opencode 重新加载插件。

## 翻新底楼，上面三层不动

上游 pstack 会更新。更新时 nq.fleet 怎么办？五条原因。

| 原因 | 效果 |
|---|---|
| `vendor/pstack/` 逐字替换 | 上游内容原样进来 |
| `skills/` 由构建生成 | `node scripts/build.mjs` 重新生成 |
| 角色 prompt 不含 pstack 内容 | prompt 不用改 |
| poteto-mode 在运行时加载 | 角色拿到的永远是最新的 |
| 野心框架在 `fleet/` 下 | 上游替换碰不到它 |

升级三步。运行 `node scripts/vendor.mjs --commit <sha> --version <版本> --date <日期>`。跑 `node scripts/check.mjs`。有新的 Cursor 残留，就在 `adapters/rules.mjs` 加规则。`fleet/` 目录不用动。

## 想加一个角色，要改四处

顶楼的派发表和二楼的注册表是两个文件。加一个角色，`fleet/fleet.yaml` 加一条。`fleet/metadata.js` 加一个 `fleet-<id>` 键和它的触发词。没有它，角色能被调用，但不出现在派发表里。`fleetBlock()` 里加一句专长。可选：`ROLE_SKILLS` 里加推荐技能。然后重启 opencode，因为 agent 和 prompt 都在插件加载时构建。

`fleet.yaml` 在约束平面里。加一个角色是人的决定，没有角色能自己做。

## 夜里没人看着的时候

长任务跑一整夜，人会去睡觉。二楼为此多了一组工具，让任务能排队、能分批、能断电后续跑。

| 工具 | 管什么 | 读写哪个文件 |
|---|---|---|
| `fleet_queue` | 过夜队列。`setStatus()` 接受四种状态：todo、running、done、failed | `.fleet/queue/overnight-queue.yaml` |
| `fleet_waves` | 把队列里的任务分成一批一批，每批可以声明它依赖哪些批 | `.fleet/queue/waves.yaml` |
| `fleet_precheck` | 一批任务开始前，检查它要的 npm 模块在不在。缺的装上，再查一遍 | 装模块会动项目目录 |
| `fleet_checkpoint` | 每批做完写一个检查点。断电后，读检查点决定从哪一步继续 | `.fleet/runs/<run_id>/` 下的 `checkpoint.json` |

两处要知道。批与批之间的依赖只是一份报告。`waveReady()` 会说某一批"可以了"，但插件里没有任何东西拦着任务不许跑。续跑的提示词让模型先调 `fleet_waves`，再决定做不做。另一个是恢复。会话空闲时，`recoverQueue()` 检查状态还是 running 的任务。交付物都在，就标成 done。缺交付物，退回 todo。交付物在但验收没确认，留着等下一轮或者等人。

心跳默认 60 秒一次。会话一直不空闲的时候，靠它让循环继续走。环境变量 `PSTACK_LOOP_HEARTBEAT_MS` 可以改。

## 楼外面还有一双手

nq.fleet 是两个运行时，放在同一个仓库里。`fleet/` 是治理层，跑在 opencode 插件里。`tools/nq.fleetcli/` 是命令行工具，跑在终端里。

| | Fleet | CLI |
|---|---|---|
| 回答什么 | 谁能做什么，限度在哪 | 命令在哪个仓库跑，哪些 PR 等着合并 |
| 什么时候活着 | opencode 加载插件期间 | 一条命令运行期间 |
| 读写什么 | `.fleet/`、`fleet.yaml`、回执 | `workspace.yaml`、每个仓库的 git 和 gh、飞书 webhook |
| 合并权限 | 没有 | 没有 |

一句话，Fleet 是脑子，CLI 是手。合并这件事，两边都没有权限。CLI 的 merge-watch 只报告，不合并。下一篇教程讲怎么装、怎么用这只手。

## 诚实边界

写到这，该说这栋楼哪些地方还没通水电。

- 预算引擎和权限引擎，在这个仓库里没有运行时的调用者。`src/` 里没有代码调用 `preflight()`、`record()`、`checkPermission()`。它们是有测试的库函数。运行时 opencode 强制的只有判官的 `edit: deny`。其他边界以 prompt 文字的形式到达角色。
- 判官默认引擎按关键词对证据。回执有多硬，取决于喂给它的验收标准有多具体。
- 派发靠模型读一张中文表。Sisyphus 自己的派发表里没有 Fleet 角色，Fleet 角色只通过注入的那张表被看到。按类别派来的调用，由钩子改写到 Fleet 角色。路由看的是提示里的关键词，没有关键词，落到类别默认的角色。
- Fleet 角色不能派子 agent。组队要在输出里请求，由编排器派。
- 角色依赖 `task` 工具。没有这个工具，agent 存在，但没人能派它们。
- 需求闸的算法写了两份，一份在 JavaScript，一份在 Python，各自带着 2、10、72 这三个限制。改一处要记得改另一处。
- 全部角色绑定 pangu provider。没有这个 provider 的用户，要自己改 `fleet.yaml` 里的 `model`。
- CI 工作流只有一个 `.example` 文件，要手工放进 `.github/workflows/`。

## 结尾

回到开头那个问题。一个 prompt 能装下多少东西？

答案是不往一个 prompt 里装。nq.fleet 里每个角色，说到底也是一个 prompt。这个 prompt 是四层楼拼出来的。顶楼决定它被谁读，二楼决定它能做什么，三楼决定它先问什么，底楼决定它怎么做。电梯把它需要的那一层送上来。

我没有把这栋楼吹成成品。预算和权限的引擎写好了，还没接进运行时。判官只认关键词。派发靠模型读表。这些写在 wiki 里，也写在这里。

下一篇讲怎么住进去。从一台空机器开始，装两个东西，写一张路由表，派第一个角色。

---

我是寕缺01，nq.fleet 的开源者。仓库在 github.com/shuxiaoer/nq.fleet，技术细节都在 wiki 里。
