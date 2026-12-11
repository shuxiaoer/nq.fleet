// fleet/diagram.js — the deterministic engine behind the diagram skill.
//
// The diagram skill (fleet/skills/diagram/SKILL.md) teaches a STRUCTURE→DIAGRAM
// decision table and a set of Mermaid correctness rules. This module encodes
// both as pure, dependency-free functions so the prose and the code cannot
// drift, and so the rules can be tested:
//
//   pickDiagramType(structure)  -> Mermaid diagram type (or "table")
//   validateMermaid(block)      -> { ok, errors } for the common render-killers
//
// It is deliberately small. It is NOT a Mermaid parser. It checks exactly the
// rules the skill teaches — a valid diagram header, and no unquoted bracket
// character (parentheses, brackets, braces, quotes) inside a node or edge
// label, which is the #1 silent render failure. A full parse is left to the
// renderer.

// The decision table, as code. Keys are the structure shapes the skill names;
// values are the Mermaid diagram type (or "table" for a markdown table).
const STRUCTURE_TO_DIAGRAM = {
  // sequence / process / steps -> flowchart (order + branching is the point)
  sequence: "flowchart",
  process: "flowchart",
  pipeline: "flowchart",
  workflow: "flowchart",
  steps: "flowchart",
  flow: "flowchart",
  procedure: "flowchart",
  // hierarchy / taxonomy / org -> mindmap (parent-child is the point)
  hierarchy: "mindmap",
  tree: "mindmap",
  taxonomy: "mindmap",
  org: "mindmap",
  containment: "mindmap",
  // relationship / entities / schema -> erDiagram (connections are the point)
  relationship: "erDiagram",
  entities: "erDiagram",
  entity: "erDiagram",
  schema: "erDiagram",
  er: "erDiagram",
  // state / lifecycle / modes -> stateDiagram-v2 (transitions are the point)
  state: "stateDiagram-v2",
  lifecycle: "stateDiagram-v2",
  modes: "stateDiagram-v2",
  status: "stateDiagram-v2",
  // time / schedule / roadmap -> gantt (when things happen is the point)
  time: "gantt",
  schedule: "gantt",
  roadmap: "gantt",
  phases: "gantt",
  timeline: "timeline",
  // comparison / options / matrix -> table (side-by-side is the point)
  comparison: "table",
  matrix: "table",
  options: "table",
  // swimlane -> flowchart with subgraphs (lanes are the point)
  swimlane: "flowchart",
  // decision / branching -> flowchart with diamonds
  decision: "flowchart",
  branching: "flowchart",
  // causality / feedback / loop -> flowchart (causal loop)
  causality: "flowchart",
  feedback: "flowchart",
  loop: "flowchart",
};

const DIAGRAM_HEADERS =
  /^(flowchart|graph|sequenceDiagram|stateDiagram-v2|stateDiagram|erDiagram|classDiagram|gantt|mindmap|timeline|gitGraph|pie|quadrantChart|requirementDiagram|C4Context|block-beta)\b/i;

// Map a prose structure shape to the Mermaid diagram type that fits it.
// Case-insensitive; trimmed; unknown shapes fall back to flowchart (the
// general-purpose node-and-edge diagram).
export function pickDiagramType(structure) {
  const key = String(structure ?? "").trim().toLowerCase();
  return STRUCTURE_TO_DIAGRAM[key] ?? "flowchart";
}

// Lint a Mermaid block against the skill's correctness rules.
// Returns { ok, errors }. Checks: a valid diagram header, and (for
// flowchart/graph) no unquoted bracket character in a node label or edge label.
export function validateMermaid(block) {
  const errors = [];
  const text = String(block ?? "").trim();
  if (!text) return { ok: false, errors: ["empty block"] };
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const header = lines[0] || "";
  if (!DIAGRAM_HEADERS.test(header)) {
    errors.push(`invalid diagram header: "${header}"`);
  }
  const labelProblem = (inner, ctx) => {
    const t = inner.trim();
    if (t.length < 2) return;
    const quoted = t.startsWith('"') && t.endsWith('"');
    if (!quoted && /[()\[\]{}"]/.test(t)) {
      errors.push(`${ctx}: unquoted label with bracket char: "${t}"`);
    }
  };
  if (/^(flowchart|graph)\b/i.test(header)) {
    for (const line of lines) {
      for (const m of line.matchAll(/([A-Za-z0-9_]+)\[([^\]\[]*)\]/g)) labelProblem(m[2], `node ${m[1]}[...]`);
      for (const m of line.matchAll(/([A-Za-z0-9_]+)\{([^{}]*)\}/g)) labelProblem(m[2], `node ${m[1]}{...}`);
      for (const m of line.matchAll(/\|([^|]*)\|/g)) labelProblem(m[1], "edge label |...|");
    }
  }
  return { ok: errors.length === 0, errors };
}

// Tiny CLI: `node fleet/diagram.js pick <structure>` prints the diagram type.
// Kept out of the module's import path so tests are unaffected.
import { fileURLToPath } from "node:url";
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [, , cmd, arg] = process.argv;
  if (cmd === "pick" && arg) {
    process.stdout.write(`${pickDiagramType(arg)}\n`);
  }
}
