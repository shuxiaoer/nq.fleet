// Fleet merge-watch sentinel — 15 分钟确定性健康检查（零 LLM），nq.fleet 端口。
//
// 语义移植自 ontonexus scripts/fleet_sentinel.py：在原有健康检查之外，新增
// merge_watch 一节（report.js 的 collect + mergeWatch.js 的退避/销账/推送）。
// 由 launchd / 外部调度每 15 分钟触发一次；输出 sentinel.json + heartbeat。
//
// 用法:
//   node scripts/fleet_sentinel.mjs            # 跑一轮，打印检查项
//   MERGE_WATCH_DRY_RUN=1 node ...            # 只演练推送（不真发飞书）
//
// 环境: FEISHU_WEBHOOK_URL / FEISHU_AT_OPEN_ID / FEISHU_AT_NAME / FEISHU_AT_ALL
//       ONX_FLEET_ROOT (默认 cwd，指向要扫描的 gh 仓库目录)
//       ONX_FLEET_ROOTS (逗号分隔，多仓扫描；缺省回退 ONX_FLEET_ROOT)

import { mkdirSync, writeFileSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ghAutoPrCount, runMergeWatch } from "../fleet/mergeWatch.js";

const MAX_BACKLOG = 2;

function outDir() {
  return join(process.env.HOME ?? ".", ".ontonexus-auto");
}

function sentinelRoots() {
  const list = String(process.env.ONX_FLEET_ROOTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : [process.env.ONX_FLEET_ROOT ?? "."];
}

export async function runSentinel({ root = process.env.ONX_FLEET_ROOT ?? ".", roots = null, env = process.env, nowSec, ackPath, collectImpl, fetchFn } = {}) {
  const targets = Array.isArray(roots) && roots.length ? roots : [root];
  const checks = [];

  const backlog = ghAutoPrCount(targets[0]);
  checks.push({
    name: "auto_backlog",
    status: backlog == null ? "UNKNOWN" : backlog > MAX_BACKLOG ? "ALERT" : "OK",
    detail: backlog == null ? "gh unavailable" : `${backlog} open auto/* PRs (max ${MAX_BACKLOG})`,
  });

  const merge = await runMergeWatch({ roots: targets, env, nowSec, ackPath, collectImpl, fetchFn });
  checks.push({ name: "merge_watch", status: merge.status, detail: merge.detail });

  const alerts = checks.filter((c) => c.status === "ALERT" || c.status === "UNKNOWN");
  return { checks, alerts: alerts.length, alerting: alerts.length > 0 };
}

function main() {
  const dir = outDir();
  mkdirSync(dir, { recursive: true });
  // 日志自轮转：>1MB 时截断（保留最近 200 行），避免多年运行撑满磁盘。
  try {
    const log = join(dir, "nq-merge-watch.log");
    const st = statSync(log);
    if (st.size > 1_000_000) {
      const lines = readFileSync(log, "utf8").split("\n").slice(-200);
      writeFileSync(log, lines.join("\n") + "\n", "utf8");
    }
  } catch {
    // log 不存在则跳过
  }
  const dry = ["1", "true", "yes", "on"].includes(String(process.env.MERGE_WATCH_DRY_RUN ?? "").trim().toLowerCase());
  runSentinel({ roots: sentinelRoots(), env: { ...process.env, FEISHU_WEBHOOK_URL: dry ? "" : process.env.FEISHU_WEBHOOK_URL } })
    .then((payload) => {
      // dry-run 时仍走推送构造但不发（runMergeWatch 内 webhook 空 -> 记 reason）。
      const at = new Date().toISOString();
      writeFileSync(join(dir, "sentinel.json"), JSON.stringify({ at, ...payload }, null, 2) + "\n", "utf8");
      writeFileSync(join(dir, "sentinel.heartbeat"), at + "\n", "utf8");
      console.log(`[sentinel] ${at} alerts=${payload.alerts}`);
      for (const c of payload.checks) console.log(`  ${c.status.padEnd(8)} ${c.name}: ${c.detail}`);
      process.exit(payload.alerting ? 1 : 0);
    })
    .catch((exc) => {
      console.error(`[sentinel] failed: ${String(exc).slice(0, 200)}`);
      process.exit(1);
    });
}

if (import.meta.url === `file://${process.argv[1]}`) main();
