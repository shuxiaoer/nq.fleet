export const LOOP_MARKER = "<!-- pstack-loop -->";

export function continuation(loop, iteration) {
  return [
    LOOP_MARKER,
    `pstack loop, iteration ${iteration} of ${loop.max}.`,
    `Check the exit condition against real evidence. If it holds, reply with ${loop.until} and stop.`,
    "If you are blocked on something only the user can do, say so and stop.",
    "Before dispatching the next wave, check the wave gates (fleet_waves); at each wave end, checkpoint (fleet_checkpoint).",
    "",
    "Goal:",
    loop.goal,
  ].join("\n");
}

function lastAssistantText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const info = messages[i]?.info;
    if (info?.role !== "assistant") continue;
    return (messages[i].parts ?? [])
      .filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => part.text)
      .join("\n")
      .trim();
  }
  return "";
}

export function createLoop({
  store,
  client,
  directory,
  now = Date.now,
  cooldownMs = 8000,
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
  heartbeatMs = Number(process.env.PSTACK_LOOP_HEARTBEAT_MS) || 60_000,
}) {
  const inFlight = new Set();
  const localArmed = new Set();
  let heartbeat = null;

  function arm(sessionID, parsed) {
    const loop = {
      goal: parsed.goal,
      max: parsed.max,
      until: parsed.until,
      iterations: 0,
      armedAt: now(),
      lastAt: 0,
    };
    store.setLoop(sessionID, loop);
    localArmed.add(sessionID);
    return loop;
  }

  function cancel(sessionID) {
    store.clearLoop(sessionID);
    localArmed.delete(sessionID);
  }

  function status(sessionID) {
    return store.loop(sessionID);
  }

  async function tick(sessionID, dir = directory) {
    const loop = store.loop(sessionID);
    if (!loop) return { acted: false, reason: "no-loop" };
    // No warm-up gate: the first tick runs on the first idle after the arming
    // command's own turn finishes. A tick with no assistant text yet is a no-op.
    if (!loop.goal) {
      store.clearLoop(sessionID);
      return { acted: false, reason: "empty-goal" };
    }
    if (loop.iterations >= loop.max) {
      store.clearLoop(sessionID);
      return { acted: false, reason: "max-iterations" };
    }
    if (inFlight.has(sessionID)) return { acted: false, reason: "in-flight" };
    if (now() - (loop.lastAt ?? 0) < cooldownMs) return { acted: false, reason: "cooldown" };

    let messages = [];
    try {
      const response = await client.session.messages({ path: { id: sessionID }, query: { directory: dir } });
      messages = response?.data ?? response ?? [];
    } catch (error) {
      return { acted: false, reason: `messages-error: ${error}` };
    }
    const text = lastAssistantText(messages);
    if (!text) return { acted: false, reason: "no-assistant-yet" };
    if (text.toLowerCase().includes(String(loop.until).toLowerCase())) {
      store.clearLoop(sessionID);
      return { acted: false, reason: "complete" };
    }
    try {
      const response = await client.session.status({ query: { directory: dir } });
      const map = response?.data ?? response ?? {};
      if (map && map[sessionID]) return { acted: false, reason: "busy" };
    } catch {
      return { acted: false, reason: "status-error" };
    }

    inFlight.add(sessionID);
    try {
      const iteration = loop.iterations + 1;
      store.setLoop(sessionID, { ...loop, iterations: iteration, lastAt: now() });
      const payload = {
        path: { id: sessionID },
        body: { parts: [{ type: "text", text: continuation(loop, iteration) }] },
        query: { directory: dir },
      };
      if (typeof client.session.promptAsync === "function") await client.session.promptAsync(payload);
      else await client.session.prompt(payload);
      return { acted: true, iteration };
    } finally {
      inFlight.delete(sessionID);
    }
  }

  // The heartbeat keeps ticking armed sessions when the session never goes
  // idle (turn-end-stop). It reuses every tick guard and stops itself once no
  // loops remain armed.
  function startHeartbeat({ directory: dir = directory } = {}) {
    if (heartbeat) return;
    heartbeat = setIntervalFn(async () => {
      for (const sessionID of localArmed) {
        try {
          await tick(sessionID, dir);
        } catch {
          // One failed tick must not break the heartbeat; the next fire retries.
        }
      }
      if (localArmed.size === 0) stopHeartbeat();
    }, heartbeatMs);
  }

  function stopHeartbeat() {
    if (!heartbeat) return;
    clearIntervalFn(heartbeat);
    heartbeat = null;
  }

  return { arm, cancel, status, tick, startHeartbeat, stopHeartbeat };
}
