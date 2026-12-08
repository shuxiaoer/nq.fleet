// Transcript access goes through the opencode client, not the storage files:
// the client knows the session's parts, including tool calls, and it stays
// inside this workspace.

export async function fetchMessages(client, directory, sessionID) {
  const response = await client.session.messages({ path: { id: sessionID }, query: { directory } });
  return response?.data ?? response ?? [];
}

function textOf(parts) {
  return (parts ?? [])
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text.trim())
    .filter(Boolean)
    .join("\n");
}

function toolNames(parts) {
  return (parts ?? [])
    .filter((part) => part?.type === "tool" && part.tool)
    .map((part) => part.tool);
}

function clip(value, max) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function renderTranscript(messages, { limit = 40, includeTools = false, maxChars = 600 } = {}) {
  const slice = messages.slice(-Math.max(1, limit));
  const lines = [];
  slice.forEach((message, index) => {
    const info = message?.info ?? {};
    const role = info.role ?? "unknown";
    const text = textOf(message?.parts);
    const tools = toolNames(message?.parts);
    const order = index + 1;
    if (role === "assistant") {
      const suffix = tools.length
        ? ` (${tools.length} tool call${tools.length === 1 ? "" : "s"}: ${[...new Set(tools)].join(", ")})`
        : "";
      lines.push(`[${order}] assistant${suffix}: ${clip(text, maxChars) || "(no text)"}`);
    } else if (role === "user") {
      lines.push(`[${order}] user: ${clip(text, maxChars) || "(no text)"}`);
    }
    if (includeTools) {
      for (const part of message?.parts ?? []) {
        if (part?.type !== "tool") continue;
        const title = part.state?.title ?? part.state?.input?.description ?? part.tool ?? "tool";
        lines.push(`[${order}] tool:${part.tool ?? "?"}: ${clip(title, 200)}`);
      }
    }
  });
  return lines.join("\n");
}

export function countMessages(messages) {
  const counts = { user: 0, assistant: 0, tools: 0 };
  for (const message of messages) {
    const role = message?.info?.role;
    if (role === "user") counts.user += 1;
    else if (role === "assistant") counts.assistant += 1;
    counts.tools += toolNames(message?.parts).length;
  }
  return counts;
}
