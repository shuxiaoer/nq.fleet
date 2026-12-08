import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = process.cwd();
const node = process.execPath;

function run(cmd, args, options = {}) {
  return spawnSync(cmd, args, { encoding: "utf8", ...options });
}

test("statechart loads and reports its usage (no JVM or Lean needed)", () => {
  const result = run(node, ["skills/statechart/scripts/statechart.ts"], { cwd: root });
  assert.equal(result.status, 2);
  assert.match(result.stderr + result.stdout, /statechart SPEC\.tla/);
});

test("worktree-audit prints its help and exits 0", () => {
  const result = run("bash", ["skills/poteto-mode/scripts/worktree-audit.sh", "--help"], { cwd: root });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Read-only worktree prune audit/);
});

test("show-me-your-work log.sh writes a spreadsheet-safe TSV", () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-log-"));
  const log = join(dir, "decision.tsv");
  const result = run(
    "bash",
    ["skills/show-me-your-work/scripts/log.sh", log, "phase", "=formula", "why", "evidence", "kept"],
    { cwd: root },
  );
  assert.equal(result.status, 0, result.stderr);
  const lines = readFileSync(log, "utf8").trimEnd().split("\n");
  assert.equal(lines[0], "ts\tphase\tdecision\twhy\tevidence\tresult");
  assert.match(lines[1], /'=formula/);
});

test("watch-pr runs on node and prints usage", () => {
  const result = run(node, ["skills/poteto-mode/scripts/watch-pr/watch-pr", "--help"], { cwd: root });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout + result.stderr, /watch-pr|Watch one pull request/i);
});
