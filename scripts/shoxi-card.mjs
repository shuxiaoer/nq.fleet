#!/usr/bin/env node
/**
 * nq.fleet shoxi card sender — 鞋子仓专用飞书推送（与 fleet 合并卡/CMO 日报物理隔离）。
 *
 * 目标群：鞋子群自定义机器人。环境变量走 *_SHOES 专用键，不碰共享 FEISHU_WEBHOOK_URL。
 * 脚本与仓名解耦：标题/颜色/正文全部来自 spec，仓名未定不影响使用。
 *
 * 用法:
 *   node scripts/shoxi-card.mjs --spec <file>            # 渲染卡片（不发）
 *   node scripts/shoxi-card.mjs --spec <file> --dry-run   # 打印 payload JSON（不发）
 *   node scripts/shoxi-card.mjs --spec <file> --push      # 推送到鞋子群
 *
 * spec JSON:
 *   { "title": "【类型】摘要",             # header，≤60 字
 *     "template": "orange|blue|...",      # 颜色语义（蓝=需动作，橙=例行）
 *     "sections": [{"label":"结论","text":"…"}],   # 每节一行，label+text ≤60
 *     "footer": "来源：…" }               # note，≤40 字
 *
 * 环境: FEISHU_WEBHOOK_URL_SHOES（推送目标）· FEISHU_WEBHOOK_SECRET_SHOES（加签，可选）
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Load .env (gitignored); real environment variables take precedence (mirrors cmo-daily).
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

const SPEC_PATH = argValue("--spec");
const PUSH = hasFlag("--push");
const DRY = hasFlag("--dry-run");

const WEBHOOK = process.env.FEISHU_WEBHOOK_URL_SHOES || "";
const SECRET = process.env.FEISHU_WEBHOOK_SECRET_SHOES || "";

/** Truncate to n chars with ellipsis (fleet card rule: one fact per line, no wall of text). */
function trunc(s, n) {
  s = String(s ?? "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

/** Build a fleet-schema interactive card from a plain spec. */
function buildCard(spec) {
  const template = spec.template || "orange";
  const title = trunc(spec.title, 60);
  const sections = (spec.sections || []).map((s) => ({
    tag: "div",
    text: { tag: "lark_md", content: `**${trunc(s.label, 12)}** ${trunc(s.text, 60)}` },
  }));
  const elements = [];
  sections.forEach((sec, i) => {
    elements.push(sec);
    if (i < sections.length - 1) elements.push({ tag: "hr" });
  });
  if (spec.footer) {
    elements.push({ tag: "hr" });
    elements.push({
      tag: "note",
      elements: [{ tag: "plain_text", content: trunc(spec.footer, 80) }],
    });
  }
  return {
    config: { wide_screen_mode: true, update_multi: false },
    header: { template, title: { tag: "plain_text", content: title } },
    elements,
  };
}

/** Feishu custom-bot sign: HMAC-SHA256(timestamp + "\n" + secret) over empty string, base64. */
function sign(timestamp, secret) {
  const stringToSign = `${timestamp}\n${secret}`;
  return crypto.createHmac("sha256", stringToSign).update("").digest("base64");
}

function buildPayload(card) {
  const payload = { msg_type: "interactive", card };
  if (SECRET) {
    const ts = String(Math.floor(Date.now() / 1000));
    payload.timestamp = ts;
    payload.sign = sign(ts, SECRET);
  }
  return payload;
}

/** Readable plain-text rendering. */
function renderText(card) {
  const lines = [card.header.title.content, ""];
  for (const el of card.elements) {
    if (el.tag === "div") lines.push(el.text.content);
    else if (el.tag === "hr") lines.push("────────────────");
    else if (el.tag === "note") for (const n of el.elements) lines.push(n.content);
  }
  return lines.join("\n");
}

async function main() {
  if (!SPEC_PATH) {
    console.error("--spec <file> required");
    process.exit(2);
  }
  const spec = JSON.parse(readFileSync(SPEC_PATH, "utf8"));
  const card = buildCard(spec);

  if (DRY) {
    console.log(renderText(card));
    console.log("\n--- DRY RUN (not sent) ---\n");
    console.log(JSON.stringify(buildPayload(card), null, 2));
    return;
  }
  if (!PUSH) {
    console.log(renderText(card));
    return;
  }
  if (!WEBHOOK) {
    console.error("FEISHU_WEBHOOK_URL_SHOES not set");
    process.exit(2);
  }
  const payload = buildPayload(card);
  const resp = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await resp.text();
  console.log(`HTTP ${resp.status}`);
  console.log(text);
  let code = null;
  try {
    code = JSON.parse(text).code;
  } catch {
    /* non-json */
  }
  if (resp.status !== 200 || code !== 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
