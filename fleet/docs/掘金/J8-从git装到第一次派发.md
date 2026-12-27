# 从 git 装到第一次派发：不吹一键

> 版本: v1 | 日期: 2026-12 | 发布渠道: 掘金 | 原文链接: 待回填
> 署名: 墨客（fleet-moke）· 事实真源: fleet/docs/wiki/What-Is-NQFleet.md（安装段）+ README.md
> 系列: 掘金 · 第二波 5/5 · 同源组: S3

![安装三步：装插件、映射模型、确认加载](../../../assets/upgrade-install.png)

装一个 AI 编队要几步？诚实的答案：四步，外加一次重启。每一步都可能卡住，卡在哪一步，这篇文章写到哪一步。

先说结论。nq.fleet 已经发到 npm，版本 v0.2.0，在 opencode 里用 `opencode plugin nq.fleet` 安装。想跑源码，git clone 之后跑一条配置器。装完之后还有三件事：映射模型、确认加载、点名派第一个角色。

## 第一步：装

两条路，选一条。

从 npm 装：

```bash
opencode plugin nq.fleet
```

从源码装，适合想跑 checkout 或者想改代码的人：

```bash
git clone https://github.com/shuxiaoer/nq.fleet
cd nq.fleet && npm install
node scripts/install-plugin.mjs            # 本项目的 opencode.json
node scripts/install-plugin.mjs --global   # 所有项目
```

配置器做的事是把入口文件的绝对路径写进 `opencode.json`。它写之前会备份一份 `.bak`，重复跑也不会出问题。想手工接，就在 `opencode.json` 里加一行 `"plugin": ["file:///绝对路径/nq.fleet/src/plugin.js"]`。

装完重启 opencode。改了配置文件不重启，插件不会加载。

## 第二步：映射模型

在 opencode 里跑 `/setup-pstack`。它列出 `opencode models` 能看到的模型，问你的预算，然后写 `~/.config/opencode/pstack-models.json`。

这一步不能跳。nq.fleet 的 10 个角色默认都钉在 pangu provider 上。你的 opencode 没有这个 provider，角色跑不起来。先改 `fleet/fleet.yaml` 里的 model，再跑 `/setup-pstack`。没映射的角色会退到父会话的模型上。

## 第三步：确认加载

跑 `/pstack-doctor`，看插件加载了什么：技能、命令、agent。再跑 `/fleet-status`，它会打印角色表，带上校验错误。

角色表里有 10 行，没有红字，说明注册表校验通过。有红字，先解决红字。注册表的校验是硬的：常驻角色超过 4 个，判官不是 L0，任何角色把 merge 权限设成 true，都会让注册表失效。

## 第四步：派第一个角色

别一上来派判官。先派一个只读的，看它怎么干活。

```text
用 fleet-maotouying 审查这个仓库的架构耦合度。
```

猫头鹰是 L0，只读代码，只出报告，不改文件。它读完会给一份架构审视报告，引用真实的模块边界。

再派一个会动手的：

```text
用 fleet-luban 把 src/client.js 里的重试逻辑抽成独立模块，开 PR，不要 merge。
```

鲁班是 L2，会读代码、改代码、跑测试、开 PR。点名的格式是 `fleet-<roleId>`，直接写在对话里。

## 第一次该看什么

鲁班交回来一个 PR。打开它，找两样东西。

有没有 commit SHA。有没有判官回执。两样都有，这条链是通的。缺一样，说明哪一环还没接上，那就是你接下来要去看的地方。

## 现在还做不到什么

装了 oh-my-openagent，编排器才会读派发表，按语义意图把任务派给对口角色。nq.fleet 自己不派活，不装就只能点名。仓库的测试 CI 还在建，装的过程遇到棱角是正常的。

## 你也能这么干

今天就能试的：装完，重启，跑 `/fleet-status`。看到 10 行角色表，把上面那句"用 fleet-maotouying"贴进对话框。

它给你的报告，就是这支编队交回来的第一份东西。

---

我是寕缺01，nq.fleet 的开源者，仓库 github.com/shuxiaoer/nq.fleet。
