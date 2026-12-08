// Minimal YAML frontmatter reader for the pstack corpus.
// The upstream corpus only uses `key: scalar`, folded scalars (`>-`, `>`), and
// one flow sequence (`paths: [...]`). A full YAML parser would be more code
// than the corpus justifies, so this handles exactly those shapes and fails
// loudly on anything else.

export function splitFrontmatter(text) {
  if (!text.startsWith("---\n")) return { data: {}, body: text, raw: "" };
  const end = text.indexOf("\n---", 4);
  if (end === -1) throw new Error("frontmatter opened but never closed");
  const raw = text.slice(4, end);
  const body = text.slice(end + 4).replace(/^\n/, "");
  return { data: parse(raw), body, raw };
}

function unquote(value) {
  const v = value.trim();
  if (v.startsWith('"') && v.endsWith('"')) {
    try {
      return JSON.parse(v);
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

export function parse(raw) {
  const data = {};
  const lines = raw.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const m = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(line);
    if (!m) throw new Error(`unsupported frontmatter line: ${JSON.stringify(line)}`);
    const [, key, rest] = m;
    if (rest === ">" || rest === ">-" || rest === "|" || rest === "|-") {
      const fold = rest.startsWith("|") ? "\n" : " ";
      const parts = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const next = lines[j];
        if (next.trim() === "") {
          parts.push("");
          continue;
        }
        if (!/^[ \t]/.test(next)) break;
        parts.push(next.trim());
      }
      data[key] = parts.join(fold).replace(/\n\n+/g, "\n").trim();
      i = j - 1;
      continue;
    }
    data[key] = unquote(rest);
  }
  return data;
}

export function serialize(data, body) {
  const lines = ["---"];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "object") {
      lines.push(`${key}: ${JSON.stringify(value)}`);
      continue;
    }
    const needsQuote = /[:#"']|^\s|\s$/.test(value) || value === "";
    lines.push(`${key}: ${needsQuote ? JSON.stringify(value) : value}`);
  }
  lines.push("---", "");
  return lines.join("\n") + body;
}
