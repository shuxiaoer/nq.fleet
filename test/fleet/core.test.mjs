import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AUTONOMY_RANK, AUTONOMY_NAMES } from "../../fleet/scope.js";
import { ReceiptLedger, verify, chain_valid } from "../../fleet/receipt.js";
import { atomic_write, append_jsonl, read_jsonl } from "../../fleet/journal.js";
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
