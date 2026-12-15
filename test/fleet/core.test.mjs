import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AUTONOMY_RANK, AUTONOMY_NAMES } from "../../fleet/scope.js";
import { ReceiptLedger, verify, chain_valid } from "../../fleet/receipt.js";
import { atomic_write, append_jsonl, read_jsonl } from "../../fleet/journal.js";
import { SessionRegistry } from "../../fleet/sessions.js";
import {
  loadFleet,
  validateFleet,
  checkPermission,
  isConstraintPlane,
  standingCount,
  judgeCount,
  FleetError,
  Role,
  RolePermissions,
  Fleet,
} from "../../fleet/registry.js";
import { defaultFleetYaml } from "../../fleet/paths.js";

// ── scope.js ──────────────────────────────────────────────────────────────

test("scope: AUTONOMY_RANK has L0-L3 with correct values", () => {
  assert.equal(AUTONOMY_RANK.L0, 0);
  assert.equal(AUTONOMY_RANK.L1, 1);
  assert.equal(AUTONOMY_RANK.L2, 2);
  assert.equal(AUTONOMY_RANK.L3, 3);
});

test("scope: AUTONOMY_NAMES has correct labels", () => {
  assert.equal(AUTONOMY_NAMES.L0, "Observe");
  assert.equal(AUTONOMY_NAMES.L1, "Recommend");
  assert.equal(AUTONOMY_NAMES.L2, "Act-with-approval");
  assert.equal(AUTONOMY_NAMES.L3, "Act-autonomous");
});

// ── receipt.js ────────────────────────────────────────────────────────────

test("receipt: emit produces valid receipt with hash", () => {
  const ledger = new ReceiptLedger();
  const receipt = ledger.emit({
    subject: "tester",
    act_chain: [],
    action: "judge",
    resource: "run-1",
    decision: "PASS",
    reason_code: "",
    input_digest: "abc123",
    metadata: { key: "value" },
  });
  assert.ok(receipt.hash, "receipt has hash");
  assert.equal(receipt.subject, "tester");
  assert.equal(receipt.decision, "PASS");
  assert.ok(receipt.ts, "receipt has timestamp");
  assert.ok(receipt.id, "receipt has id");
});

test("receipt: verify returns true for unmodified receipt", () => {
  const ledger = new ReceiptLedger();
  const receipt = ledger.emit({
    subject: "tester",
    action: "judge",
    resource: "run-1",
    decision: "PASS",
  });
  assert.equal(verify(receipt), true);
});

test("receipt: verify returns false for modified receipt", () => {
  const ledger = new ReceiptLedger();
  const receipt = ledger.emit({
    subject: "tester",
    action: "judge",
    resource: "run-1",
    decision: "PASS",
  });
  receipt.decision = "FAIL";
  assert.equal(verify(receipt), false);
});

test("receipt: chain_valid returns true for valid chain", () => {
  const ledger = new ReceiptLedger();
  const r1 = ledger.emit({
    subject: "a",
    action: "judge",
    resource: "r1",
    decision: "PASS",
  });
  const r2 = ledger.emit({
    subject: "b",
    act_chain: [r1.hash],
    action: "judge",
    resource: "r2",
    decision: "PASS",
  });
  assert.equal(chain_valid([r1, r2]), true);
});

test("receipt: chain_valid returns false for broken prev_hash chain", () => {
  const ledger = new ReceiptLedger();
  const r1 = ledger.emit({
    subject: "a",
    action: "judge",
    resource: "r1",
    decision: "PASS",
  });
  const r2 = ledger.emit({
    subject: "b",
    action: "judge",
    resource: "r2",
    decision: "PASS",
  });
  r2.prev_hash = "broken_hash";
  assert.equal(chain_valid([r1, r2]), false);
});

// ── journal.js ────────────────────────────────────────────────────────────

test("journal: atomic_write creates file with content", () => {
  const dir = mkdtempSync(join(tmpdir(), "fleet-journal-"));
  const path = join(dir, "test.txt");
  atomic_write(path, "hello world");
  assert.equal(readFileSync(path, "utf8"), "hello world");
});

test("journal: append_jsonl and read_jsonl round-trip", () => {
  const dir = mkdtempSync(join(tmpdir(), "fleet-journal-"));
  const path = join(dir, "test.jsonl");
  append_jsonl(path, { id: 1, action: "run" });
  append_jsonl(path, { id: 2, action: "verify" });
  const rows = read_jsonl(path);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, 1);
  assert.equal(rows[1].action, "verify");
});

test("journal: read_jsonl returns empty for missing file", () => {
  const rows = read_jsonl("/nonexistent/path.jsonl");
  assert.deepEqual(rows, []);
});

// ── registry.js ───────────────────────────────────────────────────────────

test("registry: loadFleet parses fleet.yaml with 10 roles", () => {
  const fleet = loadFleet(defaultFleetYaml());
  assert.equal(fleet.roles.length, 10);
  assert.equal(fleet.fleetDailyUsd, 10.0);
  assert.equal(fleet.verificationShareMin, 0.20);
});

test("registry: validateFleet passes for valid 10-role fleet", () => {
  const fleet = loadFleet(defaultFleetYaml());
  const errors = validateFleet(fleet);
  assert.equal(errors.length, 0, `expected no errors, got: ${errors.join(", ")}`);
});

test("registry: validateFleet catches 5th standing role", () => {
  const fleet = loadFleet(defaultFleetYaml());
  fleet.roles.push(
    new Role({
      id: "extra",
      name: "Extra",
      activation: "standing",
      humanOwner: "test",
      autonomyMax: "L1",
      dailyBudgetUsd: 0.5,
      scorecard_dim: "test",
      cadence: ["C1"],
    }),
  );
  const errors = validateFleet(fleet);
  assert.ok(errors.some((e) => e.startsWith("STANDING_LIMIT")));
});

test("registry: validateFleet catches L3 role", () => {
  const fleet = loadFleet(defaultFleetYaml());
  fleet.roles.push(
    new Role({
      id: "l3role",
      name: "L3 Role",
      activation: "on-demand",
      humanOwner: "test",
      autonomyMax: "L3",
      dailyBudgetUsd: 0.5,
      scorecard_dim: null,
      cadence: ["C0"],
    }),
  );
  const errors = validateFleet(fleet);
  assert.ok(errors.includes("ROLE_L3_FORBIDDEN:l3role"));
});

test("registry: validateFleet catches judge not L0", () => {
  const fleet = loadFleet(defaultFleetYaml());
  fleet.roles.push(
    new Role({
      id: "badjudge",
      name: "Bad Judge",
      activation: "judge",
      humanOwner: "test",
      autonomyMax: "L1",
      dailyBudgetUsd: 0.5,
      scorecard_dim: null,
      cadence: ["C1"],
    }),
  );
  const errors = validateFleet(fleet);
  assert.ok(errors.includes("JUDGE_NOT_L0:badjudge"));
});

test("registry: checkPermission rejects L3 request", () => {
  const fleet = loadFleet(defaultFleetYaml());
  const result = checkPermission(fleet, "ningque", "L3", "", "read");
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, "L3_FORBIDDEN");
});

test("registry: checkPermission rejects constraint plane access", () => {
  const fleet = loadFleet(defaultFleetYaml());
  const result = checkPermission(fleet, "ningque", "L2", "fleet/fleet.yaml", "read");
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, "CONSTRAINT_PLANE_READONLY");
  assert.equal(result.requiresHuman, true);
});

test("registry: checkPermission rejects human-only actions", () => {
  const fleet = loadFleet(defaultFleetYaml());
  const result = checkPermission(fleet, "ningque", "L2", "", "deploy_prod");
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, "HUMAN_ONLY");
  assert.equal(result.requiresHuman, true);
});

test("registry: checkPermission allows valid read", () => {
  const fleet = loadFleet(defaultFleetYaml());
  const result = checkPermission(fleet, "ningque", "L2", "src/some/file.js", "read");
  assert.equal(result.allowed, true);
  assert.equal(result.reasonCode, "ALLOWED");
});

test("registry: checkPermission fails closed when role.autonomyMax is missing", () => {
  const fleet = loadFleet(defaultFleetYaml());
  fleet.roles.push(
    new Role({
      id: "noautonomy",
      name: "No Autonomy",
      activation: "on-demand",
      humanOwner: "test",
      autonomyMax: "",
      dailyBudgetUsd: 0.5,
      scorecard_dim: null,
      cadence: ["C1"],
    }),
  );
  // A missing autonomyMax has no rank, so `AUTONOMY_RANK[""] ?? 0` must yield 0
  // and any positive requested autonomy must be denied — never fail open.
  const result = checkPermission(fleet, "noautonomy", "L1", "", "read");
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, "AUTONOMY_EXCEEDED");
});

test("registry: isConstraintPlane matches protected paths", () => {
  assert.equal(isConstraintPlane("fleet/fleet.yaml"), true);
  assert.equal(isConstraintPlane("opencode.jsonc"), true);
  assert.equal(isConstraintPlane("src/agents/harness/security/scope.py"), true);
  assert.equal(isConstraintPlane("src/index.js"), false);
  assert.equal(isConstraintPlane("skills/poteto-mode/SKILL.md"), false);
});

test("registry: standingCount and judgeCount", () => {
  const fleet = loadFleet(defaultFleetYaml());
  assert.equal(standingCount(fleet), 4);
  assert.equal(judgeCount(fleet), 1);
});

test("registry: loadFleet throws FleetError for missing file", () => {
  assert.throws(() => loadFleet("/nonexistent/fleet.yaml"), FleetError);
});

// ── sessions.js ───────────────────────────────────────────────────────────

test("sessions: claim returns ok for free files", () => {
  const root = mkdtempSync(join(tmpdir(), "fleet-sessions-"));
  const r = new SessionRegistry(root);
  const result = r.claim("s1", ["src/a.py"], { terminal_id: "t1", base_branch: "dev/ningque" });
  assert.equal(result.ok, true);
  assert.equal(result.conflicts.length, 0);
});

test("sessions: claim returns conflict for files owned by another active session", () => {
  const root = mkdtempSync(join(tmpdir(), "fleet-sessions-"));
  const r = new SessionRegistry(root);
  r.claim("s1", ["src/a.py"], { terminal_id: "t1" });
  const result = r.claim("s2", ["src/a.py"], { terminal_id: "t2" });
  assert.equal(result.ok, false);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].file, "src/a.py");
  assert.equal(result.conflicts[0].owner, "s1");
});

test("sessions: ownerOf returns the claiming session", () => {
  const root = mkdtempSync(join(tmpdir(), "fleet-sessions-"));
  const r = new SessionRegistry(root);
  r.claim("s1", ["src/a.py", "src/b.py"]);
  assert.equal(r.ownerOf("src/a.py"), "s1");
  assert.equal(r.ownerOf("src/b.py"), "s1");
  assert.equal(r.ownerOf("src/c.py"), null);
});

test("sessions: release marks session committed and frees claims", () => {
  const root = mkdtempSync(join(tmpdir(), "fleet-sessions-"));
  const r = new SessionRegistry(root);
  r.claim("s1", ["src/a.py"]);
  r.release("s1");
  // After release, the file is no longer owned by an active session
  assert.equal(r.ownerOf("src/a.py"), null);
  // Another session can now claim it
  const result = r.claim("s2", ["src/a.py"]);
  assert.equal(result.ok, true);
});

test("sessions: heartbeat refreshes heartbeat_at", () => {
  const root = mkdtempSync(join(tmpdir(), "fleet-sessions-"));
  const r = new SessionRegistry(root);
  r.claim("s1", ["src/a.py"]);
  const before = r.list().find((m) => m.session_id === "s1").heartbeat_at;
  // Sleep briefly so the timestamp differs (Atomics.wait blocks the main thread)
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  r.heartbeat("s1");
  const after = r.list().find((m) => m.session_id === "s1").heartbeat_at;
  assert.notEqual(before, after);
});

test("sessions: sweep removes stale sessions and releases claims", () => {
  const root = mkdtempSync(join(tmpdir(), "fleet-sessions-"));
  const r = new SessionRegistry(root);
  r.claim("s1", ["src/a.py"]);
  // Manually set the manifest's heartbeat to the past so sweep(0) catches it
  const manifestPath = join(root, "sessions", "s1", "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.heartbeat_at = new Date(Date.now() - 60000).toISOString(); // 1 min ago
  atomic_write(manifestPath, JSON.stringify(manifest));
  // sweep with ttl=0 removes it (heartbeat is in the past)
  const removed = r.sweep(0);
  assert.ok(removed.includes("s1"));
  // After sweep, the file is no longer owned by an active session
  assert.equal(r.ownerOf("src/a.py"), null);
});

test("sessions: list returns all sessions with status", () => {
  const root = mkdtempSync(join(tmpdir(), "fleet-sessions-"));
  const r = new SessionRegistry(root);
  r.claim("s1", ["src/a.py"]);
  r.claim("s2", ["src/b.py"]);
  r.release("s1");
  const list = r.list();
  const s1 = list.find((m) => m.session_id === "s1");
  const s2 = list.find((m) => m.session_id === "s2");
  assert.equal(s1.status, "committed");
  assert.equal(s2.status, "active");
});
