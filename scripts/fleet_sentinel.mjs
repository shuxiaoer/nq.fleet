// Fleet merge-watch sentinel — 15 分钟确定性健康检查（零 LLM），nq.fleet 端口。
//
// 语义移植自 ontonexus scripts/fleet_sentinel.py：在原有健康检查之外，新增
// merge_watch 一节（仓库机械已移到 CLI：merge-watch / auto-backlog）。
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
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const ENV_PATH = join(ROOT, ".env");
// launchd jobs start with a minimal environment and nothing sources .env, so the
// Feishu keys can go missing -> push reports "FEISHU_WEBHOOK_URL unset". Load the
// repo .env here (merge, never override an already-set value) so the sentinel is
// self-sufficient no matter how it is launched.
function loadDotEnv(path) {
  let text;
  try { text = readFileSync(path, "utf8"); } catch { return; }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const eq = line.indexOf("=");
    const key = line.slice(0, eq).trim();
    if (!key) continue;
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadDotEnv(ENV_PATH);
const CLI = join(ROOT, "tools", "nq.fleetcli", "nq.fleetcli.py");

const MAX_BACKLOG = 2;

// 仓库机械（gh 扫描 / 台账 / 推送）已移到 CLI（fleet=brain, CLI=hands）。哨兵只做
// 调度 + 心跳，具体检查 spawn 本 CLI 复用同一实现。依次试已安装调度器，再回退 python。
function cliJson(args, extraEnv = {}) {
  const env = { ...process.env, NF_QUIET: "1", ...extraEnv };
  for (const cmd of ["nq.fleetcli", "nf"]) {
    const proc = spawnSync(cmd, [...args], { encoding: "utf8", timeout: 30000, env });
    if (proc.error || proc.status !== 0) continue;
    try {
      const data = JSON.parse(proc.stdout);
      if (data && typeof data === "object") return data;
    } catch {
      // fall through
    }
  }
  const proc = spawnSync("python3", [CLI, ...args], { encoding: "utf8", timeout: 30000, env });
  if (proc.error || proc.status !== 0) return null;
  try {
    return JSON.parse(proc.stdout);
  } catch {
    return null;
  }
}

function outDir() {
  return join(process.env.HOME ?? ".", ".ontonexus-auto");
}

function sentinelRoots() {
  const list = String(process.env.ONX_FLEET_ROOTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length) return list;
  if (process.env.ONX_FLEET_ROOT) return [process.env.ONX_FLEET_ROOT];
  // No explicit roots: let the CLI resolve the whole workspace from NF_CONFIG.
  return [];
}

export async function runSentinel({ root = process.env.ONX_FLEET_ROOT ?? ".", roots = null, env = process.env, nowSec, ackPath, collectImpl, fetchFn } = {}) {
  const explicit = roots !== null && roots !== undefined ? roots : sentinelRoots();
  const targets = Array.isArray(explicit) && explicit.length ? explicit : [];
  const baseEnv = { ...env };
  if (targets.length) baseEnv.NF_ROOTS = targets.join(",");
  const checks = [];

  const backlogRes = cliJson(["auto-backlog", "--json"], baseEnv);
  const backlog = backlogRes && backlogRes.ok ? backlogRes.backlog : null;
  checks.push({
    name: "auto_backlog",
    status: backlog == null ? "UNKNOWN" : backlog > MAX_BACKLOG ? "ALERT" : "OK",
    detail: backlog == null ? "gh unavailable" : `${backlog} open auto/* PRs (max ${MAX_BACKLOG})`,
  });

  const mergeEnv = { ...baseEnv };
  if (ackPath) mergeEnv.MERGE_ACK_PATH = ackPath;
  const mergeRes = cliJson(["merge-watch", "--once", "--json"], mergeEnv);
  const merge = mergeRes || { status: "UNKNOWN", detail: "cli unavailable" };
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
  // Re-load .env immediately before dispatch: launchd gives the tick a bare env,
  // and FEISHU keys can otherwise be missing by the time push_merge_card runs.
  loadDotEnv(ENV_PATH);
  if (!process.env.FEISHU_WEBHOOK_URL) {
    console.error(`[sentinel] FEISHU_WEBHOOK_URL still unset after loadDotEnv(${ENV_PATH}); skip push this tick`);
  }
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
