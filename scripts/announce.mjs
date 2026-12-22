#!/usr/bin/env node
/**
 * nq.fleet Feishu announcer.
 *
 * Builds the "闪亮登场" launch card (a poster-style rich message) and posts it
 * to a Feishu group custom-bot webhook. The card is a static interactive card:
 * colored header + markdown sections + open_url buttons (custom bots cannot do
 * callback interactions, and cannot upload images without an app token).
 *
 * Env:
 *   FEISHU_WEBHOOK_URL    required — custom bot webhook URL
 *   FEISHU_WEBHOOK_SECRET optional — signing secret (only if the bot enables 加签)
 *
 * Usage:
 *   node scripts/announce.mjs --dry-run                 # print the card, do not send
 *   FEISHU_WEBHOOK_URL=... node scripts/announce.mjs    # send
 */
import crypto from "node:crypto";

const WEBHOOK = process.env.FEISHU_WEBHOOK_URL || "";
const SECRET = process.env.FEISHU_WEBHOOK_SECRET || "";
const DRY_RUN = process.argv.includes("--dry-run");

// Poster-style launch card (legacy custom-bot card format: config + header + elements).
const CARD = {
  config: { wide_screen_mode: true },
  header: {
    template: "orange",
    title: { tag: "plain_text", content: "🚀 nq.fleet 闪亮登场" },
  },
  elements: [
    {
      tag: "div",
      text: {
        tag: "lark_md",
        content:
          "**一个只会干活的 AI，是独狼。**\n" +
          "nq.fleet 把它变成一支**有编制、有权限、有预算、有问责**的舰队。",
      },
    },
    { tag: "hr" },
    {
      tag: "div",
      text: {
        tag: "lark_md",
        content:
          "**🧠 一个插件，三套系统**\n" +
          "• **pstack** — Lauren Tan 的工程严谨栈：60 技能 · 22 playbook\n" +
          "• **Fleet 层** — 10 个外星人员工，各有头像、人设、权限边界、日预算\n" +
          "• **Sisyphus** — 编排器，读派单表按语义把活派给对的人",
      },
    },
    { tag: "hr" },
    {
      tag: "div",
      text: {
        tag: "lark_md",
        content:
          "**👥 10 位角色，各司其职**\n" +
          "小馒头(COO) · 寕缺(CTO) · 亭亭玉立 · 啄木鸟 · 鲁班 · 墨客 · 画师 · 算盘 · 猫头鹰 · 判官",
      },
    },
    { tag: "hr" },
    {
      tag: "div",
      text: {
        tag: "lark_md",
        content:
          "**🔐 治理不是嘴上说说**\n" +
          "✅ 权限边界：谁能开 PR、谁不能合并/发布/写生产数据 —— 代码说了算\n" +
          "✅ 预算闸门：全队 $10/天，单角色 $0.30–$2.50/天，超支在调用前被拦下\n" +
          "✅ 独立判官：作者 ≠ 判官，SHA 绑回执，PASS 不能造假\n" +
          "✅ 运行账本：每次 run 留痕，日报自动汇总",
      },
    },
    { tag: "hr" },
    {
      tag: "div",
      text: {
        tag: "lark_md",
        content:
          "**⚡ 能力**：97 命令 · 12 个 agent · 10 个治理工具\n" +
          "**安装**：`opencode plugin nq.fleet`（npm v0.2.0 已上线）",
      },
    },
    {
      tag: "action",
      actions: [
        {
          tag: "button",
          text: { tag: "plain_text", content: "⭐ GitHub 仓库" },
          type: "primary",
          url: "https://github.com/shuxiaoer/nq.fleet",
        },
        {
          tag: "button",
          text: { tag: "plain_text", content: "📦 npm 包" },
          type: "default",
          url: "https://www.npmjs.com/package/nq.fleet",
        },
      ],
    },
    {
      tag: "note",
      elements: [
        {
          tag: "plain_text",
          content: "nq.fleet v0.2.0 · MIT 开源 · pstack 独立移植，非 Cursor 官方。判官是关键词匹配，不是语义；运行时目前只强制判官 edit: deny，其余边界在收窄中。",
        },
      ],
    },
  ],
};

/** Feishu custom-bot sign: HMAC-SHA256(timestamp + "\n" + secret) over an empty string, base64. */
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

/** Readable plain-text rendering for --dry-run. */
function renderText(card) {
  const lines = [];
  if (card.header && card.header.title) lines.push(card.header.title.content, "");
  for (const el of card.elements) {
    if (el.tag === "div") lines.push(el.text.content);
    else if (el.tag === "hr") lines.push("────────────────");
    else if (el.tag === "action") {
      for (const b of el.actions) lines.push(`[ ${b.content || b.text.content} ] → ${b.url}`);
    } else if (el.tag === "note") {
      for (const n of el.elements) lines.push(n.content);
    }
  }
  return lines.join("\n");
}

async function main() {
  const payload = buildPayload(CARD);

  if (DRY_RUN) {
    console.log(renderText(CARD));
    console.log("\n--- DRY RUN (not sent) ---\n");
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  if (!WEBHOOK) {
    console.error("FEISHU_WEBHOOK_URL is not set");
    process.exit(2);
  }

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
    /* non-JSON response */
  }
  if (resp.status !== 200 || code !== 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
