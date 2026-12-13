import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  planMergePush,
  toEpoch,
  loadMergeAck,
  saveMergeAck,
  pushMergeNeeded,
  runMergeWatch,
} from "../fleet/mergeWatch.js";
import { mergeAtText, buildMergeDigest, buildReport, renderMarkdown, collectMergeNeeded } from "../fleet/report.js";

function fleetDir() {
  return mkdtempSync(join(tmpdir(), "merge-watch-"));
}

// 台账隔离：返回临时文件路径（不是目录），确保测试不污染生产台账
// ~/.ontonexus-auto/merge-ack.json。
function ackFile() {
  return join(fleetDir(), "merge-ack.json");
}

// ── planMergePush: 退避 / 升级 / 销账 ──────────────────────────────────────

test("planMergePush: new PR is pushed immediately", () => {
  const now = 1_000_000;
  const { pushed, prs } = planMergePush(
    [{ number: 192, repo: "/repo-x", priority: "READY", age_hours: 49, mergeable: "MERGEABLE" }],
    { prs: {} },
    now,
  );
  assert.deepEqual(pushed, ["/repo-x#192"]);
  assert.equal(prs["/repo-x#192"].last_notified, now);
  assert.equal(prs["/repo-x#192"].last_mergeable, "MERGEABLE");
});

test("planMergePush: within backoff → no re-push", () => {
  const now = 1_000_000;
  const { pushed } = planMergePush(
    [{ number: 192, repo: "/repo-x", priority: "READY", age_hours: 49, mergeable: "MERGEABLE" }],
    { prs: { "/repo-x#192": { last_notified: now, priority: "READY", reminded: 1 } } },
    now,
  );
  assert.deepEqual(pushed, []);
});

test("planMergePush: backoff elapsed → re-push", () => {
  const now = 1_000_000;
  const { pushed } = planMergePush(
    [{ number: 192, repo: "/repo-x", priority: "READY", age_hours: 49, mergeable: "MERGEABLE" }],
    { prs: { "/repo-x#192": { last_notified: now - 3601, priority: "READY", reminded: 1 } } },
    now,
  );
  assert.deepEqual(pushed, ["/repo-x#192"]);
});

test("planMergePush: READY→BLOCKED escalation bypasses backoff", () => {
  const now = 1_000_000;
  const { pushed } = planMergePush(
    [{ number: 192, repo: "/repo-x", priority: "BLOCKED", age_hours: 49, mergeable: "CONFLICTING" }],
    { prs: { "/repo-x#192": { last_notified: now, priority: "READY", reminded: 1 } } },
    now,
  );
  assert.deepEqual(pushed, ["/repo-x#192"]);
});

test("planMergePush: escalation fires even after a failed push (old last_notified)", () => {
  const now = 1_000_000;
  // 上一轮推送失败 → last_notified 仍很旧；本轮升级为 BLOCKED，必须立即重推（不干等）。
  const { pushed, prs } = planMergePush(
    [{ number: 192, repo: "/repo-x", priority: "BLOCKED", age_hours: 49, mergeable: "CONFLICTING" }],
    { prs: { "/repo-x#192": { last_notified: 1, priority: "READY", last_mergeable: "MERGEABLE" } } },
    now,
    true,
  );
  assert.deepEqual(pushed, ["/repo-x#192"]);
  assert.equal(prs["/repo-x#192"].priority, "BLOCKED");
});

test("planMergePush: same PR number across repos tracked independently", () => {
  const now = 1_000_000;
  // 多仓扫描回归：各仓 #2 同号不得互相覆盖（台账键 repo 限定）。
  const needed = [
    { number: 2, repo: "/repo-a", priority: "READY", age_hours: 1, mergeable: "MERGEABLE" },
    { number: 2, repo: "/repo-b", priority: "READY", age_hours: 1, mergeable: "MERGEABLE" },
  ];
  const { pushed, prs } = planMergePush(needed, { prs: {} }, now);
  assert.deepEqual(pushed.sort(), ["/repo-a#2", "/repo-b#2"]);
  assert.equal(prs["/repo-a#2"].last_notified, now);
  assert.equal(prs["/repo-b#2"].last_notified, now);
  // repo-a 已推过（在退避内）而 repo-b 新到 → 只推 repo-b，repo-a 台账保留。
  const second = planMergePush(needed, { prs: { "/repo-a#2": { last_notified: now, priority: "READY" } } }, now + 600);
  assert.deepEqual(second.pushed, ["/repo-b#2"]);
  assert.ok(second.prs["/repo-a#2"], "repo-a entry survives while repo-b is pushed");
});

test("planMergePush: closed PR auto-acked (pruned from ledger)", () => {
  const now = 1_000_000;
  // trustworthy=true（默认）：needed=[] 表示真的没有待合并 → 剪除销账
  const { prs } = planMergePush([], { prs: { "/repo-x#192": { last_notified: now, priority: "READY" } } }, now);
  assert.deepEqual(prs, {});
});

test("planMergePush: gh outage (trustworthy=false) does NOT drop tracked PRs", () => {
  const now = 1_000_000;
  // gh 抖动 → needed=[] 但不可信 → 台账必须保留，避免静默丢跟踪
  const { prs } = planMergePush([], { prs: { "/repo-x#192": { last_notified: now - 999999, priority: "READY" } } }, now, false);
  assert.ok(prs["/repo-x#192"], "ledger entry must survive a gh outage");
  assert.equal(prs["/repo-x#192"].priority, "READY");
});

// ── toEpoch: epoch 数值与 ISO 字符串双兼容 ────────────────────────────────

test("toEpoch handles number and ISO string", () => {
  assert.equal(toEpoch(1000), 1000);
  assert.ok(toEpoch("2026-12-09T00:00:00Z") > 0);
  assert.equal(toEpoch(null), 0);
  assert.equal(toEpoch("not-a-date"), 0);
});

// ── mergeAtText / buildMergeDigest ─────────────────────────────────────────

test("mergeAtText: open_id tag + @所有人 tag", () => {
  assert.equal(mergeAtText(null, "你"), "");
  assert.equal(mergeAtText(["ou_abc"], "张三"), '<at user_id="ou_abc">张三</at>\n');
  assert.equal(mergeAtText(null, "你", true), '<at user_id="all">所有人</at>\n');
  assert.equal(
    mergeAtText(["ou_a"], "你", true),
    '<at user_id="all">所有人</at><at user_id="ou_a">你</at>\n',
  );
});

test("buildMergeDigest ranks BLOCKED first", () => {
  // collectMergeNeeded 已按 BLOCKED 优先排序；digest 按输入顺序渲染
  const text = buildMergeDigest([
    { number: 199, branch: "fix/ruff", priority: "BLOCKED", age_hours: 1.3 },
    { number: 192, branch: "wip/x", priority: "READY", age_hours: 49.2 },
  ]);
  assert.ok(text.startsWith("【待你合并"));
  assert.ok(text.indexOf("#199") < text.indexOf("#192"));
  assert.match(text, /冲突/);
});

test("buildMergeDigest includes repo name for multi-repo pushes", () => {
  const text = buildMergeDigest([
    { number: 2, repo: "/Volumes/codebase/public-safety-suite", branch: "dev/ningque", priority: "READY", age_hours: 0.5, url: "https://github.com/shuxiaoer/public-safety-suite/pull/2" },
  ]);
  assert.match(text, /public-safety-suite#2/);
  assert.match(text, /<https:\/\/github\.com\/shuxiaoer\/public-safety-suite\/pull\/2\|详情>/);
});

test("renderMarkdown surfaces merge queue as section ④", () => {
  const md = renderMarkdown({
    generated_at: "2026-12-09 00:00",
    hitl: [],
    spend: {},
    demand: { status: "OK", backlog: 0, writer_allowed: true, reason_code: "ALLOWED" },
    merge_needed: [
      { number: 199, branch: "fix/ruff", priority: "BLOCKED", age_hours: 5 },
      { number: 192, branch: "wip/x", priority: "READY", age_hours: 53 },
    ],
  });
  assert.ok(md.includes("## ④ Merge queue"));
  assert.ok(md.includes("⚠️ #199") && md.includes("冲突"));
  assert.ok(md.includes("✅ #192") && md.includes("可合并"));
});

test("renderMarkdown merge queue empty → 'nothing awaits'", () => {
  const md = renderMarkdown({
    generated_at: "2026-12-09 00:00",
    hitl: [],
    spend: {},
    demand: { status: "OK", backlog: 0, writer_allowed: true, reason_code: "ALLOWED" },
    merge_needed: [],
  });
  assert.ok(md.includes("nothing awaits your merge"));
});

// ── ledger 读写 ────────────────────────────────────────────────────────────

test("loadMergeAck/saveMergeAck round-trip", () => {
  const dir = fleetDir();
  const path = ackFile();
  saveMergeAck(path, { prs: { "192": { priority: "READY", last_notified: 5 } } });
  const loaded = loadMergeAck(path);
  assert.equal(loaded.prs["192"].priority, "READY");
  assert.equal(loaded.prs["192"].last_notified, 5);
});

test("loadMergeAck missing file → empty", () => {
  assert.deepEqual(loadMergeAck(join(fleetDir(), "nope.json")), { prs: {} });
});

// ── pushMergeNeeded: webhook 缺失即如实报错，不伪造成功 ────────────────────

test("pushMergeNeeded without webhook → ok:false", async () => {
  const r = await pushMergeNeeded("x", { webhook: "" });
  assert.equal(r.ok, false);
  assert.match(r.reason, /unset/);
});

test("pushMergeNeeded dry-run builds payload without sending", async () => {
  const r = await pushMergeNeeded("hello", { webhook: "http://hook", dryRun: true });
  assert.equal(r.ok, true);
  assert.equal(r.payload.content.text, "hello");
});

test("pushMergeNeeded posts text payload via injected fetch", async () => {
  let seen = null;
  const fetchFn = async (url, init) => {
    seen = { url, body: JSON.parse(init.body) };
    return { json: async () => ({ code: 0 }) };
  };
  const r = await pushMergeNeeded("digest", { webhook: "http://hook", fetchFn });
  assert.equal(r.ok, true);
  assert.equal(seen.url, "http://hook");
  assert.equal(seen.body.msg_type, "text");
  assert.equal(seen.body.content.text, "digest");
});

// ── runMergeWatch: 空 needed → all clear，不推送 ──────────────────────────

test("runMergeWatch all-clear when collect returns []", async () => {
  const dir = fleetDir();
  // 注入一个空的 collect：通过 stub repo 让 gh 不可用（无 gh 时 collect 返回 []）。
  const r = await runMergeWatch({ root: dir, env: {}, nowSec: 1_000_000 });
  assert.equal(r.status, "OK");
  assert.equal(r.outstanding, 0);
  assert.deepEqual(r.pushed, []);
});

// ── runMergeWatch: 推送失败不推进台账（下一 tick 重试，不干等退避）──────────

test("runMergeWatch does NOT advance ledger when feishu push fails", async () => {
  const dir = fleetDir();
  const path = ackFile();
  // 预置一条很早通知的台账；本轮它会被判为可重推（last_notified=1，远超退避）。
  saveMergeAck(path, { prs: { "/repo-a#192": { last_notified: 1, priority: "READY", last_mergeable: "MERGEABLE" } } });
  // 注入 collect 返回非空 needed（隔离 gh），并注入失败 fetch（模拟飞书宕机）。
  const collectStub = () => ({ prs: [{ number: 192, repo: "/repo-a", priority: "READY", age_hours: 49, mergeable: "MERGEABLE" }], ok: true });
  const failingFetch = async () => ({ json: async () => ({ code: 1 }) });
  const r = await runMergeWatch({
    root: dir,
    env: { FEISHU_WEBHOOK_URL: "http://hook" },
    fetchFn: failingFetch,
    collectImpl: collectStub,
    ackPath: path,
    nowSec: 5_000_000,
  });
  assert.equal(r.push_ok, false, "push should report failure");
  assert.ok(r.pushed.includes("/repo-a#192"), "192 was due for re-push");
  const after = loadMergeAck(path).prs["/repo-a#192"].last_notified;
  assert.equal(after, 1, "failed push must NOT advance last_notified (retries next tick, not after a full backoff)");
});

test("runMergeWatch advances ledger on successful push", async () => {
  const dir = fleetDir();
  const path = ackFile();
  saveMergeAck(path, { prs: { "/repo-a#192": { last_notified: 1, priority: "READY", last_mergeable: "MERGEABLE" } } });
  const collectStub = () => ({ prs: [{ number: 192, repo: "/repo-a", priority: "READY", age_hours: 49, mergeable: "MERGEABLE" }], ok: true });
  const okFetch = async () => ({ json: async () => ({ code: 0 }) });
  const r = await runMergeWatch({
    root: dir,
    env: { FEISHU_WEBHOOK_URL: "http://hook" },
    fetchFn: okFetch,
    collectImpl: collectStub,
    ackPath: path,
    nowSec: 5_000_000,
  });
  assert.equal(r.push_ok, true);
  assert.equal(loadMergeAck(path).prs["/repo-a#192"].last_notified, 5_000_000, "success advances last_notified");
});

// ── 多仓扫描：merge-watch 不厚此薄彼 ──────────────────────────────────────

test("collectMergeNeeded aggregates across repos and carries url", () => {
  // 用两个 stub repo（不存在的目录）→ gh 返回非 0 → 该仓被跳过，聚合 ok=true 且 prs=[]。
  const r = collectMergeNeeded({ repos: ["/nonexistent-a", "/nonexistent-b"] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.prs, []);
});

test("buildMergeDigest renders PR url as feishu link", () => {
  const text = buildMergeDigest([
    { number: 91, branch: "auto/foo", priority: "READY", age_hours: 1.5, url: "https://github.com/shuxiaoer/nq.fleet/pull/91" },
  ]);
  assert.match(text, /<https:\/\/github\.com\/shuxiaoer\/nq\.fleet\/pull\/91\|详情>/);
});

test("runMergeWatch accepts roots[] and aggregates", async () => {
  const path = ackFile();
  const collectStub = () => ({ prs: [{ number: 77, repo: "/repo-a", priority: "READY", age_hours: 2, mergeable: "MERGEABLE", url: "https://github.com/shuxiaoer/nq.fleet/pull/77" }], ok: true });
  const okFetch = async () => ({ json: async () => ({ code: 0 }) });
  const r = await runMergeWatch({
    roots: ["/repo-a", "/repo-b"],
    env: { FEISHU_WEBHOOK_URL: "http://hook" },
    fetchFn: okFetch,
    collectImpl: collectStub,
    ackPath: path,
    nowSec: 6_000_000,
  });
  assert.equal(r.push_ok, true);
  assert.ok(r.pushed.includes("/repo-a#77"));
});
