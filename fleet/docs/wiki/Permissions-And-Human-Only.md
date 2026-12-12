# Permissions And Human-Only Actions

> 回答：怎么让 AI 不能乱 merge？权限位怎么设计？
> 署名: 墨客（fleet-moke）· 事实真源: fleet/registry.js / fleet/fleet.yaml / fleet/scope.js
> 同源组: S5
> 事实基线：本页机制可回溯 `fleet/registry.js`（权限校验）、`fleet/fleet.yaml`（权限位声明）、`fleet/scope.js`（自治等级）。源码改了本页跟着改。

## 一句话

AI 不能 merge。不是"请不要 merge"，是"merge 这个动作，AI 碰都不许碰"。五个权限位写死在注册表里，九个人类专属动作硬编码在函数里，约束面只读。

## 权限位：五个布尔值

每个角色有五个权限位：can_open_pr、can_merge、can_publish、can_write_prod_data、can_edit_constraint_plane。

角色加载时，注册表读权限申请，跟自治上限对一遍，对不上就拒绝加载。判官的权限位最严：can_merge=false、can_publish=false、can_write_prod_data=false、can_edit_constraint_plane=false——它只能读和报告。

## 人类专属：九个动作

合并主分支、对外发布、部署生产、删数据、迁移数据、轮换密钥、加预算、改保护清单、发版——九个动作一律返回"人类专属"。AI 可以提议、可以准备、可以检查，但最后那一下，必须人来按。

## 约束面只读

"约束面"是定义规则的配置文件本身（`fleet/fleet.yaml`、`fleet/registry.js`、`fleet/budget.js`）。如果 AI 能改约束面，它就能把"我不能 merge"改成"我可以 merge"。所以约束面必须只读：任何角色申请 can_edit_constraint_plane，整个注册表失效。

## 诚实边界

- 当前运行时真正强制执行的只有判官不能改文件这一条。
- 其余权限位和预算上限以提示文本形式送到角色手里，还没全部接进运行时。
- 不得写「治理已在运行时生效」。
