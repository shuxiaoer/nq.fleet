// Fleet overnight queue — read/write facade for .fleet/queue/overnight-queue.yaml
// (JSON fallback supported). The CLI and the seed optimizer share this one
// implementation: listTasks reads the queue, addTask appends a minimal task
// (title + role + at least one acceptance).
//
// A minimal YAML reader/writer is included because the port may only use Node
// built-ins; it handles the block mappings, block sequences, flow sequences and
// quoted/plain scalars the queue and axes files actually use.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { atomic_write } from "./journal.js";
import { defaultFleetYaml, fleetRoot } from "./paths.js";
import { loadFleet } from "./registry.js";

// ── minimal YAML ─────────────────────────────────────────────────────────

function stripComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inDouble) {
      if (ch === "\\" && i + 1 < line.length) i++;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inSingle) {
      if (ch === "'") inSingle = false;
      continue;
    }
    if (ch === '"') inDouble = true;
    else if (ch === "'") inSingle = true;
    else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseDoubleQuoted(text) {
  const inner = text.slice(1, -1);
  let out = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "\\" && i + 1 < inner.length) {
      const esc = inner[++i];
      if (esc === "n") out += "\n";
      else if (esc === "t") out += "\t";
      else if (esc === "r") out += "\r";
      else if (esc === "0") out += "\0";
      else if (esc === "\\") out += "\\";
      else if (esc === '"') out += '"';
      else if (esc === "u" && i + 4 < inner.length) {
        out += String.fromCharCode(parseInt(inner.slice(i + 1, i + 5), 16));
        i += 4;
      } else out += esc;
    } else out += ch;
  }
  return out;
}

function parseSingleQuoted(text) {
  return text.slice(1, -1).replace(/''/g, "'");
}

function parseKey(raw) {
  const text = raw.trim();
  if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) return parseDoubleQuoted(text);
  if (text.startsWith("'") && text.endsWith("'") && text.length >= 2) return parseSingleQuoted(text);
  return text;
}

function parseScalar(text) {
  if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) return parseDoubleQuoted(text);
  if (text.startsWith("'") && text.endsWith("'") && text.length >= 2) return parseSingleQuoted(text);
  const lower = text.toLowerCase();
  if (lower === "true" || lower === "yes" || lower === "on") return true;
  if (lower === "false" || lower === "no" || lower === "off") return false;
  if (lower === "null" || lower === "~" || text === "") return null;
  if (/^[+-]?\d+(\.\d+)?$/.test(text)) return Number(text);
  return text;
}

function splitFlow(text) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && i + 1 < text.length) i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function parseFlowSeq(text) {
  const inner = text.slice(1, -1).trim();
  if (!inner) return [];
  return splitFlow(inner).map((item) => parseScalarOrFlow(item.trim()));
}

function parseFlowMap(text) {
  const inner = text.slice(1, -1).trim();
  const out = {};
  if (!inner) return out;
  for (const pair of splitFlow(inner)) {
    const idx = pair.indexOf(":");
    if (idx < 0) continue;
    out[parseKey(pair.slice(0, idx))] = parseScalarOrFlow(pair.slice(idx + 1).trim());
  }
  return out;
}

function parseScalarOrFlow(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) return parseFlowSeq(trimmed);
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return parseFlowMap(trimmed);
  return parseScalar(trimmed);
}

function isSeqItem(content) {
  return content === "-" || content.startsWith("- ");
}

function isMappingStart(content) {
  return /^[^:]+:(\s|$)/.test(content) && !content.startsWith("[") && !content.startsWith("{");
}

function parseBlock(lines, index, indent) {
  const content = lines[index].content;
  if (isSeqItem(content)) return parseSequence(lines, index, indent);
  if (content.startsWith("{") || content.startsWith("[")) return [parseScalarOrFlow(content), index + 1];
  return parseMapping(lines, index, indent);
}

function parseMapping(lines, index, indent) {
  const out = {};
  let i = index;
  while (i < lines.length && lines[i].indent === indent) {
    const match = lines[i].content.match(/^([^:]+):(?:\s+(.*))?$/);
    if (!match) throw new Error(`yaml: cannot parse mapping line: ${lines[i].content}`);
    const key = parseKey(match[1]);
    const rest = match[2] ?? "";
    if (rest === "") {
      i += 1;
      if (i < lines.length && lines[i].indent > indent) {
        const [value, next] = parseBlock(lines, i, lines[i].indent);
        out[key] = value;
        i = next;
      } else {
        out[key] = null;
      }
    } else {
      out[key] = parseScalarOrFlow(rest);
      i += 1;
    }
  }
  return [out, i];
}

function parseSequence(lines, index, indent) {
  const out = [];
  let i = index;
  while (i < lines.length && lines[i].indent === indent && isSeqItem(lines[i].content)) {
    const rest = lines[i].content === "-" ? "" : lines[i].content.slice(2);
    if (rest === "") {
      i += 1;
      if (i < lines.length && lines[i].indent > indent) {
        const [value, next] = parseBlock(lines, i, lines[i].indent);
        out.push(value);
        i = next;
      } else {
        out.push(null);
      }
    } else if (isMappingStart(rest)) {
      // "- key: value" — the item is a mapping whose first key sits on the dash
      // line; rewrite it as a mapping line at the item indent and parse on.
      lines[i] = { indent: indent + 2, content: rest };
      const [value, next] = parseMapping(lines, i, indent + 2);
      out.push(value);
      i = next;
    } else {
      out.push(parseScalarOrFlow(rest));
      i += 1;
    }
  }
  return [out, i];
}

export function parseYaml(text) {
  const lines = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const stripped = stripComment(raw).replace(/[ \t]+$/, "");
    if (stripped.trim() === "") continue;
    const indent = stripped.match(/^[ ]*/)[0].length;
    lines.push({ indent, content: stripped.trim() });
  }
  if (lines.length === 0) return {};
  const [value] = parseBlock(lines, 0, lines[0].indent);
  return value;
}

// ── queue facade ─────────────────────────────────────────────────────────

function defaultQueuePath() {
  return join(fleetRoot(), "queue", "overnight-queue.yaml");
}

function resolveQueueFile(path) {
  if (existsSync(path)) return path;
  const jsonSibling = path.replace(/\.yaml$/, ".json");
  if (jsonSibling !== path && existsSync(jsonSibling)) return jsonSibling;
  return null;
}

function parseQueueText(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  try {
    return parseYaml(text) ?? {};
  } catch {
    return {};
  }
}

export function loadQueue(path = defaultQueuePath()) {
  const file = resolveQueueFile(path);
  if (!file) return {};
  try {
    return parseQueueText(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

export function listTasks(path = defaultQueuePath()) {
  const tasks = loadQueue(path).tasks;
  return Array.isArray(tasks) ? tasks : [];
}

export function policy(path = defaultQueuePath()) {
  const policyData = loadQueue(path).policy;
  return policyData && typeof policyData === "object" && !Array.isArray(policyData) ? policyData : {};
}

export function roleMap(fleet) {
  const out = {};
  for (const role of fleet?.roles ?? []) {
    out[role.id] = role;
    out[role.name] = role;
  }
  return out;
}

function pad(value, width) {
  return String(value).padEnd(width);
}

export function summaryRows(path = defaultQueuePath()) {
  const rows = [];
  for (const task of listTasks(path)) {
    rows.push(
      `${pad(task?.status ?? "", 8)} ${pad(task?.id ?? "", 26)} ` +
        `role=${pad(task?.role ?? "-", 8)} ${task?.title ?? ""}`,
    );
  }
  return rows;
}

export function yamlStr(value) {
  const text = String(value ?? "");
  const needsQuote =
    text === "" ||
    /^\s|\s$/.test(text) ||
    /[:#,[\]{}&*!|>'"%@`,]/.test(text) ||
    text.includes(": ") ||
    text.includes(" #") ||
    /^[-?][\s]/.test(text) ||
    /^(true|false|null|yes|no|on|off|~)$/i.test(text) ||
    /^[+-]?\d+(\.\d+)?$/.test(text);
  return needsQuote ? JSON.stringify(text) : text;
}

function slug(title) {
  return String(title)
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toUpperCase();
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return { mmdd: `${p(d.getMonth() + 1)}${p(d.getDate())}`, hhmm: `${p(d.getHours())}${p(d.getMinutes())}` };
}

function nextId(tasks, title) {
  const { mmdd, hhmm } = stamp();
  const base = slug(title) || `TASK-${mmdd}-${hhmm}`;
  const existing = new Set(tasks.map((task) => String(task?.id ?? "")));
  let n = 1;
  while (existing.has(`OL-${base}-${String(n).padStart(3, "0")}`)) n += 1;
  return `OL-${base}-${String(n).padStart(3, "0")}`;
}

function taskBlock(task) {
  const lines = [
    `  - id: ${task.id}`,
    `    title: ${yamlStr(task.title)}`,
    `    role: ${task.role}`,
    "    status: todo",
    `    risk: ${task.risk}`,
    "    auto: true",
  ];
  if (task.source) lines.push(`    source: ${yamlStr(task.source)}`);
  if (task.paths?.length) {
    lines.push("    paths:");
    for (const path of task.paths) lines.push(`      - ${yamlStr(path)}`);
  }
  lines.push("    acceptance:");
  for (const accept of task.acceptance) lines.push(`      - ${yamlStr(accept)}`);
  return lines.join("\n") + "\n";
}

export function addTask({
  title,
  role = "",
  paths = [],
  accepts = [],
  taskId = "",
  risk = "low",
  source = "",
  dryRun = false,
  path = defaultQueuePath(),
  fleet = null,
} = {}) {
  const registry = fleet ?? loadFleet(defaultFleetYaml());
  const map = roleMap(registry);
  const wanted = String(role || policy(path).default_role || "").trim();
  const resolved = map[wanted] ?? map[wanted.toLowerCase()];
  if (!resolved) {
    const choices = [...new Set(Object.values(map).map((r) => r.id))].sort().join(", ");
    throw new Error(`invalid role: ${JSON.stringify(wanted)}; options: ${choices}`);
  }
  const cleanTitle = String(title ?? "").trim();
  if (!cleanTitle) throw new Error("title must not be empty");
  const acceptList = accepts.map((a) => String(a).trim()).filter(Boolean);
  if (!acceptList.length) throw new Error("at least one acceptance criterion is required");

  const existing = listTasks(path);
  const finalId = String(taskId).trim() || nextId(existing, cleanTitle);
  if (existing.some((task) => String(task?.id ?? "") === finalId)) {
    throw new Error(`id already exists: ${finalId}`);
  }
  const pathList = paths.map((p) => String(p).trim()).filter(Boolean);
  const src = String(source ?? "").trim();
  const task = {
    id: finalId,
    title: cleanTitle,
    role: resolved.id,
    status: "todo",
    risk,
    auto: true,
    source: src,
    paths: pathList,
    acceptance: acceptList,
  };

  if (dryRun) {
    return { id: finalId, role: resolved.id, name: resolved.name, source: src, block: taskBlock(task), written: false };
  }

  const file = resolveQueueFile(path);
  const isJson = file ? file.endsWith(".json") : path.endsWith(".json");
  if (isJson) {
    const data = file ? parseQueueText(readFileSync(file, "utf8")) : {};
    const tasks = Array.isArray(data.tasks) ? data.tasks : [];
    tasks.push(task);
    data.tasks = tasks;
    mkdirSync(dirname(file ?? path), { recursive: true });
    atomic_write(file ?? path, JSON.stringify(data, null, 2) + "\n");
  } else {
    const target = file ?? path;
    mkdirSync(dirname(target), { recursive: true });
    const text = existsSync(target) ? readFileSync(target, "utf8") : "version: 1\npolicy:\n  default_role: " + resolved.id + "\ntasks:\n";
    const normalized = text.endsWith("\n") ? text : text + "\n";
    writeFileSync(target, normalized + taskBlock(task));
  }
  return { id: finalId, role: resolved.id, name: resolved.name, source: src, block: taskBlock(task), written: true };
}

// ── status / patch facade ─────────────────────────────────────────────────
// The queue is generated data, so a whole-document re-serialize is safe: parse
// the YAML (or JSON), mutate one task, atomic_write the same shape back. The
// dumper is general (arbitrary keys survive a round-trip), not a task template.

const VALID_STATUS = new Set(["todo", "running", "done", "failed"]);

function yamlValue(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return String(value);
  if (value === null || value === undefined) return "null";
  return yamlStr(value);
}

function isContainer(value) {
  return value !== null && typeof value === "object";
}

function dumpNode(node, indent) {
  const pad = " ".repeat(indent);
  const lines = [];
  if (Array.isArray(node)) {
    for (const item of node) {
      if (!isContainer(item)) {
        lines.push(`${pad}- ${yamlValue(item)}`);
      } else if (Array.isArray(item)) {
        lines.push(`${pad}-`);
        lines.push(...dumpNode(item, indent + 2));
      } else {
        // mapping item: first key on the dash line, the rest at indent + 2
        const entries = Object.entries(item);
        const [[firstKey, firstVal], ...rest] = entries;
        if (Array.isArray(firstVal) && firstVal.length === 0) {
          lines.push(`${pad}- ${firstKey}: []`);
        } else if (isContainer(firstVal)) {
          lines.push(`${pad}- ${firstKey}:`);
          lines.push(...dumpNode(firstVal, indent + 4));
        } else {
          lines.push(`${pad}- ${firstKey}: ${yamlValue(firstVal)}`);
        }
        for (const [key, value] of rest) {
          if (Array.isArray(value) && value.length === 0) {
            lines.push(`${pad}  ${key}: []`);
          } else if (isContainer(value)) {
            lines.push(`${pad}  ${key}:`);
            lines.push(...dumpNode(value, indent + 4));
          } else {
            lines.push(`${pad}  ${key}: ${yamlValue(value)}`);
          }
        }
      }
    }
    return lines;
  }
  for (const [key, value] of Object.entries(node)) {
    if (Array.isArray(value) && value.length === 0) {
      lines.push(`${pad}${key}: []`);
    } else if (isContainer(value)) {
      lines.push(`${pad}${key}:`);
      lines.push(...dumpNode(value, indent + 2));
    } else {
      lines.push(`${pad}${key}: ${yamlValue(value)}`);
    }
  }
  return lines;
}

function dumpQueue(data) {
  return dumpNode(data, 0).join("\n") + "\n";
}

function writeQueueData(path, data) {
  const file = resolveQueueFile(path) ?? path;
  mkdirSync(dirname(file), { recursive: true });
  if (file.endsWith(".json")) atomic_write(file, JSON.stringify(data, null, 2) + "\n");
  else atomic_write(file, dumpQueue(data));
}

export function updateTask(path, taskId, patch) {
  const data = loadQueue(path);
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const index = tasks.findIndex((task) => String(task?.id ?? "") === String(taskId));
  if (index < 0) throw new Error(`task not found: ${taskId}`);
  const updated = { ...tasks[index], ...patch };
  const next = tasks.slice();
  next[index] = updated;
  data.tasks = next;
  writeQueueData(path, data);
  return updated;
}

export function setStatus(path, taskId, status) {
  if (!VALID_STATUS.has(status)) throw new Error(`invalid status: ${status}`);
  return updateTask(path, taskId, { status });
}
