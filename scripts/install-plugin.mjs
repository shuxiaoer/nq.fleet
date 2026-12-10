#!/usr/bin/env node
// One-command configurator for the nq.fleet opencode plugin (works without an
// npm publish). Run it from a clone of this repo:
//
//   git clone https://github.com/shuxiaoer/nq.fleet
//   cd nq.fleet && npm install
//   node scripts/install-plugin.mjs            # add to the project opencode.json
//   node scripts/install-plugin.mjs --global   # add to ~/.config/opencode/opencode.json
//
// It points opencode at the plugin via an absolute file:// URL (the form
// opencode's config loader accepts), so the skills/agents/fleet trees resolve
// from the clone in any project. Idempotent: re-running is a no-op. It backs up
// opencode.json to opencode.json.bak before any write, and refuses to touch a
// config it cannot parse.
import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const wantGlobal = process.argv.includes("--global");
const configDir = process.env.XDG_CONFIG_HOME
  ? resolve(process.env.XDG_CONFIG_HOME)
  : join(homedir(), ".config");
const configPath = wantGlobal
  ? join(configDir, "opencode", "opencode.json")
  : resolve(process.cwd(), "opencode.json");

const pluginEntry = `file://${resolve(ROOT, "src", "plugin.js")}`;

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

// 1. Dependencies (the plugin imports zod at runtime).
if (!existsSync(join(ROOT, "node_modules"))) {
  console.log("• installing dependencies (npm install)…");
  try {
    execFileSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: ROOT, stdio: "inherit" });
  } catch (error) {
    fail("npm install failed. Fix the install error, then re-run.");
  }
}

// 2. Read the target config (do not clobber one we cannot parse).
let cfg = {};
if (existsSync(configPath)) {
  try {
    cfg = JSON.parse(readFileSync(configPath, "utf8"));
  } catch (error) {
    fail(`could not parse ${configPath} (${error.message}). Fix or rename it, then re-run.`);
  }
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) {
    fail(`${configPath} is not a JSON object. Fix it, then re-run.`);
  }
} else {
  mkdirSync(dirname(configPath), { recursive: true });
}

// 3. Add the plugin entry idempotently. Some opencode builds read a \`plugins\`
// key instead of \`plugin\`; write to whichever the config already uses.
const targetKey = Array.isArray(cfg.plugins) && !Array.isArray(cfg.plugin) ? "plugins" : "plugin";
cfg[targetKey] = Array.isArray(cfg[targetKey]) ? cfg[targetKey] : [];
const already = cfg[targetKey].some((entry) => typeof entry === "string" && entry === pluginEntry);
if (already) {
  console.log(`✓ nq.fleet already configured in ${configPath}`);
  console.log(`  restart opencode if it is running.`);
  process.exit(0);
}
cfg[targetKey].push(pluginEntry);

// 4. Backup, then write.
if (existsSync(configPath)) copyFileSync(configPath, `${configPath}.bak`);
writeFileSync(configPath, `${JSON.stringify(cfg, null, 2)}\n`);

console.log(`✓ nq.fleet installed into ${configPath}`);
console.log(`  plugin entry: ${pluginEntry}`);
console.log(`  backup: ${configPath}.bak`);
console.log(`  next: restart opencode, then run /setup-pstack and /pstack-doctor.`);
