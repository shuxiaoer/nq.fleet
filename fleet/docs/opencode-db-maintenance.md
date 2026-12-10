# opencode.db 膨胀 — 深度分析、清理执行与定期维护方案

## 根因（证据）
- opencode 用单机 SQLite `~/.local/share/opencode/opencode.db` 存 session/event/part/message。
- 膨胀到 **84 GiB**：event 表 1,775,379 行（主因）、part 506,710、message 120,996、session 902。
- 膨胀源：902 个历史 session 累积（跨 8 月-12 月），少数重 session 单个达 5 万+ event。
- 触发器：每轮钩子注入（nq.fleet delegation table 每轮注入系统提示）+ 大量工具输出 → event/part 暴涨。
- 后果：DB 写满 → 创建子 agent session 失败（`Failed to create session`）→ 派发全挂、session 读不到。

## 本次清理（已执行，CTO 决策）
1. 全量备份不可行（84 GB 拷贝 >10 分钟超时）→ 改为：只导出要删的 session 清单作回滚参考（prune-list.tsv）。
2. 关键发现：`opencode db "<sql>"` 单条模式**不提交写**（changes()=0，删了又回来）——不可靠。
3. 可靠路径：**直接 sqlite3**（WAL 模式允许单写者，`PRAGMA busy_timeout` 等锁）。显式删子表 part→message→event→session（FK 级联未生效，必须手动删子表）。
4. 删 25 个最重的死 session（pre-12-10，排除 live）：event 1,775,379→1,244,933（-530k）、session 902→877、message→83,932。
5. freelist 释放 7,818,064 页（≈30 GiB 可复用空间）→ DB 立即恢复可写 → **派发已验证恢复**（explore probe 21s 成功）。
6. 保留验证：今天 21 个 session 全在；live 会话 ses_da7ad47d9ffe 健康；本会话 ses_16c4 从未入库（DB 满时建的临时会话，不在 DB，未被波及）。

## 未完成（需停 opencode，非功能必需）
- VACUUM 未跑：需独占锁，opencode 进程在跑 → 超时（exit 124）。文件仍 84 GB（freelist），但 30 GiB 可复用空间已让 DB 恢复功能。
- 离线 VACUUM（停 opencode 后）可把 84 GB 压到实际数据大小。这是维护优化，非必需。

## 定期维护方案（防再膨胀）
### 监控
- 阈值：`du -h opencode.db` > 5 GB 触发清理。
- 或 event 表 count > 500,000 触发。

### 清理（定期，如每周）
```bash
DB="$HOME/.local/share/opencode/opencode.db"
# 删 30 天前的旧 session（保留最近），显式子表 + busy_timeout
sqlite3 "$DB" "PRAGMA busy_timeout=60000;
DELETE FROM part WHERE session_id IN (SELECT id FROM session WHERE time_created < (strftime('%s','now')-2592000)*1000);
DELETE FROM message WHERE session_id IN (SELECT id FROM session WHERE time_created < (strftime('%s','now')-2592000)*1000);
DELETE FROM event WHERE aggregate_id IN (SELECT id FROM session WHERE time_created < (strftime('%s','now')-2592000)*1000);
DELETE FROM session WHERE time_created < (strftime('%s','now')-2592000)*1000;"
# 然后停 opencode 跑 VACUUM 回收空间
```

### 对 nq.fleet 推广的意义
- nq.fleet 每轮注入 delegation table + 大量工具调用，会**加速** event 膨胀。
- 推广前必修清单应加一条：**长期运行 opencode.db 会膨胀，提示开发者定期 prune（删旧 session + VACUUM）**。这是真实运维坑，不提示会让开发者试用几天后遇到同样的派发失败。

## 结论
- 根因：单机 SQLite 存储膨胀（非 nq.fleet 代码 bug，但 nq.fleet 加速）。
- 本次：prune 已恢复功能（派发可用），VACUUM 待离线维护。
- 定期：阈值监控 + 删旧 session + 离线 VACUUM。
