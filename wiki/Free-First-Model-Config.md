# 方案：free-first-model-config（免费优先的模型配置方法）

> 把"先读数据、免费优先、付费只兜底、按任务选模型"固化成可重复执行的七步法。任何有免费来源（公司/自建网关）和可选付费订阅的舰队都能跑。配套 skill 在 `fleet/skills/free-first-model-config/`，监控脚本是 `fleet/monitor.py`。本机的一次完整实例见[模型配置优化案例](./Model-Config-Optimization)。

## 这是什么

一套选模型的方法。目标：在质量、延迟、输出上限可比的前提下，尽量用免费的模型；付费的只在没有免费替代、或对比测试证明它明显更好时才用。

它解决两个常见问题：

- **失衡**：一个模型包揽大部分任务。慢、贵、出错多，而且它一停，整个舰队都停。
- **倒挂**：付费模型用在了有免费同款的地方。同一个模型 id，免费网关上也有，却走了付费。

## 六条原理

1. **免费的先用。** 免费来源的模型优先做主模型；付费的只放模型列表末尾做后备。
2. **先测量，再决定。** 读 `opencode.db` 的实际用量，不靠感觉判断哪个模型用得多。
3. **按任务类型选模型。** 架构决策和长代码用旗舰；检索、摘要、看图用更快的；杂务用 flash。
4. **付费有免费同款就换免费。** 同 id、同上限的模型，免费网关上有就用免费的，付费留作后备。
5. **把免费还是付费写进名字。** 提供方的名字标明收不收费（如 `H` 表示免费、`Go` 表示付费），读配置一眼能看出来。
6. **每次调整都要有数据。** 监控脚本每周出报告，指出哪个模型该换；换完再测一周。

## 七步法

| 步 | 动作 | 产出 |
|---|---|---|
| 1 盘点 | 列免费、付费两个目录（上下文、输出上限、费用） | 目录表 |
| 2 测量 | 读 `opencode.db` 和派发账本，统计窗口内的用量 | 基线报告 |
| 3 诊断 | 找失衡、倒挂、高错误车道、欠委派 | 缺陷清单 |
| 4 分配 | 每条车道选最好的免费模型，付费只留链尾 | 优化后的角色表 |
| 5 改名（可选） | 提供方语义化命名，免费/付费一眼可读 | 重命名后的配置 |
| 6 监控 | 部署监控脚本，每周跑一次 | 监控报告 |
| 7 门禁 | 降档看判官通过率；出错率超 5% 升档 | 变更规则 |

第 2 步和第 6 步用同一个脚本：

```bash
python3 fleet/monitor.py --days 7
python3 fleet/monitor.py --days 7 --out fleet/docs/decisions/model-usage-YYYY-MM-DD.md
```

脚本把报告打印到终端，同时写到 `fleet/docs/decisions/model-usage-<日期>.md`。

## 输入与参数

每台机器要填的输入：免费 provider id、付费 provider id（含改名前的别名）、`opencode.db` 路径、派发账本路径、免费和付费目录路径、角色表（`pstack-models.json` / `fleet.yaml` / `omo.jsonc`）、统计窗口天数、阈值（ε=2%、样本 N≥20、出错率 5%）。

监控脚本的参数化入口（括号内是默认值，不传就是本机的值）：

```bash
python3 fleet/monitor.py --days 7 \
  --paid-providers "Go,opencode-go-ningque" \
  --free-catalog ~/.cannbot/pangu-models.json \
  --paid-catalog ~/.config/opencode/models.json
```

`--paid-providers` 决定哪些提供方算付费（付费模型有免费同款时给 `drop-to-fallback` 建议）。`--free-catalog` / `--paid-catalog` 决定两边的模型清单。改名前后的别名都认，所以改名前的旧报告和改名后的新报告能放在一起比。

## 固定规则（不随机器变）

- 免费优先；付费只做链尾后备。
- 付费模型有免费同款 → 用免费版，付费留后备。
- 改名是可选的，但要做就一次做完（运行时插件 + 登录凭证 + 配置 + 模板），只改一半会让部分角色指向不存在的提供方。改完要重启 opencode 生效。
- 监控脚本只读数据库，不改任何文件。
- 报告写进 `fleet/docs/decisions/`，不贴在聊天里。
- 降档必须有判官通过率证据（更便宜的模型在同一类任务上与当前模型相差不超过 2%，样本不少于 20，出错率不更高）。出错率超过 5% 升档。

## 产出物

- `fleet/monitor.py` — 只读、只用 Python 标准库的监控脚本。
- `fleet/skills/free-first-model-config/decision-template.md` — 决策文档模板。
- `fleet/skills/free-first-model-config/SKILL.md` — skill 本体，给执行 agent 用。
- 本机实例的决策文档：`fleet/docs/decisions/2026-12-16-model-configuration.md`。

## 通用与机器特定

通用的（换机器照搬）：原理、七步法、命名约定、监控脚本、门禁阈值。

机器特定的（换机器要重填）：provider id、文件路径、模型目录、具体模型名、所有具体数字。

## 让改动生效

改名和分配改完后，需要重启 opencode（配置只在启动时加载一次）。如果启用了付费后备，在启动 opencode 的终端里设置环境变量 `OPENCODE_GO`。重启后运行 `opencode models`，确认列表里有以 `H/` 和 `Go/` 开头的模型。

## 相关

- [模型配置优化案例](./Model-Config-Optimization) — 本机的实测数据、改动和监控结果。
- [配置原理：免费与付费两种档案](./Configuration-Principles) — 两套配置档案的用途和切换方法。
- 决策文档 `fleet/docs/decisions/2026-12-16-model-configuration.md`，[GitHub 链接](https://github.com/shuxiaoer/nq.fleet/blob/main/fleet/docs/decisions/2026-12-16-model-configuration.md)。
