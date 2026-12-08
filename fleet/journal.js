// FLEET-STUB (temporary — replace with the real core module before final verification)
// journal primitives: atomic whole-file writes, append-only jsonl, jsonl reads.

import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function atomic_write(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, content, "utf8");
  renameSync(tmp, path);
}

export function append_jsonl(path, payload) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(payload) + "\n", "utf8");
}

export function read_jsonl(path) {
  try {
    return readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}
