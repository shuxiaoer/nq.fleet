#!/usr/bin/env node
/**
 * nq.fleet CMO daily driver — 每日公众号发布提醒 + 改进建议（零 LLM，规则驱动）。
 *
 * Program 唯一真源: fleet/docs/ops/cmo-program.md（§二 进度 / §三 日历 / §四 数据 / §五 规则）。
 * 本脚本由 launchd 每天触发：读真源 → 算“今天该发哪篇、什么动作” → 按数据给改进建议
 * → 默认打印，--push 推飞书（FEISHU_WEBHOOK_URL）。不可逆动作（发表）永远留人工。
 *
 * 用法:
 *   node scripts/cmo-daily.mjs                      # 打印今日任务+建议（不发飞书）
 *   node scripts/cmo-daily.mjs --date 2026-12-14    # 指定日期（补跑/测试）
 *   node scripts/cmo-daily.mjs --push               # 推飞书
 *   CMO_DRY_RUN=1 node scripts/cmo-daily.mjs --push # 演练推送（构造 payload 但不真发）
 *
 * 环境: FEISHU_WEBHOOK_URL（推送目标）· FEISHU_AT_OPEN_ID / FEISHU_AT_NAME / FEISHU_AT_ALL（@ 谁）
 */
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// @ 提及渲染（原 fleet/report.js，已随 merge-watch 移到 CLI；此处保留本地副本，
// cmo-daily 是独立脚本，不跨语言依赖一个纯字符串 helper）。
function xmlEscape(s) {
  return String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]));
}
function mergeAtText(openIds, name, atAll = false) {
  let tags = "";
  if (atAll) tags += '<at user_id="all">所有人</at>';
  if (Array.isArray(openIds) && openIds.length) {
    const safe = xmlEscape(name);
    for (const oid of openIds) tags += `<at user_id="${xmlEscape(oid)}">${safe}</at>`;
  }
  return tags ? tags + "\n" : "";
}
function mergeAtParams(env = process.env) {
  const mobiles = String(env.FEISHU_AT_MOBILES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const atAll = ["1", "true", "yes", "on"].includes(String(env.FEISHU_AT_ALL ?? "").trim().toLowerCase());
  const openIds = String(env.FEISHU_AT_OPEN_ID ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const name = String(env.FEISHU_AT_NAME ?? "").trim() || "你";
  return { mobiles, atAll, openIds, name };
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PROGRAM = join(ROOT, "fleet/docs/ops/cmo-program.md");
const SERIES = join(ROOT, "fleet/docs/ops/series-architecture.md");
const ARTICLE_DIR = join(ROOT, "fleet/docs/公众号");

// Load .env (gitignored) so FEISHU_WEBHOOK_URL / FEISHU_AT_* work under launchd
// (which does not source a shell profile) and on manual --push without sourcing.
// Real environment variables take precedence over .env values.
function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const [, key, val] = m;
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnvFile(join(ROOT, ".env"));

const argv = process.argv.slice(2);
const hasFlag = (f) => argv.includes(f);
const argValue = (f) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : null;
};
const PUSH = hasFlag("--push");
const DATE_ARG = argValue("--date");
const DRY = ["1", "true", "yes", "on"].includes(String(process.env.CMO_DRY_RUN ?? "").trim().toLowerCase());

// ------------------------------------------------------------------ date (Asia/Shanghai)
function shanghaiDate(d = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// ------------------------------------------------------------------ markdown table parser
function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}
function isSeparator(line) {
  return /^\s*\|[\s:|-]+\|\s*$/.test(line);
}
function parseTables(text) {
  const lines = text.split("\n");
  const tables = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*\|/.test(lines[i])) continue;
    const header = splitRow(lines[i]);
    if (i + 1 >= lines.length || !isSeparator(lines[i + 1])) continue;
    const rows = [];
    let j = i + 2;
    for (; j < lines.length && /^\s*\|/.test(lines[j]); j++) {
      const cells = splitRow(lines[j]);
      if (cells.length !== header.length) break;
      rows.push(cells);
    }
    tables.push({ header, rows });
    i = j - 1;
  }
  return tables;
}
function findTable(tables, needles) {
  return tables.find((t) => needles.every((n) => t.header.some((c) => c.includes(n))));
}
const colIdx = (header, name) => header.findIndex((c) => c.includes(name));
const digits = (s) => String(s ?? "").replace(/[^\d]/g, "");

// ------------------------------------------------------------------ helpers
function resolveArticle(n) {
  const num = digits(n);
  if (!num || !existsSync(ARTICLE_DIR)) return null;
  const re = new RegExp(`^G${num}-.*\\.md$`);
  const files = readdirSync(ARTICLE_DIR).filter((f) => re.test(f)).sort();
  return files.length ? `fleet/docs/公众号/${files[0]}` : null;
}

function num(cell) {
  const m = String(cell ?? "")
    .replace(/%/g, "")
    .match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

// series-architecture enrichment (论点/钩子/长度) for the "write" suggestion
function archFor(n) {
  if (!existsSync(SERIES)) return null;
  const t = findTable(parseTables(readFileSync(SERIES, "utf8")), ["一句话论点"]);
  if (!t) return null;
  const nIdx = colIdx(t.header, "#");
  const cells = t.rows.find((r) => digits(r[nIdx]) === digits(n));
  return cells ? { header: t.header, cells } : null;
}

// ------------------------------------------------------------------ Feishu push
async function maybePush(body) {
  if (!PUSH) return;
  const webhook = process.env.FEISHU_WEBHOOK_URL || "";
  const { openIds, name, atAll } = mergeAtParams(process.env);
  const at = mergeAtText(openIds, name, atAll);
  const payload = { msg_type: "text", content: { text: at + body } };

  // Once-per-day dedup: the launchd agent fires hourly (09–21); without this the
  // same daily reminder would push up to 13x/day. CMO_PUSH_EVERY_HOUR=1 disables.
  const everyHour = ["1", "true", "yes", "on"].includes(
    String(process.env.CMO_PUSH_EVERY_HOUR ?? "").trim().toLowerCase(),
  );
  const markerPath = process.env.CMO_LAST_PUSH_PATH || join(ROOT, ".run/cmo-daily-last.txt");
  const today = shanghaiDate();
  if (!everyHour) {
    let last = "";
    try {
      last = readFileSync(markerPath, "utf8").trim();
    } catch {
      /* no marker yet */
    }
    if (last === today) {
      console.log(`feishu: already pushed today (${today}), skip — set CMO_PUSH_EVERY_HOUR=1 to force every firing`);
      return;
    }
  }

  if (!webhook) {
    console.error("FEISHU_WEBHOOK_URL not set; not pushed");
    process.exitCode = 2;
    return;
  }
  if (DRY) {
    console.log("\n--- DRY RUN push (not sent) ---\n" + JSON.stringify(payload, null, 2));
    return;
  }
  try {
    const resp = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    const code = data.code ?? data.StatusCode;
    const ok = resp.status === 200 && (code == null || code === 0);
    console.log(`feishu HTTP ${resp.status} code=${code ?? "?"}`);
    if (ok) {
      // mark today as pushed only on a real successful send (dry-run never writes)
      try {
        mkdirSync(dirname(markerPath), { recursive: true });
        writeFileSync(markerPath, today + "\n", "utf8");
      } catch {
        /* non-fatal: worst case re-push next firing */
      }
    } else {
      process.exitCode = 1;
    }
  } catch (e) {
    console.error(`feishu push failed: ${String(e).slice(0, 200)}`);
    process.exitCode = 1;
  }
}

// ------------------------------------------------------------------ main
async function main() {
  const targetDate = DATE_ARG || shanghaiDate();
  if (DATE_ARG && !/^\d{4}-\d{2}-\d{2}$/.test(DATE_ARG)) {
    console.error(`--date must be YYYY-MM-DD, got: ${DATE_ARG}`);
    process.exit(2);
  }

  const progText = readFileSync(PROGRAM, "utf8");
  const tables = parseTables(progText);
  const cal = findTable(tables, ["Day", "日期"]);
  const data = findTable(tables, ["曝光", "阅读"]);
  if (!cal) {
    console.error("calendar table (§三) not found in cmo-program.md");
    process.exit(1);
  }

  const cDate = colIdx(cal.header, "日期");
  const cDay = colIdx(cal.header, "Day");
  const cSeries = colIdx(cal.header, "系列#");
  const cChannel = colIdx(cal.header, "渠道");
  const cAction = colIdx(cal.header, "动作");
  const cStatus = colIdx(cal.header, "状态");

  // pick row: exact date match, else first upcoming, else null
  let row = cal.rows.find((r) => r[cDate] === targetDate);
  let rowKind = "exact";
  if (!row) {
    const upcoming = cal.rows
      .filter((r) => r[cDate] > targetDate)
      .sort((a, b) => (a[cDate] < b[cDate] ? -1 : 1));
    if (upcoming.length) {
      row = upcoming[0];
      rowKind = "next";
    }
  }

  const lines = [];
  if (!row) {
    const dates = cal.rows.map((r) => r[cDate]).sort();
    lines.push(`【CMO 每日提醒 · ${targetDate}】`);
    lines.push(`发布日历已排满（Day1=${dates[0]} → Day9=${dates[dates.length - 1]}）。`);
    lines.push(`后续：可排 G10（一个AI写作角色凭什么分五种人设，已写+HTML 就绪）或开新系列。`);
    const text = lines.join("\n");
    console.log(text);
    await maybePush(text);
    return;
  }

  const n = digits(row[cSeries]);
  const action = row[cAction] ?? "";
  const status = row[cStatus] ?? "";
  const channel = row[cChannel] ?? "";
  const article = resolveArticle(n);
  const draftCmd = article ? `node scripts/wechat-publish.mjs --article "${article}" --draft` : null;
  const htmlCmd = article ? `node scripts/wechat-publish.mjs --article "${article}" --html` : null;
  const done = /已发表/.test(action) && !/→\s*人工发表/.test(action);

  lines.push(`【CMO 每日提醒 · ${targetDate}】`);
  if (rowKind === "next") lines.push(`（今日无日历行，顺延到下一个：Day ${row[cDay]} · ${row[cDate]}）`);
  lines.push(`今日：Day ${row[cDay]} · 系列 ${n} · ${channel} · 动作: ${action} · 状态: ${status}`);

  const task = [];
  if (done) {
    task.push(`第 ${n} 篇已发表。确认后台状态；把原文链接回填到文件头（> 原文链接: <url>）。`);
  } else {
    if (/写/.test(action) || /未写/.test(status)) {
      const a = archFor(n);
      let t = `写第 ${n} 篇${article ? `（${article}）` : "（未找到 md，见 series-architecture）"}。`;
      if (a) {
        const get = (name) => a.cells[colIdx(a.header, name)] ?? "";
        t += ` 论点：${get("一句话论点")} · 钩子：${get("钩子")} · 目标长度：${get("目标长度")}。`;
      }
      task.push(t);
    }
    if (/推/.test(action) || /待推/.test(status)) {
      task.push(`推第 ${n} 篇到公众号草稿箱：${draftCmd || "(未找到 md 文件)"}`);
    }
    if (/发表/.test(action)) {
      task.push(`发表第 ${n} 篇：登录 mp.weixin.qq.com → 草稿箱 → 点发表（人工，不可逆）。`);
    }
    if (!task.length) task.push(`今日动作：${action || status}`);
  }
  lines.push("任务：");
  for (const t of task) lines.push(`  - ${t}`);
  if (htmlCmd && !done) lines.push(`  - 备用 HTML（--draft 不可用时的兜底）：${htmlCmd}`);

  // improvement rules (§五)
  const suggestions = [];
  if (data) {
    const dSeries = colIdx(data.header, "系列#");
    const dRead = colIdx(data.header, "读完率");
    const dShare = colIdx(data.header, "分享");
    const dFollow = colIdx(data.header, "读后关注");
    const rowsSorted = [...data.rows].sort((a, b) => digits(a[dSeries]) - digits(b[dSeries]));
    const idx = rowsSorted.findIndex((r) => digits(r[dSeries]) === n);
    const cur = idx >= 0 ? rowsSorted[idx] : null;
    const prev = idx > 0 ? rowsSorted[idx - 1] : null;
    if (cur) {
      const read = num(cur[dRead]);
      const share = num(cur[dShare]);
      const follow = num(cur[dFollow]);
      if (read != null && read < 30) {
        suggestions.push(`第 ${n} 篇读完率 ${read}%，低于基线。下一篇缩短到 2000 字以内，开头 100 字内给痛点+结论。`);
      }
      if (share != null && share < 3) {
        suggestions.push(`第 ${n} 篇分享率 ${share}%。下一篇加一个可复制的命令/表格，让读者想收藏。`);
      }
      if (follow != null && follow < 1) {
        suggestions.push(
          `第 ${n} 篇读后关注 ${follow}%。下一篇结尾加一句签名：「我是寕缺01，nq.fleet 开源者，仓库 github.com/shuxiaoer/nq.fleet」。`,
        );
      }
      const prevRead = prev ? num(prev[dRead]) : null;
      if (read != null && prevRead != null && read < 40 && prevRead < 40) {
        suggestions.push(
          `连续 2 篇读完率低于 40% 合格线（第 ${digits(prev[dSeries])} ${prevRead}% → 第 ${n} ${read}%）。检查：标题是否带版本号/具体对象？开头是否第一人称？是否带表格？`,
        );
      }
    }
  }
  if (suggestions.length) {
    lines.push("改进建议：");
    for (const s of suggestions) lines.push(`  - ${s}`);
  } else {
    lines.push("改进建议：数据待回填（发表后 24h 填 §四 表），暂无触发项。");
  }

  const text = lines.join("\n");
  console.log(text);
  await maybePush(text);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`[cmo-daily] failed: ${String(err).slice(0, 300)}`);
    process.exit(1);
  });
}
