#!/usr/bin/env node
// Real-surface smoke: install the plugin into a throwaway project and ask the
// real opencode binary what it loaded. This is the proof `check.mjs` cannot give,
// because check only reads files.
//
//   node scripts/smoke.mjs             # load from src/plugin.js through a real server
//   node scripts/smoke.mjs --tarball   # npm pack, install it, drive the packaged entry
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, openSync, closeSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const useTarball = process.argv.includes("--tarball");
const dir = mkdtempSync(join(tmpdir(), "pstack-smoke-"));

const failures = [];
const pass = (message) => console.log(`PASS ${message}`);
const fail = (message) => {
  failures.push(message);
  console.log(`FAIL ${message}`);
};

if (useTarball) {
  // A registry install cannot be tested offline, but the npm contract can:
  // install the packed tarball, resolve the entry opencode resolves
  // (exports["./server"], then main), and drive the config hook with a fake host.
  const out = execFileSync("npm", ["pack", "--silent"], { cwd: ROOT, encoding: "utf8" }).trim().split("\n").pop();
  const packDir = join(dir, "pack");
  mkdirSync(packDir, { recursive: true });
  writeFileSync(join(packDir, "package.json"), JSON.stringify({ name: "pack-smoke", private: true, type: "module" }));
  execFileSync("npm", ["install", join(ROOT, out), "--no-audit", "--no-fund", "--silent"], {
    cwd: packDir,
    stdio: "inherit",
  });

  const requireFromPack = createRequire(join(packDir, "index.mjs"));
  const pkgPath = requireFromPack.resolve("nq.fleet/package.json");
  const pkg = JSON.parse(requireFromPack("node:fs").readFileSync(pkgPath, "utf8"));
  const entry = pkg.exports?.["./server"] ?? pkg.main;
  if (!entry) {
    fail('package has neither exports["./server"] nor main');
  } else {
    const mod = await import(pathToFileURL(join(dirname(pkgPath), entry)).href);
    if (typeof mod.default === "function") pass("default export is a plugin function");
    else fail("default export is not a function");

    const hooks = await mod.default(
      {
        client: {
          session: {
            messages: async () => ({ data: [] }),
            status: async () => ({ data: {} }),
            promptAsync: async () => ({}),
          },
        },
        directory: packDir,
        worktree: packDir,
        project: { id: "p" },
      },
      { stateFile: join(packDir, "state.json"), modelsFile: join(packDir, "models.json") },
    );
    const cfg = {};
    await hooks.config(cfg);
    const checks = {
      // 97 come from manifest.json; the 8 fleet-native skills under fleet/skills/
      // (ambition, diagram, explainer-video, free-first-model-config, html-explain,
      // search-optimize, ste100, wechat-publish) are registered at runtime by
      // buildFleetSkillsCommands, so 105 is the real total. Pinning the manifest
      // count alone would hide a broken fleet-skills path.
      "105 commands": Object.keys(cfg.command ?? {}).length === 105,
      "fleet-native commands": ["ambition", "diagram", "ste100"].every((n) => n in (cfg.command ?? {})),
      "base agents": Boolean(cfg.agent?.["poteto-agent"] && cfg.agent?.["comment-sicko"]),
      "skills-auto path": (cfg.skills?.paths ?? []).some((path) => path.endsWith("skills-auto")),
      "pstack tools": Boolean(hooks.tool?.pstack_doctor && hooks.tool?.pstack_history),
    };
    for (const [label, ok] of Object.entries(checks)) {
      if (ok) pass(`packaged ${label}`);
      else fail(`packaged ${label} missing`);
    }
    const fs = requireFromPack("node:fs");
    if (existsSync(join(dirname(pkgPath), "adapters", "frontmatter.mjs"))) pass("packaged adapters/frontmatter.mjs");
    else fail("adapters/frontmatter.mjs missing from the package");
    try {
      requireFromPack.resolve("zod");
      pass("packaged zod dependency resolves");
    } catch {
      fail("zod dependency did not install with the package");
    }
  }

  if (failures.length) {
    console.error(`\n${failures.length} smoke failure(s)`);
    process.exit(1);
  }
  console.log(`\nsmoke ok: ${dir} (plugin tarball)`);
  process.exit(0);
}

// ---------------------------------------------------------------- source mode
const home = join(dir, "home");
for (const sub of ["config/opencode", "state", "data", "cache"]) mkdirSync(join(home, sub), { recursive: true });
writeFileSync(
  join(home, "config", "opencode", "opencode.json"),
  JSON.stringify({ $schema: "https://opencode.ai/config.json" }),
);
writeFileSync(
  join(dir, "opencode.json"),
  JSON.stringify(
    { $schema: "https://opencode.ai/config.json", plugin: ["file://" + resolve(ROOT, "src", "plugin.js")] },
    null,
    2,
  ),
);

const env = {
  ...process.env,
  HOME: home,
  XDG_CONFIG_HOME: join(home, "config"),
  XDG_STATE_HOME: join(home, "state"),
  XDG_DATA_HOME: join(home, "data"),
  XDG_CACHE_HOME: join(home, "cache"),
  OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
};

const port = 48000 + Math.floor(Math.random() * 1000);
const server = spawn("opencode", ["serve", "--port", String(port)], { cwd: dir, env, stdio: "pipe" });
let log = "";
server.stdout.on("data", (chunk) => (log += chunk));
server.stderr.on("data", (chunk) => (log += chunk));

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/config`);
      if (response.ok) return await response.json();
    } catch {
      // not up yet
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`opencode serve did not come up:\n${log}`);
}

// `opencode debug skill` prints every skill body, which is larger than the 128 KB
// opencode truncates to when stdout is a pipe. Capture to a file instead so the
// alphabetically-late tail (which includes setup-pstack) is not cut off.
const debug = (args) => {
  const outFile = join(dir, "debug-" + args.join("-") + ".out");
  const fd = openSync(outFile, "w");
  execFileSync("opencode", ["debug", ...args], { cwd: dir, env, stdio: ["ignore", fd, "inherit"] });
  closeSync(fd);
  return readFileSync(outFile, "utf8");
};

try {
  const config = await waitForServer();
  const commands = (await (await fetch(`http://127.0.0.1:${port}/command`)).json()).map((c) => c.name);
  const wanted = [
    "poteto-mode",
    "how",
    "why",
    "arena",
    "interrogate",
    "setup-pstack",
    "pstack-bug-fix",
    "pstack-loop",
    "pstack-off",
  ];
  for (const name of wanted) {
    if (commands.includes(name)) pass(`command /${name}`);
    else fail(`command /${name} missing (${commands.length} commands)`);
  }

  if (debug(["skill"]).includes('"name": "setup-pstack"')) pass("skill setup-pstack is model-invocable");
  else fail("skill setup-pstack missing from the skill catalog");

  for (const agent of ["poteto-agent", "comment-sicko"]) {
    if (debug(["agent", agent]).includes('"mode": "subagent"')) pass(`agent ${agent} is a subagent`);
    else fail(`agent ${agent} missing or not a subagent`);
  }

  if (debug(["config"]).includes('"poteto-agent"')) pass("resolved config contains pstack agents");
  else fail("resolved config has no pstack agents");

  if (config.skills?.paths?.some((path) => path.endsWith("skills-auto"))) pass("config registers skills-auto path");
  else fail(`config did not register the skills path: ${JSON.stringify(config.skills)}`);
} catch (error) {
  fail(String(error?.message ?? error));
} finally {
  server.kill("SIGTERM");
}

if (failures.length) {
  console.error(`\n${failures.length} smoke failure(s)`);
  process.exit(1);
}
console.log(`\nsmoke ok: ${dir} (plugin source)`);
