import test from "node:test";
import assert from "node:assert/strict";
import { pickDiagramType, validateMermaid } from "../fleet/diagram.js";

// The decision table: each prose structure shape maps to its diagram type.
test("pickDiagramType maps each structure shape to its diagram type", () => {
  assert.equal(pickDiagramType("sequence"), "flowchart");
  assert.equal(pickDiagramType("process"), "flowchart");
  assert.equal(pickDiagramType("pipeline"), "flowchart");
  assert.equal(pickDiagramType("hierarchy"), "mindmap");
  assert.equal(pickDiagramType("relationship"), "erDiagram");
  assert.equal(pickDiagramType("state"), "stateDiagram-v2");
  assert.equal(pickDiagramType("time"), "gantt");
  assert.equal(pickDiagramType("timeline"), "timeline");
  assert.equal(pickDiagramType("comparison"), "table");
  assert.equal(pickDiagramType("swimlane"), "flowchart");
  assert.equal(pickDiagramType("decision"), "flowchart");
  assert.equal(pickDiagramType("loop"), "flowchart");
});

// Case-insensitive, trimmed, and a safe default.
test("pickDiagramType is case-insensitive, trims, and defaults to flowchart", () => {
  assert.equal(pickDiagramType("SEQUENCE"), "flowchart");
  assert.equal(pickDiagramType("  Hierarchy  "), "mindmap");
  assert.equal(pickDiagramType("unknown-shape"), "flowchart");
  assert.equal(pickDiagramType(""), "flowchart");
  assert.equal(pickDiagramType(undefined), "flowchart");
});

// A clean flowchart passes the linter.
test("validateMermaid accepts a clean flowchart", () => {
  const block = `flowchart TD
    A[Arm loop] --> B{Finish?}
    B -->|done| C[Stop]
    B -->|not done| D[Continue]`;
  const r = validateMermaid(block);
  assert.equal(r.ok, true, r.errors.join("; "));
  assert.deepEqual(r.errors, []);
});

// The #1 render killer: unquoted parentheses in a node label.
test("validateMermaid flags unquoted parens in a node label", () => {
  const block = `flowchart TD
    A[Step (1)] --> B[Next]`;
  const r = validateMermaid(block);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("unquoted label")), r.errors.join("; "));
});

// The fix: quote the label.
test("validateMermaid accepts quoted parens in a node label", () => {
  const block = `flowchart TD
    A["Step (1)"] --> B[Next]`;
  const r = validateMermaid(block);
  assert.equal(r.ok, true, r.errors.join("; "));
});

// Unquoted parens in an edge label are also flagged.
test("validateMermaid flags unquoted parens in an edge label", () => {
  const block = `flowchart TD
    A -->|yes (commit)| B`;
  const r = validateMermaid(block);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("edge label")), r.errors.join("; "));
});

// A non-diagram header is rejected.
test("validateMermaid flags an invalid header", () => {
  const r = validateMermaid("notadiagram\n A --> B");
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("invalid diagram header")), r.errors.join("; "));
});

// Other diagram headers are accepted (label checks only run for flowchart).
test("validateMermaid accepts sequence, state, and er headers", () => {
  assert.equal(validateMermaid("sequenceDiagram\n A->>B: hi").ok, true);
  assert.equal(validateMermaid("stateDiagram-v2\n [*] --> A").ok, true);
  assert.equal(validateMermaid("erDiagram\n A ||--o{ B: has").ok, true);
});

// An empty block is rejected.
test("validateMermaid rejects an empty block", () => {
  const r = validateMermaid("   \n  ");
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("empty")), r.errors.join("; "));
});
