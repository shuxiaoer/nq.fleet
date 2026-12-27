#!/usr/bin/env node
/**
 * nq.fleet WeChat Official Account (公众号) publisher.
 *
 * Pushes a fleet/docs/公众号/*.md article into the 公众号「寕缺01」draft box.
 * The human then opens the backend and taps 发表 (publish) by hand — that is
 * deliberate: personal subscription accounts hit mass-publish frequency and
 * certification limits, and irreversible actions stay human-only (nq.fleet
 * governance principle).
 *
 * API sequence (verified against the WeChat subscription API docs):
 *   1. POST /cgi-bin/stable_token          AppID+AppSecret -> access_token (7200s)
 *   2. POST /cgi-bin/media/uploadimg       per-image multipart -> mmbiz.qpic.cn URL
 *          (article body images must be WeChat-hosted; external URLs are filtered)
 *   3. POST /cgi-bin/draft/add             HTML body + cover thumb_media_id -> media_id
 *
 * Modes:
 *   --dry-run   run the pre-publish gate + print the image list / HTML / API plan;
 *               no network call, no credentials needed.
 *   --draft     do the real API calls and create a draft (needs .env credentials).
 *   --html      convert md -> WeChat-compatible HTML and print it (no API call);
 *               for manual paste into the backend editor when API is unavailable.
 *   --list-drafts            print the draft box (media_id / title / thumb).
 *   --delete-draft <media_id>       remove a draft.
 *   --update-cover <media_id> <path>  swap a draft's cover, other fields unchanged.
 *
 * Env (in .env, gitignored):
 *   WECHAT_APPID        required for --draft
 *   WECHAT_APPSECRET    required for --draft
 *   WECHAT_PUBLISH_IP   optional egress IP for the whitelist hint (auto-detected)
 *
 * Usage:
 *   node scripts/wechat-publish.mjs --article fleet/docs/公众号/G1-...md --dry-run
 *   node scripts/wechat-publish.mjs --article fleet/docs/公众号/G1-...md --draft
 *   node scripts/wechat-publish.mjs --article fleet/docs/公众号/G1-...md --html
 *   node scripts/wechat-publish.mjs --list-drafts
 *   node scripts/wechat-publish.mjs --delete-draft <media_id>
 *   node scripts/wechat-publish.mjs --update-cover <media_id> assets/cover-1.png
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const hasFlag = (f) => argv.includes(f);
const argValue = (f) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : null;
};

const DRY_RUN = hasFlag("--dry-run");
const HTML_ONLY = hasFlag("--html");
const DO_DRAFT = hasFlag("--draft");
const DELETE_DRAFT = argValue("--delete-draft");
const LIST_DRAFTS = hasFlag("--list-drafts");
const UPDATE_COVER_MEDIA = argValue("--update-cover");
const UPDATE_COVER_PATH = UPDATE_COVER_MEDIA
  ? argv[argv.indexOf("--update-cover") + 2] || null
  : null;

// Load .env (gitignored) into process.env for --draft. Node does not auto-load
// .env, and we want zero external deps, so parse KEY=VALUE lines ourselves.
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

const API = "https://api.weixin.qq.com";

// Shared helpers for the standalone (no-article) modes below.
function creds() {
  const APPID = process.env.WECHAT_APPID || "";
  const APPSECRET = process.env.WECHAT_APPSECRET || "";
  if (!APPID || !APPSECRET) {
    console.error("WECHAT_APPID / WECHAT_APPSECRET not set in .env");
    process.exit(1);
  }
  return { APPID, APPSECRET };
}
async function getToken(APPID, APPSECRET) {
  const r = await fetch(`${API}/cgi-bin/stable_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credential", appid: APPID, secret: APPSECRET, force_refresh: false }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`stable_token failed: ${JSON.stringify(j)}`);
  return j.access_token;
}

// --delete-draft <media_id>: remove a draft (e.g. the old ugly version before a
// re-push). Needs credentials; does not need an article. Runs before any article
// parsing so it can be invoked standalone.
if (DELETE_DRAFT) {
  const { APPID, APPSECRET } = creds();
  try {
    const token = await getToken(APPID, APPSECRET);
    const resp = await fetch(`${API}/cgi-bin/draft/delete?access_token=${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ media_id: DELETE_DRAFT }),
    });
    const j = await resp.json().catch(() => ({}));
    if (j.errcode && j.errcode !== 0) throw new Error(`errcode ${j.errcode} ${j.errmsg}`);
    console.log(`draft deleted: ${DELETE_DRAFT} (errcode ${j.errcode ?? 0})`);
  } catch (e) {
    console.error(`delete failed: ${e.message}`);
    process.exit(1);
  }
  process.exit(0);
}

// --list-drafts: print the draft box (media_id, title, thumb_media_id, cover flag).
// Needs credentials; does not need an article.
if (LIST_DRAFTS) {
  const { APPID, APPSECRET } = creds();
  try {
    const token = await getToken(APPID, APPSECRET);
    const resp = await fetch(`${API}/cgi-bin/draft/batchget?access_token=${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offset: 0, count: 20, no_content: 1 }),
    });
    const j = await resp.json().catch(() => ({}));
    if (j.errcode && j.errcode !== 0) throw new Error(`errcode ${j.errcode} ${j.errmsg}`);
    console.log(`drafts: ${j.total_count ?? (j.item || []).length}`);
    for (const it of j.item || []) {
      const c = (it.content && it.content.news_item && it.content.news_item[0]) || {};
      console.log(`${it.media_id}\t${c.title}\tthumb=${c.thumb_media_id}\tcover=${c.show_cover_pic}`);
    }
  } catch (e) {
    console.error(`list failed: ${e.message}`);
    process.exit(1);
  }
  process.exit(0);
}

// --update-cover <media_id> <cover_path>: swap a draft's cover image while keeping
// every other field identical. Uploads the cover as a permanent material, then
// draft/update with the new thumb_media_id. Needs credentials; no article needed.
if (UPDATE_COVER_MEDIA) {
  if (!UPDATE_COVER_PATH) {
    console.error("--update-cover needs <media_id> <cover_path>");
    process.exit(2);
  }
  const { APPID, APPSECRET } = creds();
  try {
    const token = await getToken(APPID, APPSECRET);
    const buf = readFileSync(join(ROOT, UPDATE_COVER_PATH));
    const form = new FormData();
    form.append("media", new Blob([buf], { type: "image/png" }), basename(UPDATE_COVER_PATH));
    form.append("type", "image");
    const ur = await fetch(`${API}/cgi-bin/material/add_material?access_token=${token}&type=image`, { method: "POST", body: form });
    const uj = await ur.json().catch(() => ({}));
    if (uj.errcode && uj.errcode !== 0) throw new Error(`add_material errcode ${uj.errcode} ${uj.errmsg}`);
    const newThumb = uj.media_id;
    const g = await fetch(`${API}/cgi-bin/draft/get?access_token=${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ media_id: UPDATE_COVER_MEDIA }) });
    const gj = await g.json();
    const art = gj.news_item && gj.news_item[0];
    if (!art) throw new Error(`draft/get: ${JSON.stringify(gj)}`);
    const payload = {
      media_id: UPDATE_COVER_MEDIA,
      index: 0,
      articles: {
        article_type: art.article_type || "news",
        title: art.title,
        author: art.author,
        digest: art.digest,
        content: art.content,
        content_source_url: art.content_source_url,
        thumb_media_id: newThumb,
        show_cover_pic: art.show_cover_pic ?? 0,
        need_open_comment: art.need_open_comment ?? 1,
        only_fans_can_comment: art.only_fans_can_comment ?? 0,
      },
    };
    const u = await fetch(`${API}/cgi-bin/draft/update?access_token=${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const uj2 = await u.json().catch(() => ({}));
    if (uj2.errcode && uj2.errcode !== 0) throw new Error(`draft/update errcode ${uj2.errcode} ${uj2.errmsg}`);
    console.log(`cover swapped: ${UPDATE_COVER_MEDIA} -> thumb_media_id ${newThumb}`);
    console.log(`title: ${art.title}`);
  } catch (e) {
    console.error(`update-cover failed: ${e.message}`);
    process.exit(1);
  }
  process.exit(0);
}

const ARTICLE = argValue("--article");
const TITLE_OVERRIDE = argValue("--title");
const AUTHOR_OVERRIDE = argValue("--author") || "寕缺01";
const DIGEST_OVERRIDE = argValue("--digest");

const TITLE_MAX = 32; // 公众号 title limit
const AUTHOR_MAX = 16;
const DIGEST_MAX = 120;

// Red-line phrases that must not appear in any published article (honesty gate).
const REDLINES = [
  "一键安装",
  "一条命令安装",
  "成熟稳定",
  "生产就绪",
  "判官理解语义",
  "智能验证代码",
  "治理运行时生效",
  "治理已在运行时",
  "自动按意图派发",
  "开箱即用",
  "颠覆 Cursor",
];

const fail = (msg) => {
  console.error(`gate: ${msg}`);
  process.exit(1);
};

// ---------------------------------------------------------------- load article
if (!ARTICLE) fail("missing --article <path>");
const articlePath = join(ROOT, ARTICLE);
if (!existsSync(articlePath)) fail(`article not found: ${ARTICLE}`);
const raw = readFileSync(articlePath, "utf8");

// ---------------------------------------------------------------- gate 1: image
if (!/!\[[^\]]*\]\([^)]+\)|<img\s/i.test(raw)) {
  fail("article has no image (article-image rule); add ![]() or run npm run check first");
}

// ---------------------------------------------------------------- gate 2: redlines
const bodyLower = raw.toLowerCase();
const hit = REDLINES.find((p) => bodyLower.includes(p.toLowerCase()));
if (hit) fail(`red-line phrase present: "${hit}" — remove before publishing`);

// ---------------------------------------------------------------- parse frontmatter-ish header
// The article header block (lines starting with "> 版本 / > 署名 / > 体裁") and the
// H1 are metadata, not body. We strip them from the published content.
const lines = raw.split("\n");
let h1 = TITLE_OVERRIDE;
if (!h1) {
  const h1line = lines.find((l) => /^#\s+/.test(l));
  if (!h1line) fail("no H1 title found in article");
  h1 = h1line.replace(/^#\s+/, "").trim();
}
const title = h1.length > TITLE_MAX ? h1.slice(0, TITLE_MAX) : h1;
if (h1.length > TITLE_MAX) {
  console.error(`gate: title truncated to ${TITLE_MAX} chars (was ${h1.length})`);
}
const author = (AUTHOR_OVERRIDE || "").slice(0, AUTHOR_MAX);

// Body = everything after the H1, minus the "> 版本/署名/体裁/..." header block and
// the image line (images are re-uploaded to WeChat URLs; the md image line is replaced).
let bodyLines = lines.slice(1); // drop H1
// drop leading blockquote header + blanks, up to the first real content line
let start = 0;
for (; start < bodyLines.length; start++) {
  const l = bodyLines[start].trim();
  if (l === "") continue;
  if (l.startsWith(">")) continue; // header blockquote
  break;
}
bodyLines = bodyLines.slice(start);

// Collect image refs (relative paths) to upload later. Resolve each against the
// article's own directory (the md uses ../../../assets/... relative to where the
// article lives), so the upload reads the real file.
const articleDir = dirname(articlePath);
const imageRefs = [];
const bodyImageRefs = [];
let coverRef = null;
for (const l of bodyLines) {
  const m = l.match(/!\[([^\]]*)\]\(([^)]+)\)/);
  if (!m || /^https?:/.test(m[2])) continue;
  const abs = join(articleDir, m[2]);
  imageRefs.push(abs);
  // An image whose alt text ends with （封面） is the cover: uploaded as
  // thumb_media_id but NOT duplicated in the body HTML. This is how a square
  // 1:1 cover avoids the 公众号 1:1 crop without appearing as a redundant body image.
  if (/（封面）\s*$/.test(m[1].trim())) {
    if (!coverRef) coverRef = abs;
  } else {
    bodyImageRefs.push(abs);
  }
}

// ---------------------------------------------------------------- md -> WeChat HTML
// WeChat's editor strips default browser styles and class-based CSS; only inline
// style="" survives. So every element carries its typography inline. Design:
// mobile-first, readable on a phone, navy headings + gray body + teal accents to
// match the nq.fleet brand. All sizes in px (WeChat handles px reliably).
const P_STYLE = "margin:0 0 16px 0;line-height:1.9;font-size:16px;color:#3a3f4a;letter-spacing:0.5px;";
const H2_STYLE = "margin:32px 0 16px 0;line-height:1.5;font-size:20px;font-weight:700;color:#16243a;border-left:4px solid #1d445b;padding-left:12px;";
const H3_STYLE = "margin:24px 0 12px 0;line-height:1.5;font-size:17px;font-weight:700;color:#16243a;";
const LI_STYLE = "margin:0 0 8px 0;line-height:1.8;font-size:16px;color:#3a3f4a;";
const QUOTE_STYLE = "margin:16px 0;padding:12px 16px;border-left:3px solid #1d445b;background:#f4f6f8;color:#5a6270;font-size:15px;line-height:1.8;";
const HR_STYLE = "border:none;border-top:1px solid #e3e7ec;margin:28px 0;";
const IMG_STYLE = "display:block;width:100%;max-width:100%;margin:0 auto;border-radius:6px;";
const STRONG_STYLE = "color:#16243a;font-weight:700;";
const CODE_STYLE = "background:#f4f6f8;color:#c0392b;padding:2px 6px;border-radius:3px;font-size:15px;font-family:Menlo,Consolas,monospace;";
const TABLE_STYLE = "width:100%;border-collapse:collapse;margin:20px 0;font-size:15px;line-height:1.7;";
const TH_STYLE = "border:1px solid #d7dde5;background:#16243a;color:#ffffff;padding:10px 12px;text-align:left;font-weight:700;";
const TD_STYLE = "border:1px solid #d7dde5;padding:10px 12px;color:#3a3f4a;vertical-align:top;";

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function inline(s) {
  return (
    esc(s)
      .replace(/\*\*([^*]+)\*\*/g, `<strong style="${STRONG_STYLE}">$1</strong>`)
      .replace(/`([^`]+)`/g, `<code style="${CODE_STYLE}">$1</code>`)
  );
}
const imgUrlFor = (rel) => {
  // In dry-run/html-only we have no WeChat URL; emit a marked placeholder so the
  // human can see where the image lands. At --draft time this is replaced by the
  // uploaded mmbiz URL.
  return `[[WECHAT_IMG:${basename(rel)}]]`;
};

const htmlBlocks = [];
let listAcc = [];
function flushList() {
  if (!listAcc.length) return;
  const items = listAcc.map((li) => `<li style="${LI_STYLE}">${inline(li)}</li>`).join("");
  htmlBlocks.push(`<ul style="margin:0 0 16px 0;padding-left:22px;list-style-type:disc;">${items}</ul>`);
  listAcc = [];
}
for (let i = 0; i < bodyLines.length; i++) {
  const l = bodyLines[i];
  const t = l.trim();
  if (t === "") {
    flushList();
    continue;
  }
  const img = t.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
  if (img) {
    flushList();
    const alt = img[1].trim();
    const rel = img[2];
    // Cover image: marked （封面）, uploaded as thumb_media_id, NOT in the body.
    if (/（封面）\s*$/.test(alt)) continue;
    const src = /^https?:/.test(rel) ? rel : imgUrlFor(rel);
    htmlBlocks.push(
      `<figure style="margin:20px 0;text-align:center;"><img src="${src}" style="${IMG_STYLE}"/></figure>`,
    );
    continue;
  }
  // markdown table: a | row | followed by a |---| separator
  if (/^\|/.test(t) && i + 1 < bodyLines.length && /^\|[\s:|-]+\|?$/.test(bodyLines[i + 1].trim())) {
    flushList();
    const header = t.split("|").map((c) => c.trim()).filter(Boolean);
    i++; // advance past the header line to the separator row
    const rows = [];
    while (i < bodyLines.length && /^\|/.test(bodyLines[i].trim())) {
      const row = bodyLines[i].trim();
      i++;
      if (/^\|[\s:|-]+\|?$/.test(row)) continue; // skip separator row
      rows.push(row.split("|").map((c) => c.trim()).filter(Boolean));
    }
    const thead = header.map((c) => `<th style="${TH_STYLE}">${inline(c)}</th>`).join("");
    const tbody = rows
      .map((r) => `<tr>${r.map((c) => `<td style="${TD_STYLE}">${inline(c)}</td>`).join("")}</tr>`)
      .join("\n");
    htmlBlocks.push(`<table style="${TABLE_STYLE}"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>`);
    continue; // note: i already advanced past body rows
  }
  if (/^---+$/.test(t)) {
    flushList();
    htmlBlocks.push(`<hr style="${HR_STYLE}"/>`);
    continue;
  }
  const h3 = t.match(/^###\s+(.*)/);
  const h2 = t.match(/^##\s+(.*)/);
  if (h2 || h3) {
    flushList();
    htmlBlocks.push(`<h2 style="${h3 ? H3_STYLE : H2_STYLE}">${inline((h2 || h3)[1])}</h2>`);
    continue;
  }
  if (/^>\s?/.test(t)) {
    flushList();
    htmlBlocks.push(`<blockquote style="${QUOTE_STYLE}">${inline(t.replace(/^>\s?/, ""))}</blockquote>`);
    continue;
  }
  const li = t.match(/^[-*]\s+(.*)/);
  if (li) {
    listAcc.push(li[1]);
    continue;
  }
  flushList();
  htmlBlocks.push(`<p style="${P_STYLE}">${inline(t)}</p>`);
}
flushList();
const html = htmlBlocks.join("\n");

// Digest: override, else first ~54 non-heading chars of body.
const digestPlain = bodyLines
  .filter((l) => l.trim() && !/^[#>!\-*]/.test(l.trim()))
  .join(" ")
  .replace(/\*\*|`/g, "")
  .trim();
const digest = (DIGEST_OVERRIDE || digestPlain.slice(0, 54)).slice(0, DIGEST_MAX);

// ---------------------------------------------------------------- mode dispatch
console.log(`article: ${ARTICLE}`);
console.log(`title (${title.length}/${TITLE_MAX}): ${title}`);
console.log(`author: ${author}`);
console.log(`digest (${digest.length}): ${digest}`);
console.log(`images to upload: ${bodyImageRefs.length ? bodyImageRefs.join(", ") : "(none in body)"}${coverRef ? ` | cover (thumb_media_id, not in body): ${coverRef}` : ""}`);

if (DRY_RUN) {
  console.log("\n--- HTML preview (first 1200 chars) ---\n");
  console.log(html.slice(0, 1200));
  console.log("\n--- API plan (no request sent) ---");
  console.log("1. POST /cgi-bin/stable_token  -> access_token");
  for (const rel of imageRefs) console.log(`2. POST /cgi-bin/media/uploadimg  <- ${rel}  -> mmbiz URL`);
  console.log("3. POST /cgi-bin/draft/add  -> media_id (draft box)");
  console.log("\nDRY RUN OK — no network call, no credentials used.");
  process.exit(0);
}

if (HTML_ONLY) {
  console.log("\n--- WeChat-compatible HTML (images are placeholders; upload + replace at --draft) ---\n");
  console.log(html);
  process.exit(0);
}

if (!DO_DRAFT) {
  console.error("no mode selected: pass --dry-run, --html, or --draft");
  process.exit(2);
}

// ---------------------------------------------------------------- --draft: real API
const APPID = process.env.WECHAT_APPID || "";
const APPSECRET = process.env.WECHAT_APPSECRET || "";
if (!APPID || !APPSECRET) {
  fail("WECHAT_APPID / WECHAT_APPSECRET not set in .env (see fleet/docs/publish/wechat-publish-runbook.md)");
}

async function post(path, body, accessToken = "") {
  const url = `${API}${path}${accessToken ? `?access_token=${accessToken}` : ""}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await resp.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${path}: non-JSON response HTTP ${resp.status}: ${text.slice(0, 200)}`);
  }
  if (json.errcode && json.errcode !== 0) {
    throw new Error(`${path}: errcode ${json.errcode} ${json.errmsg}`);
  }
  return json;
}

async function uploadImage(rel) {
  const file = rel; // already an absolute path resolved against the article dir
  if (!existsSync(file)) throw new Error(`image not found: ${rel}`);
  const buf = readFileSync(file);
  const form = new FormData();
  form.append("media", new Blob([buf], { type: "image/png" }), basename(rel));
  const resp = await fetch(`${API}/cgi-bin/media/uploadimg?access_token=${token}`, {
    method: "POST",
    body: form,
  });
  const json = await resp.json().catch(() => ({}));
  if (json.errcode && json.errcode !== 0) {
    throw new Error(`uploadimg ${rel}: errcode ${json.errcode} ${json.errmsg}`);
  }
  return json.url;
}

let token = "";
try {
  const t = await post("/cgi-bin/stable_token", {
    grant_type: "client_credential",
    appid: APPID,
    secret: APPSECRET,
    force_refresh: false,
  });
  token = t.access_token;
  console.log("\n[1/3] stable_token OK");
} catch (e) {
  fail(`stable_token failed: ${e.message}`);
}

// Upload each body image, swap the placeholder for the real WeChat URL.
let finalHtml = html;
for (const rel of bodyImageRefs) {
  try {
    const url = await uploadImage(rel);
    finalHtml = finalHtml.replace(`[[WECHAT_IMG:${basename(rel)}]]`, url);
    console.log(`[2/3] uploadimg OK: ${rel} -> ${url}`);
  } catch (e) {
    fail(`uploadimg ${rel} failed: ${e.message}`);
  }
}

// Cover image: the image marked （封面） (a square 1:1 that avoids the crop), or
// the first article image if none is marked. Uploaded as permanent material for
// the draft thumb_media_id; NOT duplicated in the body HTML. If none, the draft
// is created without a cover (backend lets the human set one).
let thumbMediaId = "";
const coverCandidate = coverRef ?? imageRefs[0] ?? null;
if (coverCandidate) {
  try {
    const cover = coverCandidate;
    const buf = readFileSync(cover);
    const form = new FormData();
    form.append("media", new Blob([buf], { type: "image/png" }), basename(cover));
    form.append("type", "image");
    const resp = await fetch(
      `${API}/cgi-bin/material/add_material?access_token=${token}&type=image`,
      { method: "POST", body: form },
    );
    const json = await resp.json().catch(() => ({}));
    if (json.errcode && json.errcode !== 0) {
      throw new Error(`errcode ${json.errcode} ${json.errmsg}`);
    }
    thumbMediaId = json.media_id;
    console.log(`[2/3] cover material OK: media_id ${thumbMediaId}`);
  } catch (e) {
    console.error(`cover upload failed (${e.message}); draft will be coverless`);
  }
}

const articleObj = {
  article_type: "news",
  title,
  author,
  digest,
  content: finalHtml,
  content_source_url: "https://github.com/shuxiaoer/nq.fleet",
  need_open_comment: 1,
  only_fans_can_comment: 0,
};
if (thumbMediaId) articleObj.thumb_media_id = thumbMediaId;

try {
  const draft = await post("/cgi-bin/draft/add", { articles: [articleObj] }, token);
  console.log(`\n[3/3] draft added: media_id ${draft.media_id}`);
  console.log("DONE — open 公众号后台 > 草稿箱, review, and tap 发表 (human-only).");
} catch (e) {
  fail(`draft/add failed: ${e.message}`);
}
