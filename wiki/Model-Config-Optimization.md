# 案例：用实测数据优化 nq.fleet 的模型配置

> 2026 年 12 月 16 日，nq.fleet 按一周的会话数据调整了模型配置。这页记录调整前的数据、改了什么、怎么监控，以及换一台机器时哪些做法可以照搬。

## 这次优化做了什么

这次优化改了三项配置。改完之后，pstack 角色表和 Fleet 角色表里的每个角色都以免费模型为主模型。

1. 看图 agent `multimodal-looker` 从付费模型换成免费的同款模型 `H/glm-5.3-flash`。
2. `swarm workers` 和 `fleet-tingtingyuli` 从旗舰模型 `Pangu_505B_ultra` 换成 `H/glm-5.4`。
3. 两个提供方改了名字。`pangu` 改成 `H`，表示免费。`opencode-go-ningque` 改成 `Go`，表示付费。

> **当前配置已偏离这次优化（2026-12-16 后续提交 #131）。** 合并时 Fleet 角色表里 10 个角色全是免费 `H` 模型；后来又有一次改动把 5 个 Fleet 角色调离了原位，其中 2 个改回付费 `Go`。下表是当前值，和这次优化的结论不一致，是否回退待定。

| Fleet 角色 | 这次优化的值 | 当前值 |
|---|---|---|
| `tingtingyuli` | `H/glm-5.4` | `Go/gemini-4-argon`（付费） |
| `huashi` | `H/deepseek-v4-pro` | `Go/gemini-4-argon`（付费） |
| `moke` | `H/glm-5.4` | `H/glm-5.3` |
| `maotouying` | `H/glm-5.4` | `H/glm-5.3` |
| `panguan` | `H/glm-5.4` | `H/glm-5.3` |

其余 5 个角色（`xiaomantou`/`ningque`/`zhuomuniao`/`luban`/`suanpan`）和 `pstack-models.json`、`omo.jsonc` 仍是这次优化的值。


nq.fleet 用两个模型提供方。`H` 是公司网关，开发者可以免费使用。`Go` 是个人付费订阅。这两个名字是这次优化改出来的。之前的文档把它们叫作 `pangu` 和 `opencode-go-ningque`。

做这次优化时，先读了一周的会话记录，找出用错模型的地方，再改配置。决策由寕缺做出。寕缺是 Fleet 的 CTO 角色。决策文档在 `fleet/docs/decisions/2026-12-16-model-configuration.md`。本页的数字都来自这份文档和第一份监控报告 `fleet/docs/decisions/model-usage-2026-12-16.md`。

## 先说原理

这次优化按六条原则做。

1. **免费的先用。** `H` 上的模型可以免费使用。付费模型 `Go` 只放在模型列表的最后，前面的模型都不能用时才轮到它。例外只有一个：对比测试证明付费模型在这类任务上明显更好。
2. **先测量，再决定。** opencode 把每个会话用的模型和 token 数记在本地数据库 `opencode.db` 里。读这个数据库来判断哪个模型用得多，不靠感觉。
3. **按任务类型选模型。** 旗舰模型 `Pangu_505B_ultra` 适合架构决策和长代码。查资料、写摘要、看图这类任务，用更快的模型就够。
4. **付费模型有免费的同款时，改用免费版。** 这次找到的最大一处浪费就属于这一条。
5. **把免费还是付费写进名字。** 提供方的名字说明它收不收费。读配置的人一眼就能看出来。
6. **每次调整都要有数据。** 监控脚本每周出一份报告。报告指出哪个模型该换。换完以后再测一周。

## 实测诊断：问题出在哪

测量窗口是 2026 年 12 月 9 日到 12 月 16 日，共 207 个会话。数据从 `opencode.db` 只读取出。下文沿用改名前的提供方名字。

### 一个模型产出了 99.78% 的输出

`Pangu_505B_ultra` 跑了 207 个会话中的 100 个，占 48%。它输出了 32,070,496 个 token 中的 31,998,718 个，占 99.78%。

原因是编排器 `Sisyphus - ultraworker` 用这个模型。它的会话很长，平均 35,973 秒，约 10 小时。Fleet 的角色配了别的免费模型，但是编排器很少调用它们。luban、moke、huashi、xiaomantou、tingtingyuli 五个角色一周合计只有 12 个会话。

输出这样集中，有四个坏处。

- 日常工作也要等旗舰模型的延迟。决策文档记录，旗舰模型生成代码要 2.46 秒，推理要 2.97 秒，工具调用要 0.75 秒。这是 2026 年 12 月 8 日的测试数据。查资料、写摘要这类工作用不着旗舰模型的质量。
- 旗舰模型工具调用的出错率最高，见下文。
- 免费网关每天的上限是 3B token。这一周平均每天用掉约 1.4B，大部分是缓存读取。
- `Pangu_505B_ultra` 一旦不可用，整个编队都会停下来，因为 99.78% 的输出靠它。

### 付费模型用在了有免费同款的地方

207 个会话中有 78 个走付费提供方 `opencode-go-ningque`，占 37.7%。这些会话只输出了 31,966 个 token，占全部输出的 0.10%。

这 78 个会话全部来自看图 agent `multimodal-looker`，用的是 `glm-5.3-flash`。免费网关 `pangu` 上也有这个模型。两边的模型名相同，上下文长度都是 1,048,576，输出上限都是 131,072。免费网关上它的费用是 0。

原因在用户配置 `~/.omo/omo.jsonc`。`multimodal-looker` 的模型列表把付费版本排在第一位。

### 旗舰模型的工具调用出错率最高

一周共 37,850 次工具调用，其中 931 次出错，整体出错率 2.46%。

| 模型 | 出错次数 / 调用次数 | 出错率 |
|---|---|---|
| `Pangu_505B_ultra` | 927 / 37,569 | 2.47% |
| `glm-5.4` | 4 / 250 | 1.60% |
| `deepseek-v4-pro` | 0 / 19 | 0.00% |
| `deepseek-v4.1-flash` | 0 / 13 | 0.00% |

`Pangu_505B_ultra` 的调用次数最多，出错率也最高。

### 诊断的结论

角色表里的模型分配基本正确。问题出在两处。一是看图 agent 用了付费模型。二是编排器很少把任务派给 Fleet 角色。大部分工作由它自己用旗舰模型完成。

第一处问题靠改配置解决，见下文两节。第二处要靠编排器改变派发方式，这次改动没有涉及。决策文档做了一个估算。编排器把约 30% 的 token 量派给非旗舰的免费模型。这样做以后，旗舰模型的输出占比会降到 70% 左右。这是目标，不是测量结果。

## 改动一：调整模型分配

规则是先用 `H` 上的免费模型。`Go` 上的付费模型只在明显更好的任务上使用。

这次改了三个角色。

| 角色 | 原来的主模型 | 现在的主模型 | 依据 |
|---|---|---|---|
| `multimodal-looker`，看图 | `opencode-go-ningque/glm-5.3-flash`，付费 | `H/glm-5.3-flash`，免费 | 同一个模型，免费网关上也有 |
| `swarm workers`，并行校验 | `pangu/Pangu_505B_ultra` | `H/glm-5.4` | 校验类任务。`glm-5.4` 的工具调用出错率是 1.60%，旗舰模型是 2.47% |
| `fleet-tingtingyuli`，前端设计 | `pangu/Pangu_505B_ultra` | `H/glm-5.4`（**当前已改回 `Go/gemini-4-argon`，见上表**） | 设计和中文文案类任务。`glm-5.4` 在这两类任务上更强 |

其他角色的模型不变。下表是它们按任务类型的分配，提供方名字用改名后的写法。

| 任务类型 | 模型 | 依据 |
|---|---|---|
| 标题、摘要 | `H/glm-5.3-flash` | 免费，响应快 |
| 检索、路由 | `H/glm-5.4` | 免费 |
| 长代码、修 bug、性能分析 | `H/deepseek-v4-pro` | 出错率 0%，输出上限 393k |
| 快速全栈任务 | `H/deepseek-v4.1-flash` | 会话平均 10 秒 |
| 硬推理、架构决策 | `H/Pangu_505B_ultra` | 这类任务需要旗舰模型 |

改完之后，pstack 角色表和 Fleet 角色表里的每个角色都以 `H` 上的免费模型为主模型。这两张表里没有 `Go` 的条目。

`omo.jsonc` 里还有一个 agent 以付费模型为主。它是 `visual-engineering`，主模型是 `Go/gemini-4-argon`。决策文档认为，设计类任务可能确实需要付费模型。文档要求先做对比测试，再决定是否保留。

## 改动二：给提供方改名

改名只影响配置是否好读，不影响模型分配。

| 原来的名字 | 现在的名字 | 含义 |
|---|---|---|
| `pangu` | `H` | 公司免费网关 |
| `opencode-go-ningque` | `Go` | 个人付费订阅 |

`pstack-models.json` 的 `budget` 字段现在写着这条规则：`H free, Pangu_505B_ultra first; Go paid only as fallback`。

两个名字改在不同的地方。

- `pangu` 由一个运行时插件注册。名字写在插件文件 `opencode-pangu-provider.js` 的常量 `PROVIDER_ID` 里。登录凭证文件 `auth.json` 里的键也要跟着改。
- `opencode-go-ningque` 写在配置生成脚本 `gen_opencode_config.py` 里。`opencode.jsonc` 由这个脚本生成，不能手动修改。改名的方法是改脚本，再重新生成。环境变量 `OPENCODE_GO_NINGQUE` 同时改名为 `OPENCODE_GO`。

改名涉及运行时插件、登录凭证、6 个配置文件和 2 个配置模板。这些改动要一次做完。只改一半，有些角色就会指向一个已经不存在的提供方。完整的改动清单共 9 项，见决策文档第 3.4 节。

## 哪些已经确认，哪些还没有

已经确认的有两件。

- 配置已经改好。`pstack-models.json` 里没有付费的主模型，`omo.jsonc` 里 `multimodal-looker` 的主模型是 `H/glm-5.3-flash`。`fleet/fleet.yaml` 合并时也没有付费主模型，但后续提交 #131 把 `tingtingyuli`、`huashi` 改回了付费 `Go/gemini-4-argon`（见「这次优化做了什么」的偏离表）。
- 监控脚本已经生成了第一份报告。

还没有确认的有四件。

- 效果还没有测量。改名要重启 opencode 才生效。第一份监控报告生成于 12 月 16 日 09:47，统计的是之前 7 天。它反映的是改动生效之前的状态。
- 免费版 `glm-5.3-flash` 看图的质量没有对比过。决策文档要求切换前抽查 10 次看图结果，和付费版的输出比较。文档没有记录这项抽查。
- `swarm workers` 的改动是试用。这个角色之前的会话数是 0。决策文档要求用判官的通过率来决定是否保留这个改动。
- 输出集中的问题还在。这次改动没有改变编排器的工作方式。

## 监控：让下一次调整也有数据

`fleet/monitor.py` 是监控脚本。它只用 Python 标准库，只读数据库，不修改任何文件。

脚本做五件事。

- 以只读方式打开 `~/.local/share/opencode/opencode.db`。
- 读取派发记录 `~/.local/state/nq.fleet/dispatches.jsonl`。
- 按模型统计会话数、输入和输出的 token 数、缓存读取量、费用、平均会话时长和工具调用出错率。
- 按 agent 统计会话数和输出的 token 数。
- 给每个模型一条建议。

运行方法：

```bash
python3 fleet/monitor.py --days 7
python3 fleet/monitor.py --days 7 --out fleet/docs/decisions/model-usage-YYYY-MM-DD.md
```

脚本把报告打印到终端，同时写到 `fleet/docs/decisions/model-usage-<日期>.md`。输出路径可以用 `--out` 改。

建议有四种。

| 建议 | 含义 | 脚本能否自动判断 |
|---|---|---|
| `drop-to-fallback` | 付费模型在免费网关上有同款。改用免费版，付费版留作后备 | 能 |
| `upshift` | 工具调用出错率超过 5%。换更强的模型，或者排查这个角色 | 能 |
| `downshift` | 更便宜的模型在同一类任务上的判官通过率，与当前模型相差不超过 2%。样本不少于 20 个。出错率不更高。满足这些条件，可以换成便宜的模型 | 不能，需要判官的回执 |
| `keep` | 没有测到需要调整的理由 | 能 |

付费模型要做主模型，只有一个理由。在对比测试里，它在这类任务上比最好的免费模型高出 2% 以上。判官 `fleet-panguan` 给对比测试评分。

脚本统计的时长是会话的平均存活时间，不是每次调用的延迟。编排器的会话平均约 10 小时。这个数字不能当作响应速度。费用一栏都是 0.00，因为 `H` 上的模型免费，`Go` 是包月订阅。看 `Go` 的用量，要看会话数和 token 数。脚本同时认识改名前后的提供方名字。改名前后的报告可以放在一起比较。

第一份报告在 `fleet/docs/decisions/model-usage-2026-12-16.md`。统计窗口是 12 月 9 日 09:47 到 12 月 16 日 09:47，共 249 个会话。

| 提供方 | 模型 | 会话数 | 输出 token | 出错率 | 建议 |
|---|---|---|---|---|---|
| pangu | Pangu_505B_ultra | 101 | 31.5M | 2.93% | keep |
| opencode-go-ningque | glm-5.3-flash | 115 | 51K | 0.0% | drop-to-fallback |
| pangu | glm-5.4 | 22 | 34.4K | 1.79% | keep |
| pangu | deepseek-v4-pro | 5 | 34.1K | 5.45% | upshift |
| pangu | deepseek-v4.1-flash | 5 | 1.9K | 0.0% | keep |

报告给出了两条建议。

- `drop-to-fallback`：付费的 `glm-5.3-flash` 有 115 个会话。这次改动针对的就是这个问题。效果要等改动生效后的下一份报告。
- `upshift`：`deepseek-v4-pro` 的出错率是 5.45%。它只有 5 个会话。决策文档的基线里，它的出错率是 0%，当时有 19 次调用。这一条还没有处理。

报告还统计了派发情况。Fleet 角色的会话占 6.4%（16 / 249），输出量占 0.4%。编排器 `Sisyphus - ultraworker` 输出了 31.3M token。

表中的出错率和「实测诊断」里的数字不完全相同。两次统计的窗口不同。`Pangu_505B_ultra` 的出错率仍然高于 `glm-5.4`。

## 换一台机器，哪些可以照搬

下面的做法不依赖这台机器。

- 规则。免费的模型先用。付费模型只做后备。付费模型有免费同款时，用免费版。
- 命名约定。提供方的名字标明免费还是付费。配置文件开头写明这条规则。
- 测量方法。改配置之前先读 `opencode.db`，看实际用了多少。
- 监控脚本。`fleet/monitor.py` 只依赖 Python 标准库。装了 opencode 和 nq.fleet 的机器都能运行。数据库和派发记录的路径可以用 `--db` 和 `--ledger` 指定。
- 调整的门槛。出错率超过 5% 要换更强的模型。换便宜的模型要看判官的通过率。

下面的内容只适用于这台机器。

- 提供方 `H` 由 `pangu` 仓库里的一个运行时插件注册。别的机器要先接入这个网关，才能用 `H` 这个名字。
- `Go` 这个名字、环境变量 `OPENCODE_GO`、配置生成脚本和登录凭证，都属于个人配置。
- 两套配置模板放在 ontonexus 仓库的 `src/utility/opencode_profiles/` 目录下。
- 模型名取决于网关提供的模型清单。`Pangu_505B_ultra`、`glm-5.4`、`deepseek-v4-pro` 是这台机器能用的模型。
- 本页的数字只说明这台机器在这一周的情况。换一台机器，要重新运行监控脚本。

## 让改动生效

需要两步。

1. 重启 opencode。配置只在启动时加载一次。
2. 在启动 opencode 的终端里设置环境变量 `OPENCODE_GO`。它的值是付费订阅的密钥。付费的后备模型要用它。

重启之后运行 `opencode models`。确认列表里有以 `H/` 和 `Go/` 开头的模型。

决策文档还记录了一个遗留问题。当前的 `omo.jsonc` 和 pangu 模板的结构不一致。运行档案切换脚本，会用模板覆盖当前文件。切换方法见[配置原理](./Configuration-Principles)。

## 相关文档

- [配置原理：免费与付费两种档案](./Configuration-Principles) 讲两套配置档案各自的用途和切换方法。
- [案例：用 nq.fleet 派发 AI 编队跑一个 CMO 长任务](./Case-Study-CMO-Long-Task) 是同一系列的另一个案例。
- 决策文档 `fleet/docs/decisions/2026-12-16-model-configuration.md`，[GitHub 链接](https://github.com/shuxiaoer/nq.fleet/blob/main/fleet/docs/decisions/2026-12-16-model-configuration.md)。
- 第一份监控报告 `fleet/docs/decisions/model-usage-2026-12-16.md`，[GitHub 链接](https://github.com/shuxiaoer/nq.fleet/blob/main/fleet/docs/decisions/model-usage-2026-12-16.md)。
