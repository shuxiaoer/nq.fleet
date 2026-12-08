#!/usr/bin/env node
// Re-pull pstack from cursor/plugins at the commit pinned in UPSTREAM.json.
//
//   node scripts/vendor.mjs            # download the pin, verify it, rebuild
//   node scripts/vendor.mjs --commit <sha> --version <v>   # move the pin
//
// The tarball comes from codeload.github.com, so no git history is needed and
// the snapshot is byte-for-byte what upstream serves for that commit.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const UPSTREAM = join(ROOT, "UPSTREAM.json");
const pin = JSON.parse(readFileSync(UPSTREAM, "utf8"));

const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--commit") pin.commit = args[++i];
  else if (args[i] === "--version") pin.pluginVersion = args[++i];
  else if (args[i] === "--date") pin.commitDate = args[++i];
  else if (args[i] === "--help") {
    console.log("node scripts/vendor.mjs [--commit <sha>] [--version <pstack-version>] [--date <iso>]");
    process.exit(0);
  } else {
    console.error(`unknown argument: ${args[i]}`);
    process.exit(2);
  }
}

if (!/^[0-9a-f]{40}$/.test(pin.commit)) {
  console.error(`UPSTREAM.json commit must be a 40-char sha, got ${pin.commit}`);
  process.exit(1);
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}
function removeTree(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) removeTree(path);
    else unlinkSync(path);
  }
  rmdirSync(dir);
}

const tmp = join(ROOT, ".vendor-tmp");
removeTree(tmp);
mkdirSync(tmp, { recursive: true });

const url = `https://codeload.github.com/${pin.source}/tar.gz/${pin.commit}`;
console.log(`fetching ${url}`);
const response = await fetch(url);
if (!response.ok) {
  console.error(`download failed: ${response.status} ${response.statusText}`);
  process.exit(1);
}
const tarball = join(tmp, "source.tar.gz");
writeFileSync(tarball, Buffer.from(await response.arrayBuffer()));
console.log(`sha256 ${createHash("sha256").update(readFileSync(tarball)).digest("hex")}`);

execFileSync("tar", ["-xzf", tarball, "-C", tmp], { stdio: "inherit" });
const rootDir = readdirSync(tmp, { withFileTypes: true }).find((entry) => entry.isDirectory() && entry.name !== "x");
if (!rootDir) {
  console.error("tarball had no root directory");
  process.exit(1);
}
const source = join(tmp, rootDir.name, pin.path ?? "pstack");
if (!existsSync(join(source, "plugin.json"))) {
  console.error(`expected pstack plugin.json under ${source}`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(source, "plugin.json"), "utf8"));
if (pin.pluginVersion && manifest.version !== pin.pluginVersion) {
  console.error(`version mismatch: UPSTREAM.json says ${pin.pluginVersion}, upstream plugin.json says ${manifest.version}`);
  process.exit(1);
}

const target = join(ROOT, "vendor", "pstack");
const backup = join(tmp, "previous");
if (existsSync(target)) renameSync(target, backup);
mkdirSync(dirname(target), { recursive: true });
renameSync(source, target);

const files = walk(target).length;
writeFileSync(UPSTREAM, JSON.stringify(pin, null, 2) + "\n");
removeTree(tmp);
console.log(`vendored ${files} files from ${pin.source}@${pin.commit.slice(0, 7)} (pstack ${manifest.version})`);

execFileSync(process.execPath, [join(ROOT, "scripts", "inventory.mjs")], { stdio: "inherit" });
execFileSync(process.execPath, [join(ROOT, "scripts", "build.mjs")], { stdio: "inherit" });
console.log("upstream pin moved; review `git diff` before committing.");
