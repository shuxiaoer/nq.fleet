import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stateDir } from "./paths.js";

// One small JSON file for sticky mode and armed loops. A plugin restart must not
// lose a loop the user armed, and an idle session may be resumed minutes later.
// Writes go through a temp file and rename so a crash cannot leave half a file.

const EMPTY = { version: 1, sessions: {}, loops: {} };

export function stateFile() {
  return join(stateDir(), "state.json");
}

export function loadState(file = stateFile()) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return {
      version: parsed.version ?? 1,
      sessions: parsed.sessions ?? {},
      loops: parsed.loops ?? {},
    };
  } catch {
    return structuredClone(EMPTY);
  }
}

export function saveState(state, file = stateFile()) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n");
  renameSync(tmp, file);
}

export function createStore(file = stateFile()) {
  let state = loadState(file);
  const persist = () => saveState(state, file);
  return {
    file,
    get() {
      return state;
    },
    reload() {
      state = loadState(file);
      return state;
    },
    sticky(sessionID) {
      return Boolean(state.sessions[sessionID]?.sticky);
    },
    setSticky(sessionID, on) {
      if (!sessionID) return;
      if (on) {
        state.sessions[sessionID] = { sticky: true, since: new Date().toISOString() };
      } else {
        delete state.sessions[sessionID];
      }
      persist();
    },
    stickySessions() {
      return Object.entries(state.sessions)
        .filter(([, value]) => value?.sticky)
        .map(([id]) => id);
    },
    loop(sessionID) {
      return state.loops[sessionID] ?? null;
    },
    setLoop(sessionID, loop) {
      if (!sessionID) return;
      state.loops[sessionID] = loop;
      persist();
    },
    clearLoop(sessionID) {
      if (!state.loops[sessionID]) return;
      delete state.loops[sessionID];
      persist();
    },
    dropSession(sessionID) {
      delete state.sessions[sessionID];
      delete state.loops[sessionID];
      persist();
    },
  };
}
