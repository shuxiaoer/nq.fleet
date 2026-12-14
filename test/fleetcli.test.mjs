import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));
const cli = join(repo, "tools", "nq.fleetcli", "nq.fleetcli.py");
const toolsDir = join(repo, "tools", "nq.fleetcli");

// The guardrail engine is the whole point of nq.fleetcli, so these tests drive
// the real dispatcher against a throwaway workspace instead of re-implementing
// the predicate in JS. A JS re-implementation would pass while the Python
// guard was broken, which is exactly the failure these tests exist to catch.

function tempWorkspace({ mode = "source", classification = "company-upstream" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fleetcli-"));
  mkdirSync(join(dir, "repos", "repo-a"), { recursive: true });
  writeFileSync(
    join(dir, "workspace.yaml"),
    [
      'version: "1"',
      `root: "${dir}"`,
      "pythonpath: []",
      "",
      "repos:",
      "  - id: repo-a",
      "    local: repos/repo-a",
      "    github: shuxiaoer/repo-a",
      "    role: kernel",
      `    classification: ${classification}`,
      `    mode: ${mode}`,
      "",
    ].join("\n"),
  );
  return dir;
}

function runCli(workspaceDir, args, extraEnv = {}) {
  // CI + no tty forces the irreversible path to demand --yes, so the refusal
  // case is deterministic rather than depending on how the test host is run.
  return spawnSync("python3", [cli, ...args], {
    cwd: workspaceDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "1",
      NF_CONFIG: join(workspaceDir, "workspace.yaml"),
      NF_QUIET: "1",
      PYTHONDONTWRITEBYTECODE: "1",
      ...extraEnv,
    },
  });
}

test("fleetcli: lists every repo id from the routing table", () => {
  const dir = tempWorkspace();
  const r = runCli(dir, ["list"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /repo-a/, "the declared id is printed");
  assert.match(r.stdout, /ID/, "the table header is printed");
});

test("fleetcli: which reports the resolved path and read-only flag", () => {
  const dir = tempWorkspace({ mode: "reference-readonly" });
  const r = runCli(dir, ["which", "repo-a"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`path=${join(dir, "repos", "repo-a")}`));
  assert.match(r.stdout, /readonly=True/);
  assert.match(r.stdout, /classification=company-upstream/);
});

test("fleetcli: a read-only repo refuses a write with exit 2", () => {
  const dir = tempWorkspace({ mode: "reference-readonly" });
  const r = runCli(dir, ["repo-a", "--", "rm", "-rf", ".cache"]);
  assert.equal(r.status, 2, "readonly write is blocked");
  assert.match(r.stderr, /只读仓 repo-a .* 拒绝写操作/);
  assert.match(r.stderr, /--force --yes/, "the escape hatch is spelled out");
});

test("fleetcli: a read-only repo still allows reads", () => {
  const dir = tempWorkspace({ mode: "reference-readonly" });
  const r = runCli(dir, ["repo-a", "--", "ls"]);
  assert.equal(r.status, 0, "read-only guard does not block reads");
});

test("fleetcli: a source repo allows writes", () => {
  const dir = tempWorkspace({ mode: "source" });
  const target = join(dir, "repos", "repo-a", "probe.txt");
  const r = runCli(dir, ["repo-a", "--", "touch", "probe.txt"]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(readFileSync(target, "utf8") !== undefined, "the write landed in the repo dir");
});

test("fleetcli: an irreversible action is refused without --yes in CI (exit 3)", () => {
  const dir = tempWorkspace();
  const r = runCli(dir, ["repo-a", "--", "git", "push", "--force"]);
  assert.equal(r.status, 3, "irreversible action refused");
  assert.match(r.stderr, /非交互环境且未加 --yes/);
  assert.match(r.stderr, /已拒绝执行/);
});

test("fleetcli: --yes lets an irreversible action through and dry-run reports it", () => {
  const dir = tempWorkspace();
  const r = runCli(dir, ["--yes", "--dry-run", "repo-a", "--", "git", "push", "--force"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /不可逆动作已批准: force-push/);
  assert.match(r.stdout, /不可逆=force-push 到远端/);
});

test("fleetcli: pushing a company repo to a personal remote warns but does not block", () => {
  const dir = tempWorkspace({ classification: "company-internal" });
  const r = runCli(dir, ["--yes", "--dry-run", "repo-a", "--", "git", "push"]);
  assert.equal(r.status, 0, "a leak warning must not become a hard block");
  assert.match(r.stderr, /\[WARN\] classification=company-internal 但远端是个人公开账号/);
});

test("fleetcli: options after the id are passed through verbatim", () => {
  const dir = tempWorkspace();
  // --force belongs to git here. If the dispatcher swallowed it as its own
  // option, the guard would not classify the command as force-push and the
  // run would proceed (exit 0) instead of refusing (exit 3).
  const r = runCli(dir, ["--dry-run", "repo-a", "--", "git", "push", "--force"]);
  assert.equal(r.status, 3, "the guard still saw git push --force");
  assert.match(r.stderr, /已拒绝执行/, "and refused it in CI");
});

test("fleetcli: PYTHONPATH injection is deduplicated", () => {
  const dir = mkdtempSync(join(tmpdir(), "fleetcli-env-"));
  const srcA = join(dir, "a", "src");
  const srcB = join(dir, "b", "src");
  mkdirSync(srcA, { recursive: true });
  mkdirSync(srcB, { recursive: true });
  writeFileSync(
    join(dir, "workspace.yaml"),
    [
      'version: "1"',
      `root: "${dir}"`,
      "pythonpath: [a/src, b/src, a/src]",
      "repos:",
      "  - id: repo-a",
      "    local: a",
      "",
    ].join("\n"),
  );
  // The parent already exports a/src, which is what produced the doubled
  // PYTHONPATH in the real workspace.
  const r = spawnSync("python3", [cli, "--dry-run", "repo-a", "--", "true"], {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "1",
      NF_QUIET: "1",
      NF_CONFIG: join(dir, "workspace.yaml"),
      PYTHONPATH: srcA,
    },
  });
  assert.equal(r.status, 0, r.stderr);
  const line = r.stdout.split("\n").find((l) => l.includes("PYTHONPATH="));
  assert.ok(line, "the dry-run prints PYTHONPATH");
  const entries = line.split("PYTHONPATH=")[1].trim().split(":");
  assert.equal(entries.filter((e) => e === srcA).length, 1, "a/src appears once");
  assert.ok(entries.includes(srcB), "b/src is still injected");
  assert.equal(entries[0], srcA, "the workspace's first entry leads");
  assert.equal(entries.length, 2, "no duplicate survives the merge");
});

test("fleetcli: an unknown id fails with the available ids", () => {
  const dir = tempWorkspace();
  const r = runCli(dir, ["nope", "--", "ls"]);
  assert.equal(r.status, 2, "unknown id is a usage error");
  assert.match(r.stderr, /未知仓库 id/);
  assert.match(r.stderr, /repo-a/);
});

test("fleetcli: install-cli.mjs lays down the dispatcher, alias and zsh entry", () => {
  const bin = mkdtempSync(join(tmpdir(), "fleetcli-bin-"));
  const r = spawnSync(process.execPath, [join(repo, "scripts", "install-cli.mjs")], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, NF_BIN_DIR: bin },
  });
  assert.equal(r.status, 0, r.stderr);
  for (const f of ["nq.fleetcli", "nq.fleetcli.zsh"]) {
    assert.ok(readFileSync(join(bin, f), "utf8").length > 0, `${f} installed`);
  }
  const link = readFileSync(join(bin, "nf"), "utf8");
  assert.match(link, /nq.fleetcli/, "the nf alias points at the dispatcher");
  // Re-running must not fail on the existing symlink.
  const again = spawnSync(process.execPath, [join(repo, "scripts", "install-cli.mjs")], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, NF_BIN_DIR: bin },
  });
  assert.equal(again.status, 0, "installer is idempotent: " + again.stderr);
});

// A fresh developer's first run: --init must turn a directory of clones into a
// routing table the CLI can actually read, without the developer hand-writing YAML.
test("install-cli --init: discovers repos and writes a workspace.yaml the CLI accepts", () => {
  const root = mkdtempSync(join(tmpdir(), "fleetcli-init-"));
  for (const name of ["ontonexus", "health-suite"]) {
    mkdirSync(join(root, name, ".git"), { recursive: true });
    mkdirSync(join(root, name, "src"), { recursive: true });
  }
  mkdirSync(join(root, "ontonexus", ".venv", "bin"), { recursive: true });
  writeFileSync(join(root, "ontonexus", ".venv", "bin", "python"), "", "utf8");
  // A nested clone must keep its relative path, and a non-repo must be skipped.
  mkdirSync(join(root, "watchface", "niuma-box", ".git"), { recursive: true });
  mkdirSync(join(root, "not-a-repo"), { recursive: true });

  const bin = mkdtempSync(join(tmpdir(), "fleetcli-init-bin-"));
  const cfg = join(root, "workspace.yaml");
  const r = spawnSync(
    process.execPath,
    [join(repo, "scripts", "install-cli.mjs"), "--init", "--root", root],
    {
      cwd: repo,
      encoding: "utf8",
      env: { ...process.env, NF_BIN_DIR: bin, NF_CONFIG: cfg },
    },
  );
  assert.equal(r.status, 0, r.stderr);

  const yaml = readFileSync(cfg, "utf8");
  assert.match(yaml, new RegExp(`root: ${root}`));
  assert.match(yaml, /- id: ontonexus/);
  assert.match(yaml, /local: watchface\/niuma-box/, "nested clone keeps its relative path");
  assert.ok(!/- id: not-a-repo/.test(yaml), "a directory without .git is skipped");
  assert.match(yaml, /interpreter: ontonexus\/\.venv\/bin\/python/);
  assert.match(yaml, /pythonpath: \[[^\]]*ontonexus\/src/);
  assert.match(yaml, /pythonpath: \[[^\]]*health-suite\/src/);

  // The written table must be loadable by the CLI itself.
  const list = spawnSync("python3", [cli, "list"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, CI: "1", NF_QUIET: "1", NF_CONFIG: cfg },
  });
  assert.equal(list.status, 0, list.stderr);
  for (const id of ["ontonexus", "health-suite", "niuma-box"]) {
    assert.ok(list.stdout.includes(id), `${id} is routable`);
  }
});

test("install-cli --init: refuses to overwrite an existing config without --force", () => {
  const root = mkdtempSync(join(tmpdir(), "fleetcli-init2-"));
  mkdirSync(join(root, "a", ".git"), { recursive: true });
  const cfg = join(root, "workspace.yaml");
  writeFileSync(cfg, "version: \"1\"\n", "utf8");
  const bin = mkdtempSync(join(tmpdir(), "fleetcli-init2-bin-"));
  const r = spawnSync(
    process.execPath,
    [join(repo, "scripts", "install-cli.mjs"), "--init", "--root", root],
    {
      cwd: repo,
      encoding: "utf8",
      env: { ...process.env, NF_BIN_DIR: bin, NF_CONFIG: cfg },
    },
  );
  assert.equal(r.status, 1, "clobbering is refused");
  assert.match(r.stderr, /already exists/);
  assert.equal(readFileSync(cfg, "utf8"), "version: \"1\"\n", "the file is untouched");
});

// ── repo 机械走 CLI（fleet=brain, CLI=hands）──────────────────────────────
// merge-watch / PR 解释 / gh 查询已移到 tools/nq.fleetcli（Python）。这些测试
// 驱动真实 CLI 子命令（stub workspace，无真 gh / 飞书），证明新命令可用且形状正确。

test("fleetcli merge-status --json returns {ok, prs} shape", () => {
  const dir = tempWorkspace();
  const r = runCli(dir, ["merge-status", "--json"]);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(r.stdout);
  assert.equal(typeof data.ok, "boolean", "ok is a boolean");
  assert.ok(Array.isArray(data.prs), "prs is an array");
  assert.deepEqual(data.prs, [], "stub repo has no open PRs");
});

test("fleetcli merge-status --repos resolves ids to paths", () => {
  const dir = tempWorkspace();
  const r = runCli(dir, ["merge-status", "--json", "--repos", "repo-a"]);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(r.stdout);
  assert.equal(data.ok, true);
  assert.ok(Array.isArray(data.prs));
});

test("fleetcli merge-status --repos unknown id fails with exit 2", () => {
  const dir = tempWorkspace();
  const r = runCli(dir, ["merge-status", "--json", "--repos", "nope"]);
  assert.equal(r.status, 2, "unknown id is a usage error");
  assert.match(r.stderr, /未知仓库 id/);
});

test("fleetcli auto-backlog --json returns {ok, prs, backlog, stale} shape", () => {
  const dir = tempWorkspace();
  const r = runCli(dir, ["auto-backlog", "--json"]);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(r.stdout);
  assert.equal(typeof data.ok, "boolean");
  assert.ok(Array.isArray(data.prs));
  assert.equal(typeof data.backlog, "number");
  assert.equal(typeof data.stale, "number");
  assert.equal(typeof data.writer_allowed, "boolean");
  assert.ok(typeof data.reason_code === "string", "reason_code is a string");
});

test("fleetcli merge-watch --dry-run writes the ack ledger", () => {
  const dir = tempWorkspace();
  const ack = join(dir, "ack.json");
  const r = runCli(dir, ["merge-watch", "--dry-run", "--json", "--ack-path", ack]);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(r.stdout);
  assert.equal(data.status, "OK");
  assert.equal(data.outstanding, 0);
  const ledger = JSON.parse(readFileSync(ack, "utf8"));
  assert.deepEqual(ledger, { prs: {} }, "dry-run sweep writes an empty ledger");
});

// Python 单元测试：plan_merge_push 的退避 / 升级 / 销账（stub ledger，无 gh）。
// 这些行为原由 test/merge-watch.test.mjs 锁定；主体移到 Python 后改由 python3 -c 驱动。
test("merge_watch.plan_merge_push: backoff / escalation / reconcile", () => {
  const py = `
import sys, os, json
sys.path.insert(0, os.environ["TOOLS_DIR"])
import merge_watch as mw
now = 1000000
failures = []
def check(name, cond):
    if not cond:
        failures.append(name)

# new PR is pushed immediately (reminded stays 0 on first push)
r = mw.plan_merge_push([{'number': 192, 'repo': '/repo-x', 'priority': 'READY', 'age_hours': 49, 'mergeable': 'MERGEABLE'}], {'prs': {}}, now)
check('new-push', r['pushed'] == ['/repo-x#192'] and r['prs']['/repo-x#192']['last_notified'] == now and r['prs']['/repo-x#192']['reminded'] == 0)

# within backoff -> no re-push
r = mw.plan_merge_push([{'number': 192, 'repo': '/repo-x', 'priority': 'READY', 'age_hours': 49, 'mergeable': 'MERGEABLE'}], {'prs': {'/repo-x#192': {'last_notified': now, 'priority': 'READY', 'reminded': 1}}}, now)
check('backoff-hold', r['pushed'] == [])

# backoff elapsed (>=1h -> 3600; last_notified=now-3601) -> re-push, reminded +1
r = mw.plan_merge_push([{'number': 192, 'repo': '/repo-x', 'priority': 'READY', 'age_hours': 49, 'mergeable': 'MERGEABLE'}], {'prs': {'/repo-x#192': {'last_notified': now - 3601, 'priority': 'READY', 'reminded': 1}}}, now)
check('backoff-elapsed', r['pushed'] == ['/repo-x#192'] and r['prs']['/repo-x#192']['reminded'] == 2)

# READY->BLOCKED escalation bypasses backoff
r = mw.plan_merge_push([{'number': 192, 'repo': '/repo-x', 'priority': 'BLOCKED', 'age_hours': 49, 'mergeable': 'CONFLICTING'}], {'prs': {'/repo-x#192': {'last_notified': now, 'priority': 'READY', 'reminded': 1}}}, now)
check('escalation', r['pushed'] == ['/repo-x#192'])

# escalation fires even after a failed push (old last_notified)
r = mw.plan_merge_push([{'number': 192, 'repo': '/repo-x', 'priority': 'BLOCKED', 'age_hours': 49, 'mergeable': 'CONFLICTING'}], {'prs': {'/repo-x#192': {'last_notified': 1, 'priority': 'READY', 'last_mergeable': 'MERGEABLE'}}}, now, True)
check('escalation-failed-push', r['pushed'] == ['/repo-x#192'] and r['prs']['/repo-x#192']['priority'] == 'BLOCKED')

# same PR number across repos tracked independently
needed = [{'number': 2, 'repo': '/repo-a', 'priority': 'READY', 'age_hours': 1, 'mergeable': 'MERGEABLE'}, {'number': 2, 'repo': '/repo-b', 'priority': 'READY', 'age_hours': 1, 'mergeable': 'MERGEABLE'}]
r = mw.plan_merge_push(needed, {'prs': {}}, now)
check('multi-repo', sorted(r['pushed']) == ['/repo-a#2', '/repo-b#2'])
second = mw.plan_merge_push(needed, {'prs': {'/repo-a#2': {'last_notified': now, 'priority': 'READY'}}}, now + 600)
check('multi-repo-hold', second['pushed'] == ['/repo-b#2'] and second['prs']['/repo-a#2'])

# closed PR auto-acked (pruned) when trustworthy
r = mw.plan_merge_push([], {'prs': {'/repo-x#192': {'last_notified': now, 'priority': 'READY'}}}, now)
check('prune', r['prs'] == {})

# gh outage (trustworthy=False) does NOT drop tracked PRs
r = mw.plan_merge_push([], {'prs': {'/repo-x#192': {'last_notified': now - 999999, 'priority': 'READY'}}}, now, False)
check('outage-keep', bool(r['prs'].get('/repo-x#192')) and r['prs']['/repo-x#192']['priority'] == 'READY')

# to_epoch: number + ISO + null + bad
check('toepoch', mw.to_epoch(1000) == 1000.0 and mw.to_epoch('2026-12-09T00:00:00Z') > 0 and mw.to_epoch(None) == 0.0 and mw.to_epoch('not-a-date') == 0.0)

# merge_at_text exact strings
check('at-text', mw.merge_at_text(None, '你') == '' and mw.merge_at_text(['ou_abc'], '张三') == '<at user_id="ou_abc">张三</at>\\n' and mw.merge_at_text(None, '你', True) == '<at user_id="all">所有人</at>\\n')

if failures:
    print('FAIL: ' + ','.join(failures))
    sys.exit(1)
print('PLAN_MERGE_PUSH_PASS')
`;
  const r = spawnSync("python3", ["-c", py], {
    encoding: "utf8",
    env: { ...process.env, TOOLS_DIR: toolsDir, PYTHONDONTWRITEBYTECODE: "1" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /PLAN_MERGE_PUSH_PASS/, r.stdout);
});
