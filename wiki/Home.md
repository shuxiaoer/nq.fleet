# nq.fleet Wiki

> AI 舰队治理插件 for opencode。10 个外星角色，60 个技能，22 本 playbook，一个调度器。

## 快速导航

| 页面 | 内容 |
|---|---|
| [Luban](./Luban) | 鲁班（fleet-luban）角色人设 v2 — Git/PR 自主闭环 |
| [Architecture](./Architecture) | 三系统融合架构深度解析 |
| [Four-Layer-Fusion](./Four-Layer-Fusion) | 四层融合架构设计：oh-my-opencode × 野心 × Fleet × Pstack — 每层设计 + 深度融合机制 + 长任务实例 + 设计决策权衡 |
| [Fleet-Persona-Dispatch](./Fleet-Persona-Dispatch) | Fleet 人设设计 + 长任务派发（OntoLoom OS 实战） |
| [Ambition-Framework](./Ambition-Framework) | 有野心地使用 AI：Altitude/Depth/Range 决策框架 + 三级升阶阶梯 + per-role 指引 + 内联四问 + 判官设计边界 |
| [Community-Strategy](./Community-Strategy) | 社区影响力策略和 90 天执行计划 |
| [AI编队Dispatch错误案例](./AI编队Dispatch错误案例) | category vs subagent_type 派发案例与修复 |
| [Configuration-Principles](./Configuration-Principles) | 免费模型（pangu）vs 付费（go）两种配置档案原理 |
| [Model-Config-Optimization](./Model-Config-Optimization) | 模型配置优化案例（2026-12-16）：实测诊断、六条原则、改动内容、监控脚本 |
| [Free-First-Model-Config](./Free-First-Model-Config) | 方案：free-first-model-config — 免费优先的模型配置七步法，可复用于任何有免费来源的舰队 |
| [Case-Study-CMO-Long-Task](./Case-Study-CMO-Long-Task) | 案例：用 nq.fleet 派发 AI 编队跑 CMO 长任务（活案例 + 诚实边界） |
| [Multi-Repo-Workspace](./Multi-Repo-Workspace) | 多仓工作区基础方案（nq.fleetcli）：一个 terminal 管多个仓库，写保护 + 不可逆护栏 |

## 项目链接

- **GitHub**: https://github.com/shuxiaoer/nq.fleet
- **Feature Tree (GitHub Project)**: https://github.com/orgs/shuxiaoer/projects/5
- **README (EN)**: [README.md](../blob/main/README.md)
- **README (中文)**: [README.zh.md](../blob/main/README.zh.md)
- **CONTRIBUTING**: [CONTRIBUTING.md](../blob/main/CONTRIBUTING.md)

## Fleet 角色速查

| Agent | 人设 | 专长 |
|---|---|---|
| `fleet-xiaomantou` | 小馒头 | 全栈交付 |
| `fleet-ningque` | 寕缺（CTO） | 技术架构 |
| `fleet-tingtingyuli` | 亭亭玉立 | 前端设计 |
| `fleet-zhuomuniao` | 啄木鸟 | 仓库治理 |
| `fleet-luban` | 鲁班 | 工程实现 + Git/PR 闭环 |
| `fleet-moke` | 墨客 | SDD/文档 |
| `fleet-huashi` | 画师 | React 开发 |
| `fleet-suanpan` | 算盘 | 需求闸 |
| `fleet-maotouying` | 猫头鹰 | 工程洞察（只读） |
| `fleet-panguan` | 判官 | 独立裁决（只读） |

## 三系统架构

```
┌─ oh-my-openagent（框架层）──────────────────────────┐
│  Sisyphus 调度器 + task 工具 + category 系统        │
└───────────────────────┬──────────────────────────────┘
                        │ Fleet delegation table 注入
                        ▼
┌─ nq.fleet Fleet（治理层）───────────────────────────┐
│  10 角色注册表 + L0-L3 权限 + 预算 + 判官 + 账本   │
└───────────────────────┬──────────────────────────────┘
                        │ skill 工具加载
                        ▼
┌─ pstack（能力层）──────────────────────────────────┐
│  60 skills + 22 playbooks + poteto-agent          │
└────────────────────────────────────────────────────┘
```

## 许可证

MIT。Copyright (c) 2026 Lauren Tan（pstack 上游）+ nq.fleet contributors。
