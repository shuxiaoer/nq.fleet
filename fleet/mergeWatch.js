// Fleet merge-watch runner — 把"待你合并"推送升级为可追踪、退避、销账的循环。
//
// 语义移植自 ontonexus Python 的 fleet_report.merge_watch + fleet_sentinel._merge_watch：
//   - collectMergeNeeded（report.js）挑出 BLOCKED/READY 的开放 PR
//   - ack 台账（.fleet/merge-ack.json）：last_notified 用 epoch，last_mergeable 供 sticky
//   - 退避：新 PR 立即推；未合并的 <1h 每 15 分钟、≥1h 每小时重推
//   - 升级：READY→BLOCKED（新出现冲突）立即重推，绕过退避
//   - 合并/关闭后自动销账（不在下一轮 needed 里即被剪除）
//
// @mention：自定义机器人只认 text 内 at 标签（open_id 指定人 / user_id="all" @所有人）；
// 手机号 atMobiles / isAtAll 字段对自定义机器人无效，仅遗留 best-effort。

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { collectMergeNeeded, mergeAtText, mergeAtParams } from "./report.js";
import { fetchPRDetail, explainPR, buildMergeCard } from "./prExplain.js";

const BACKOFF_FRESH = 900; // <1h 等待：每 15 分钟提醒一次
const BACKOFF_STALE = 3600; // ≥1h 等待：每小时提醒一次

export function mergeAckPath() {
  // 台账默认放仓库外（~/.ontonexus-auto），与 ontonexus Python 哨兵共用同一份，
  // 避免 in-repo .fleet/ 运行时目录被误提交，也避免两个哨兵各持台账导致双推。
  // 与 root（gh 扫描的仓库目录）无关；测试隔离用 MERGE_ACK_PATH 指向临时文件。
  const override = process.env.MERGE_ACK_PATH;
  if (override) return override;
  const home = process.env.HOME ?? ".";
  return join(home, ".ontonexus-auto", "merge-ack.json");
}

export function loadMergeAck(path) {
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    if (!data || typeof data !== "object" || !data.prs || typeof data.prs !== "object") {
      return { prs: {} };
    }
    return data;
  } catch {
    return { prs: {} };
  }
}

export function saveMergeAck(path, data) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(data, null, 2) + "\n", "utf8");
  } catch {
    // 台账写失败非致命（下一轮重推，保守不丢提醒）
  }
}

export function toEpoch(value) {
  if (value == null) return 0.0;
  if (typeof value === "number") return value;
  const ts = Date.parse(String(value).replace("Z", "+00:00"));
  return Number.isFinite(ts) ? ts / 1000 : 0.0;
}

// 决定本轮要推哪些 PR（纯函数，便于测试）。
// trustworthy=false（gh 不可用）时**不剪除台账**——避免 gh 抖动把待合并 PR 静默丢跟踪。
export function planMergePush(needed, ledger, nowSec, trustworthy = true) {
  const prs = {};
  const live = new Set(needed.map((p) => String(p.number)));
  // 仅当本轮 gh 结果可信时才剪除已合并/关闭的条目（自动销账）；gh 抖动则保留。
  if (trustworthy) {
    for (const [num, entry] of Object.entries(ledger.prs ?? {})) {
      if (live.has(num)) prs[num] = entry;
    }
  } else {
    for (const [num, entry] of Object.entries(ledger.prs ?? {})) {
      prs[num] = entry;
    }
  }
  const pushed = [];
  for (const pr of needed) {
    const num = String(pr.number);
    const entry = prs[num];
    const ageH = Number(pr.age_hours ?? 0);
    const last = entry ? toEpoch(entry.last_notified) : 0.0;
    const prevPriority = entry?.priority ?? null;
    const escalated = Boolean(entry) && prevPriority === "READY" && pr.priority === "BLOCKED";
    let backoff;
    if (!entry) backoff = 0.0;
    else if (escalated) backoff = 0.0;
    else if (ageH < 1) backoff = BACKOFF_FRESH;
    else backoff = BACKOFF_STALE;
    if (entry && nowSec - last < backoff) continue;
    prs[num] = {
      first_seen: entry?.first_seen ?? new Date(nowSec * 1000).toISOString(),
      last_notified: nowSec,
      reminded: (entry?.reminded ?? 0) + (entry ? 1 : 0),
      priority: pr.priority,
      last_mergeable: pr.mergeable,
    };
    pushed.push(num);
  }
  return { prs, pushed };
}

// 飞书自定义机器人文本推送（@mention 走 text 内 at 标签）。
export async function pushMergeNeeded(text, { webhook, fetchFn = fetch, dryRun = false } = {}) {
  if (!webhook) return { ok: false, reason: "FEISHU_WEBHOOK_URL unset" };
  const payload = { msg_type: "text", content: { text } };
  if (dryRun) return { ok: true, dryRun: true, payload };
  try {
    const resp = await fetchFn(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    const code = data.code ?? data.StatusCode;
    if (code != null && code !== 0) return { ok: false, reason: `feishu code=${code}` };
    return { ok: true, response: data };
  } catch (exc) {
    return { ok: false, reason: String(exc).slice(0, 200) };
  }
}

// 飞书自定义机器人交互卡片推送（msg_type: "interactive"）。
export async function pushMergeCard(card, { webhook, fetchFn = fetch, dryRun = false } = {}) {
  if (!webhook) return { ok: false, reason: "FEISHU_WEBHOOK_URL unset" };
  const payload = { msg_type: "interactive", card };
  if (dryRun) return { ok: true, dryRun: true, payload };
  try {
    const resp = await fetchFn(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    const code = data.code ?? data.StatusCode;
    if (code != null && code !== 0) return { ok: false, reason: `feishu code=${code}` };
    return { ok: true, response: data };
  } catch (exc) {
    return { ok: false, reason: String(exc).slice(0, 200) };
  }
}

// 一轮 merge-watch：收集 → 计划 → 推送 → 落台账。返回可打印摘要。
export async function runMergeWatch({
  root = ".",
  roots = null,
  env = process.env,
  fetchFn = fetch,
  dryRun = false,
  nowSec = Math.floor(Date.now() / 1000),
  collectImpl = collectMergeNeeded,
  detailImpl = fetchPRDetail,
  ackPath = mergeAckPath(),
} = {}) {
  const ledger = loadMergeAck(ackPath);
  const sticky = {};
  for (const [num, entry] of Object.entries(ledger.prs ?? {})) {
    if (entry?.last_mergeable) sticky[num] = String(entry.last_mergeable);
  }
  const targets = Array.isArray(roots) && roots.length ? roots : [root];
  const { prs: needed, ok } = await collectImpl({ repos: targets, sticky });
  const { prs, pushed } = planMergePush(needed, ledger, nowSec, ok);

  if (!needed.length) {
    saveMergeAck(ackPath, { prs });
    return { status: "OK", detail: "all clear", outstanding: 0, pushed: [], push_ok: null };
  }
  let detail = `${needed.length} outstanding`;
  let pushOk = null;
  let reason = "";
  if (pushed.length) {
    const { openIds, name, atAll } = mergeAtParams(env);
    const explanations = needed.map((pr) => {
      const detail = detailImpl(pr.number, { cwd: pr.repo });
      return { ...explainPR(pr, detail), priority: pr.priority };
    });
    const card = buildMergeCard(explanations);
    const atText = mergeAtText(openIds, name, atAll).trim();
    if (atText) {
      card.elements.unshift({ tag: "div", text: { tag: "lark_md", content: atText } });
    }
    const result = await pushMergeCard(card, {
      webhook: env.FEISHU_WEBHOOK_URL,
      fetchFn,
      dryRun,
    });
    pushOk = Boolean(result.ok);
    reason = String(result.reason ?? "");
    if (dryRun) {
      detail += `; dry-run would push ${pushed.length}`;
      saveMergeAck(ackPath, { prs });
    } else if (pushOk === false) {
      // 推送失败：**不推进台账**（保留旧 last_notified），下一 tick 立即重试，不干等一个退避周期。
      detail += `; pushed ${pushed.length} (push failed: ${reason}; will retry next tick)`;
      saveMergeAck(ackPath, { prs: ledger.prs ?? {} });
    } else {
      detail += `; pushed ${pushed.length} (card)`;
      saveMergeAck(ackPath, { prs });
    }
  } else {
    detail += " (next reminder after backoff)";
    saveMergeAck(ackPath, { prs });
  }
  return { status: "ALERT", detail, outstanding: needed.length, pushed, push_ok: pushOk };
}

// 供 sentinel 复用的 gh 计数（与 ontonexus _gh_auto_prs 同口径：只数 auto/*）。
export function ghAutoPrCount(repo = ".") {
  const targets = Array.isArray(repo) ? repo : [repo];
  let total = 0;
  let anyOk = false;
  for (const target of targets) {
    const proc = spawnSync("gh", ["pr", "list", "--state", "open", "--limit", "100", "--json", "headRefName"], {
      cwd: target,
      encoding: "utf8",
      timeout: 30000,
    });
    if (proc.error || proc.status !== 0) continue;
    anyOk = true;
    try {
      const prs = JSON.parse(proc.stdout ?? "[]");
      total += prs.filter((p) => String(p?.headRefName ?? "").startsWith("auto/")).length;
    } catch {
      // 0 from a repo whose stdout failed to parse
    }
  }
  return anyOk ? total : null;
}
