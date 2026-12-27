import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectOpenPrs } from "../fleet/pr-source.js";

// Recording fake `exec` keyed by (file, opts.cwd). A missing key throws, which
// is exactly how a failed `git rev-parse` probe or a failed `gh` call behaves.
function fakeExec(plan) {
  const calls = [];
  const exec = async (file, args, opts) => {
    calls.push({ file, args, opts });
    const key = `${file}:${opts.cwd}`;
    const handler = plan.get(key);
    if (!handler) {
      throw new Error(`unexpected exec: ${file} ${args.join(" ")} (cwd=${opts.cwd})`);
    }
    return handler(args);
  };
  return { exec, calls };
}

test("single-repo cwd: gh runs once with that cwd and PRs are tagged with the repo basename", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pr-source-"));
  mkdirSync(join(dir, ".git"));
  const plan = new Map();
  plan.set(`git:${dir}`, () => `${dir}\n`);
  plan.set(
    `gh:${dir}`,
    () => JSON.stringify([{ number: 1, title: "t", headRefName: "auto/x", createdAt: "2026-12-27T00:00:00Z" }]),
  );
  const { exec, calls } = fakeExec(plan);

  const result = await collectOpenPrs({ cwd: dir, env: {}, exec });

  assert.equal(result.ok, true);
  assert.deepEqual(result.sources, [join(dir).split("/").pop()]);
  assert.equal(result.prs.length, 1);
  assert.equal(result.prs[0].repo, join(dir).split("/").pop());
  assert.deepEqual(result.notes, []);
  const ghCalls = calls.filter((c) => c.file === "gh");
  assert.equal(ghCalls.length, 1);
  assert.equal(ghCalls[0].opts.cwd, dir);
});

test("workspace mode: merges PRs from every registered git local, tagged per repo id, skipping missing and non-git locals", async () => {
  const ws = mkdtempSync(join(tmpdir(), "pr-source-ws-"));
  const repoA = join(ws, "repo-a");
  mkdirSync(join(repoA, ".git"), { recursive: true });
  const nested = join(ws, "sub", "repo");
  mkdirSync(join(nested, ".git"), { recursive: true });
  const nogit = join(ws, "nogit");
  mkdirSync(nogit, { recursive: true });
  const yamlPath = join(ws, "workspace.yaml");
  writeFileSync(
    yamlPath,
    [
      "# workspace registry",
      `root: ${ws}`,
      "repos:",
      "  - id: repo-a",
      "    local: repo-a",
      "  - id: nested-repo",
      "    local: sub/repo",
      "  - id: missing-repo",
      "    local: missing",
      "  - id: nogit-repo",
      "    local: nogit",
      "",
    ].join("\n"),
  );

  const plan = new Map();
  plan.set(`gh:${repoA}`, () => JSON.stringify([{ number: 1, title: "a", headRefName: "auto/a", createdAt: "2026-12-27T00:00:00Z" }]));
  plan.set(`gh:${nested}`, () => JSON.stringify([{ number: 2, title: "b", headRefName: "auto/b", createdAt: "2026-12-27T00:00:00Z" }]));
  const { exec, calls } = fakeExec(plan);

  const result = await collectOpenPrs({ cwd: ws, env: {}, exec, startDir: join(ws, "nq.fleet", "fleet") });

  assert.equal(result.ok, true);
  assert.deepEqual(result.sources, ["repo-a", "nested-repo"]);
  assert.equal(result.prs.length, 2);
  assert.deepEqual(
    result.prs.map((p) => p.repo).sort(),
    ["nested-repo", "repo-a"].sort(),
  );
  assert.equal(result.notes.length, 1);
  assert.match(result.notes[0], /skipped: missing-repo \(missing\), nogit-repo \(not a git repo\)/);
  const ghCalls = calls.filter((c) => c.file === "gh");
  assert.equal(ghCalls.length, 2);
  assert.deepEqual(ghCalls.map((c) => c.opts.cwd).sort(), [repoA, nested].sort());
});

test("NQ_FLEET_WORKSPACE overrides the ancestor walk", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pr-source-env-"));
  const repo = join(dir, "repo");
  mkdirSync(join(repo, ".git"), { recursive: true });
  const yamlPath = join(dir, "custom.yaml");
  writeFileSync(yamlPath, [`root: ${dir}`, "repos:", "  - id: r1", "    local: repo", ""].join("\n"));

  const plan = new Map();
  plan.set(`gh:${repo}`, () => "[]");
  const { exec } = fakeExec(plan);

  const result = await collectOpenPrs({
    cwd: dir,
    env: { NQ_FLEET_WORKSPACE: yamlPath },
    exec,
    startDir: join(dir, "no", "workspace", "here"),
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.sources, ["r1"]);
});

test("ancestor walk finds workspace.yaml above the module dir without hardcoding", async () => {
  const ws = mkdtempSync(join(tmpdir(), "pr-source-walk-"));
  const moduleDir = join(ws, "nq.fleet", "fleet");
  mkdirSync(moduleDir, { recursive: true });
  const repo = join(ws, "repo");
  mkdirSync(join(repo, ".git"), { recursive: true });
  writeFileSync(join(ws, "workspace.yaml"), [`root: ${ws}`, "repos:", "  - id: r1", "    local: repo", ""].join("\n"));

  const plan = new Map();
  plan.set(`gh:${repo}`, () => "[]");
  const { exec } = fakeExec(plan);

  const result = await collectOpenPrs({ cwd: moduleDir, env: {}, exec, startDir: moduleDir });

  assert.equal(result.ok, true);
  assert.deepEqual(result.sources, ["r1"]);
});

test("a per-repo gh failure is a note; other repos still merge and ok stays true", async () => {
  const ws = mkdtempSync(join(tmpdir(), "pr-source-fail-"));
  const good = join(ws, "good");
  const bad = join(ws, "bad");
  mkdirSync(join(good, ".git"), { recursive: true });
  mkdirSync(join(bad, ".git"), { recursive: true });
  writeFileSync(
    join(ws, "workspace.yaml"),
    [`root: ${ws}`, "repos:", "  - id: good", "    local: good", "  - id: bad", "    local: bad", ""].join("\n"),
  );

  const plan = new Map();
  plan.set(`gh:${good}`, () => JSON.stringify([{ number: 1, title: "g", headRefName: "auto/x", createdAt: "2026-12-27T00:00:00Z" }]));
  plan.set(`gh:${bad}`, () => {
    throw new Error("gh: auth failed\nsecond line");
  });
  const { exec } = fakeExec(plan);

  const result = await collectOpenPrs({ cwd: ws, env: {}, exec, startDir: join(ws, "fleet") });

  assert.equal(result.ok, true);
  assert.equal(result.prs.length, 1);
  assert.equal(result.prs[0].repo, "good");
  assert.match(result.notes.join("\n"), /bad: gh: auth failed/);
});

test("not a repo and no registry resolves → ok:false with the reason", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pr-source-none-"));
  const { exec } = fakeExec(new Map());

  const result = await collectOpenPrs({ cwd: dir, env: {}, exec, startDir: join(dir, "fleet") });

  assert.equal(result.ok, false);
  assert.match(result.reason, /no workspace\.yaml found/);
});
