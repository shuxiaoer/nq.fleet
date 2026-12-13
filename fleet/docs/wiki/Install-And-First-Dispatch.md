# Install And First Dispatch

> 回答：怎么装、怎么第一次点名派发？
> 署名: 墨客（fleet-moke）· 事实真源: agents/setup.sh / fleet/fleet.yaml / fleet/registry.js
> 同源组: S3
> 事实基线：本页数字/机制可回溯 `agents/setup.sh`（安装脚本）、`fleet/fleet.yaml`（角色注册表）、`fleet/registry.js`（注册表校验）。源码改了本页跟着改。

## 一句话

nq.fleet 已发布到 npm（`nq.fleet@0.1.0`），一条命令安装：`opencode plugin nq.fleet`。想跑源码则 clone 下来跑一条配置器，全程不超过五分钟。

## 装：一条命令，或从源码

包已上 npm，装它只需一条命令：

```bash
opencode plugin nq.fleet
```

想跑源码（checkout、或未发布前）则 clone 仓库跑配置器：

```bash
git clone https://github.com/shuxiaoer/nq.fleet.git
cd nq.fleet
bash agents/setup.sh
```

`agents/setup.sh` 做三件事：建 venv、装依赖、跑一遍 `agents validate`。validate 校验角色注册表、端口、编码、启动器一致性——把"这个编队现在到底能不能跑"在装的时候就给出答案。

装完之后，手里有一套完整的 AI 编队：10 个角色、60 个技能、22 本 playbook、97 个命令。每个角色有自治上限、日预算、权限清单，写在 `fleet/fleet.yaml` 里，有函数、有测试。

## 跑：点名派第一个角色

别一上来就派判官。先派一个只读的角色，看它怎么干活。

```bash
agents domain run --name maotouying --query "审查这个仓库的架构耦合度"
```

猫头鹰（fleet-maotouying）是 L0 只读角色——只读代码、只报告，不改文件、不开 PR。点它名，它读一遍仓库，给一份架构审视报告。报告引用的是真实的 import 关系、真实的模块边界。

再派鲁班（fleet-luban）试试。鲁班是 L2，能端到端执行——编码、重构、开 PR。给它一个明确的小任务，它会读代码、改代码、跑测试、开 PR。PR 里带 commit SHA，带判官回执。

## 看：回执和判官

第一次派活，会看到两个东西。

**判官回执**：鲁班交完活，判官（fleet-panguan）独立裁决——不写代码、不改文件、不合并，只判断"这次产出达不达标"。每份裁决带一张回执，绑定 commit SHA，离线可验。代码往前推了一版，旧回执就作废。

**预算台账**：每次角色调模型，先估算这次要花多少，跟剩余额度比一下。超了在调用 provider 之前直接拒绝。剩余额度同时卡两头——舰队总的日上限（10 美元），和这个角色自己的日上限（比如鲁班 1.5 美元），取小的那个。

## 诚实边界

- npm 已发布（v0.2.0）：可一条命令安装（`opencode plugin nq.fleet`），也可从 git 安装。registry 还留着一个占位版本 `0.0.0-stage`，待 deprecate。
- CI 部分建：已加 npm 发布流水线（`.github/workflows/publish.yml`）；测试 CI 仍待建（`ci-workflow.yml.example`）。不得写「成熟/稳定」。
- 判官是关键词引擎，不是语义：`fleet/judge.js` 默认走确定性关键词匹配。不得写「判官能理解语义」。
- 治理引擎有实现、有测试，但运行时只强制判官 `edit: deny`：权限/预算函数在 `fleet/registry.js` / `fleet/budget.js`，`src/` 里无运行时调用者。不得写「治理已在运行时生效」。
