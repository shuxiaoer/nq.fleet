import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ctl } from "../../fleet/mergectl.mjs";
import { newRun } from "../../fleet/ledger.js";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "mergectl-"));
}

function docPr(overrides = {}) {
  return {
    number: 5,
    repo: "ontonexus",
    title: "docs",
    body: "",
    files: ["docs/readme.md"],
    commitSha: "abc123",
    ...overrides,
  };
}

function passEvidence(overrides = {}) {
  return {
    verdict: "PASS",
    authorFamily: "pangu",
    judgeFamily: "anthropic",
    ciOk: true,
    evidenceIndex: true,
    hasSecrets: false,
    ...overrides,
  };
}

function writeConfig(ws, config) {
  mkdirSync(join(ws, "fleet"), { recursive: true });
  writeFileSync(join(ws, "fleet", "merge-policy.json"), JSON.stringify(config, null, 2));
}

function enabledConfig(repos = ["ontonexus"]) {
  return {
    version: 1,
    auto_merge: { enabled: true, repos, classes: ["doc", "test", "dep"] },
    capacity: { cycle_hours: 12, wip_target: 48 },
    rollback: { command: "git revert --no-edit {sha}" },
  };
}

// ── classify ────────────────────────────────────────────────────────────────

test("classify: prints cls/klass/reasons and a JSON line", () => {
  const ws = tempDir();
  const out = ctl(["classify", "--pr", JSON.stringify(docPr())], { workspace: ws });
  assert.match(out, /cls: A/);
  assert.match(out, /klass: doc/);
  assert.match(out, /reasons: all changed files are docs/);
  assert.match(out, /"klass":"doc"/);
});

test("classify: accepts @file for --pr", () => {
  const ws = tempDir();
  const prFile = join(ws, "pr.json");
  writeFileSync(prFile, JSON.stringify(docPr()));
  const out = ctl(["classify", "--pr", `@${prFile}`], { workspace: ws });
  assert.match(out, /klass: doc/);
});

// ── decide ──────────────────────────────────────────────────────────────────

test("decide: prints decision, reasons, and rollback command", () => {
  const ws = tempDir();
  const out = ctl(["decide", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence())], { workspace: ws });
  assert.match(out, /decision: ALLOW_AUTO/);
  assert.match(out, /rollback: git revert --no-edit abc123/);
});

test("decide: BLOCK surfaces the block reason", () => {
  const ws = tempDir();
  const out = ctl(["decide", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify({ verdict: "FAIL" })], { workspace: ws });
  assert.match(out, /decision: BLOCK/);
  assert.match(out, /blocked: verdict is FAIL, not PASS/);
});

// ── capacity ────────────────────────────────────────────────────────────────

test("capacity: prints measured maxAutoPrs from args", () => {
  const ws = tempDir();
  const out = ctl(["capacity", "--auto-open", "3", "--cycle-hours", "24", "--wip-target", "48"], { workspace: ws });
  assert.match(out, /maxAutoPrs: 2/);
  assert.match(out, /autoOpen: 3/);
  assert.match(out, /cycleHours: 24/);
  assert.match(out, /wipTarget: 48/);
});

test("capacity: defaults to cycleHours 12 and wipTarget 48", () => {
  const ws = tempDir();
  const out = ctl(["capacity"], { workspace: ws });
  assert.match(out, /maxAutoPrs: 4/);
  assert.match(out, /cycleHours: 12/);
  assert.match(out, /wipTarget: 48/);
});

// ── rollback ────────────────────────────────────────────────────────────────

test("rollback: prints plan and command with a sha", () => {
  const ws = tempDir();
  const out = ctl(["rollback", "--pr", JSON.stringify(docPr({ commitSha: "abc123" }))], { workspace: ws });
  assert.match(out, /ok: true/);
  assert.match(out, /command: git revert --no-edit abc123/);
});

test("rollback: missing sha returns ok false", () => {
  const ws = tempDir();
  const out = ctl(["rollback", "--pr", JSON.stringify(docPr({ commitSha: "" }))], { workspace: ws });
  assert.match(out, /ok: false/);
  assert.match(out, /notes: missing commit sha/);
});

// ── apply gates ─────────────────────────────────────────────────────────────

test("apply: dry-run prints the exact command and does not call the runner", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  let calls = 0;
  const runCmd = () => {
    calls += 1;
    return { code: 0, stdout: "", stderr: "" };
  };
  const out = ctl(
    ["apply", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence()), "--repo", "ontonexus"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /DRY-RUN: gh pr merge 5 --auto --squash/);
  assert.equal(calls, 0);
});

test("apply: disabled config denies even for ALLOW_AUTO", () => {
  const ws = tempDir(); // no config -> defaults (enabled false)
  let calls = 0;
  const runCmd = () => {
    calls += 1;
    return { code: 0, stdout: "", stderr: "" };
  };
  const out = ctl(
    ["apply", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence()), "--repo", "ontonexus", "--yes"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /apply denied: auto_merge.enabled is false/);
  assert.equal(calls, 0);
});

test("apply: enabled + ALLOW_AUTO + --yes runs the runner", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  const calls = [];
  const runCmd = (file, args, opts) => {
    calls.push({ file, args, opts });
    return { code: 0, stdout: "merged pr 5", stderr: "" };
  };
  const out = ctl(
    ["apply", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence()), "--repo", "ontonexus", "--yes"],
    { workspace: ws, runCmd },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].file, "gh");
  assert.deepEqual(calls[0].args, ["pr", "merge", "5", "--auto", "--squash"]);
  assert.equal(calls[0].opts.cwd, join(ws, "ontonexus"));
  assert.match(out, /apply: gh pr merge 5 --auto --squash/);
  assert.match(out, /exit: 0/);
});

test("apply: BLOCK denies and does not run", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  let calls = 0;
  const runCmd = () => {
    calls += 1;
    return { code: 0, stdout: "", stderr: "" };
  };
  const out = ctl(
    ["apply", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence({ verdict: "FAIL" })), "--repo", "ontonexus", "--yes"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /apply denied: BLOCK/);
  assert.equal(calls, 0);
});

test("apply: HOLD_HUMAN denies and does not run", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  let calls = 0;
  const runCmd = () => {
    calls += 1;
    return { code: 0, stdout: "", stderr: "" };
  };
  const feature = { number: 6, repo: "ontonexus", title: "feat", body: "", files: ["src/component.tsx"], commitSha: "def456" };
  const out = ctl(
    ["apply", "--pr", JSON.stringify(feature), "--evidence", JSON.stringify(passEvidence()), "--repo", "ontonexus", "--yes"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /apply denied: HOLD_HUMAN/);
  assert.equal(calls, 0);
});

test("apply: repo not in allowlist denies", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig(["ontonexus"]));
  let calls = 0;
  const runCmd = () => {
    calls += 1;
    return { code: 0, stdout: "", stderr: "" };
  };
  const out = ctl(
    ["apply", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence()), "--repo", "otherrepo", "--yes"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /apply denied: repo "otherrepo" is not in auto_merge.repos/);
  assert.equal(calls, 0);
});

test("apply: failing runner throws (exit non-zero)", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  const runCmd = () => ({ code: 1, stdout: "", stderr: "gh: pull request not found" });
  assert.throws(
    () => ctl(["apply", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence()), "--repo", "ontonexus", "--yes"], { workspace: ws, runCmd }),
    /exit 1/,
  );
});

// ── record ──────────────────────────────────────────────────────────────────

test("record: decide writes evidence index and action with a receipt hash", () => {
  const ws = tempDir();
  const runDir = newRun({ roleId: "test", goal: "test", root: join(ws, ".fleet", "runs") });
  const out = ctl(
    ["decide", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence()), "--record", runDir],
    { workspace: ws },
  );
  assert.match(out, /recorded: [0-9a-f]{64}/);

  const evidenceIndex = readFileSync(join(runDir, "evidence", "index.jsonl"), "utf8");
  const evidenceLines = evidenceIndex.split("\n").filter(Boolean);
  assert.ok(evidenceLines.length > 0, "evidence index should have a receipt line");
  const evidenceLine = JSON.parse(evidenceLines[0]);
  assert.equal(evidenceLine.kind, "receipt");
  assert.match(evidenceLine.hash, /^[0-9a-f]{64}$/);

  const actions = readFileSync(join(runDir, "actions.jsonl"), "utf8");
  assert.match(actions, /mergectl-decide/);
});

test("record: missing run dir returns an actionable error, no crash", () => {
  const ws = tempDir();
  const out = ctl(
    ["decide", "--pr", JSON.stringify(docPr()), "--evidence", JSON.stringify(passEvidence()), "--record", join(ws, "nope")],
    { workspace: ws },
  );
  assert.match(out, /record run dir not found/);
});

// ── status / config defaults ────────────────────────────────────────────────

test("status: defaults when the explicit config is missing", () => {
  const ws = tempDir();
  const out = ctl(["status", "--config", join(ws, "no-policy.json")], { workspace: ws });
  assert.match(out, /config: defaults/);
  assert.match(out, /auto_merge.enabled: false/);
  assert.match(out, /auto_merge.repos: ontonexus, ontoloom, public-safety-suite, nq.fleet/);
  assert.match(out, /maxAutoPrs \(measured\): 4/);
});

test("status: reads the workspace config file", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig(["a", "b"]));
  const out = ctl(["status"], { workspace: ws });
  assert.match(out, /auto_merge.enabled: true/);
  assert.match(out, /auto_merge.repos: a, b/);
});

// ── error handling ──────────────────────────────────────────────────────────

test("classify: invalid JSON returns an error, no throw", () => {
  const ws = tempDir();
  const out = ctl(["classify", "--pr", "{not json"], { workspace: ws });
  assert.match(out, /mergectl error: --pr is not valid JSON/);
});

test("unknown command returns a usage error", () => {
  const ws = tempDir();
  const out = ctl(["bogus"], { workspace: ws });
  assert.match(out, /unknown command: bogus/);
});

// ── batch ────────────────────────────────────────────────────────────────────

function batchPayload(runs) {
  return JSON.stringify({ runs });
}

test("batch: dry-run prints decision + command, never calls the runner, no merged claim", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  let calls = 0;
  const runCmd = () => {
    calls += 1;
    return { code: 0, stdout: "merged", stderr: "" };
  };
  const out = ctl(
    ["batch", "--batch", batchPayload([
      { pr: docPr(), evidence: passEvidence() },
      { pr: docPr({ number: 7 }), evidence: passEvidence() },
    ]), "--repo", "ontonexus"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /batch: 2 total \/ 0 merged \/ 0 denied \/ 0 failed/);
  assert.match(out, /ontonexus\/5: decision/);
  assert.match(out, /ontonexus\/7: decision/);
  assert.match(out, /command: gh pr merge 5 --auto --squash/);
  assert.equal(calls, 0);
});

test("batch: bare array + enabled + ALLOW_AUTO + --yes runs 2 and merges 2", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  const calls = [];
  const runCmd = (file, args, opts) => {
    calls.push({ file, args, opts });
    return { code: 0, stdout: "merged", stderr: "" };
  };
  const out = ctl(
    ["batch", "--batch", JSON.stringify([
      { pr: docPr(), evidence: passEvidence() },
      { pr: docPr({ number: 7 }), evidence: passEvidence() },
    ]), "--repo", "ontonexus", "--yes"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /batch: 2 total \/ 2 merged \/ 0 denied \/ 0 failed/);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].file, "gh");
  assert.deepEqual(calls[0].args, ["pr", "merge", "5", "--auto", "--squash"]);
  assert.deepEqual(calls[1].args, ["pr", "merge", "7", "--auto", "--squash"]);
  assert.equal(calls[0].opts.cwd, join(ws, "ontonexus"));
});

test("batch: one BLOCK skips run, one runner failure continues; failed=1, non-zero exit", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  const calls = [];
  const runCmd = () => {
    calls.push({});
    return { code: 1, stdout: "", stderr: "gh: pull request not found" };
  };
  const payload = batchPayload([
    { pr: docPr({ number: 5 }), evidence: passEvidence({ verdict: "FAIL" }) },
    { pr: docPr({ number: 7 }), evidence: passEvidence() },
  ]);
  assert.throws(
    () => ctl(["batch", "--batch", payload, "--repo", "ontonexus", "--yes"], { workspace: ws, runCmd }),
    (error) => {
      assert.equal(error.exitCode, 1);
      assert.match(error.output, /batch: 2 total \/ 0 merged \/ 1 denied \/ 1 failed/);
      assert.match(error.output, /ontonexus\/5: denied/);
      assert.match(error.output, /ontonexus\/7: failed/);
      assert.match(error.output, /exit: 1: gh: pull request not found/);
      return true;
    },
  );
  assert.equal(calls.length, 1);
});

test("batch: repo not allowlisted denies without running", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig(["ontonexus"]));
  let calls = 0;
  const runCmd = () => {
    calls += 1;
    return { code: 0, stdout: "", stderr: "" };
  };
  const out = ctl(
    ["batch", "--batch", batchPayload([{ pr: docPr({ repo: "otherrepo" }), evidence: passEvidence() }]), "--repo", "ontonexus", "--yes"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /batch: 1 total \/ 0 merged \/ 1 denied \/ 0 failed/);
  assert.match(out, /otherrepo\/5: denied/);
  assert.match(out, /refusal: apply denied: repo "otherrepo" is not in auto_merge\.repos/);
  assert.equal(calls, 0);
});

test("batch: pr without repo falls back to --repo", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig(["fallback"]));
  const calls = [];
  const runCmd = (file, args, opts) => {
    calls.push(opts);
    return { code: 0, stdout: "", stderr: "" };
  };
  const pr = { number: 9, title: "docs", body: "", files: ["docs/a.md"], commitSha: "abc" };
  const out = ctl(
    ["batch", "--batch", batchPayload([{ pr, evidence: passEvidence() }]), "--repo", "fallback", "--yes"],
    { workspace: ws, runCmd },
  );
  assert.match(out, /fallback\/9: merged/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cwd, join(ws, "fallback"));
});

test("batch: --record writes one receipt per entry", () => {
  const ws = tempDir();
  writeConfig(ws, enabledConfig());
  const runDir = newRun({ roleId: "test", goal: "batch", root: join(ws, ".fleet", "runs") });
  const runCmd = () => ({ code: 0, stdout: "merged", stderr: "" });
  const out = ctl(
    ["batch", "--batch", batchPayload([
      { pr: docPr(), evidence: passEvidence() },
      { pr: docPr({ number: 7 }), evidence: passEvidence() },
    ]), "--repo", "ontonexus", "--yes", "--record", runDir],
    { workspace: ws, runCmd },
  );
  assert.match(out, /2 merged/);

  const evidenceIndex = readFileSync(join(runDir, "evidence", "index.jsonl"), "utf8");
  const evidenceLines = evidenceIndex.split("\n").filter(Boolean);
  assert.equal(evidenceLines.length, 2);
  for (const line of evidenceLines) {
    const rec = JSON.parse(line);
    assert.equal(rec.kind, "receipt");
    assert.match(rec.hash, /^[0-9a-f]{64}$/);
  }

  const actions = readFileSync(join(runDir, "actions.jsonl"), "utf8");
  const actionLines = actions.split("\n").filter(Boolean);
  assert.equal(actionLines.length, 2);
  for (const line of actionLines) {
    assert.match(line, /mergectl-apply/);
  }
});

test("batch: invalid payload returns an error, no throw", () => {
  const ws = tempDir();
  const out = ctl(["batch", "--batch", JSON.stringify({ foo: 1 }), "--repo", "x"], { workspace: ws });
  assert.match(out, /mergectl error: --batch must be a JSON array or \{ runs: \[\.\.\.\] \}/);
});

test("batch: empty runs returns a clear empty summary", () => {
  const ws = tempDir();
  const out = ctl(["batch", "--batch", batchPayload([]), "--repo", "x"], { workspace: ws });
  assert.match(out, /batch: 0 total \/ 0 merged \/ 0 denied \/ 0 failed/);
});
