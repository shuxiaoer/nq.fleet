// Fleet sessions — multi-terminal file ownership registry.
//
// Design:
// - state lives on the filesystem (.fleet/sessions/<session-id>/manifest.json),
//   zero new services;
// - claim-before-edit: a terminal claims files before editing, so parallel
//   terminals never collide on the same file;
// - lock-protected (O_EXCL lock file + stale sweep), same contract as budget.js;
// - heartbeat + sweep: a crashed terminal's claims are reclaimed after TTL.
//
// This is the coordination point for multi-terminal luban scheduling. Each
// luban instance is independent; the registry is the single shared truth.

import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import { atomic_write } from "./journal.js";

const LOCK_TIMEOUT_MS = 5000;
const LOCK_STALE_MS = 30000;
const DEFAULT_TTL_MINUTES = 30;

// Advisory cross-process lock: O_EXCL create; a lock left by a dead process is
// reclaimed after LOCK_STALE_MS. Short spin waits keep the API synchronous.
function withLock(root, fn) {
  mkdirSync(root, { recursive: true });
  const lockPath = join(root, ".lock");
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    let fd;
    try {
      fd = openSync(lockPath, "wx");
      writeSync(fd, `${process.pid}\n`);
      closeSync(fd);
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      let stale = false;
      try {
        stale = Date.now() - statSync(lockPath).mtimeMs > LOCK_STALE_MS;
        if (stale) unlinkSync(lockPath);
      } catch {
        // lock vanished between stat and unlink — retry
      }
      if (!stale && Date.now() > deadline) {
        throw new Error(`sessions lock timeout: ${lockPath}`);
      }
      const wake = Date.now() + 20;
      while (Date.now() < wake) {
        /* brief spin; operations are short so contention is rare */
      }
    }
  }
  try {
    return fn();
  } finally {
    try {
      unlinkSync(lockPath);
    } catch {
      // already released
    }
  }
}

function nowIso() {
  return new Date().toISOString();
}

export class SessionRegistry {
  constructor(root = join(process.cwd(), ".fleet")) {
    this.root = root;
  }

  _sessionsDir() {
    return join(this.root, "sessions");
  }

  _manifestPath(sessionId) {
    return join(this._sessionsDir(), sessionId, "manifest.json");
  }

  _readManifest(sessionId) {
    try {
      return JSON.parse(readFileSync(this._manifestPath(sessionId), "utf8"));
    } catch {
      return null;
    }
  }

  _writeManifest(sessionId, manifest) {
    atomic_write(this._manifestPath(sessionId), JSON.stringify(manifest, null, 2));
  }

  _listAll() {
    try {
      return readdirSync(this._sessionsDir())
        .filter((name) => !name.startsWith("."))
        .map((name) => this._readManifest(name))
        .filter(Boolean);
    } catch {
      return [];
    }
  }

  _listActive() {
    return this._listAll().filter((m) => m.status === "active");
  }

  /**
   * Claim files for a session. Returns { ok, conflicts }.
   * - ok: true if all files were claimed (or already owned by this session)
   * - conflicts: [{ file, owner }] for files owned by other active sessions
   */
  claim(sessionId, files, meta = {}) {
    return withLock(this._sessionsDir(), () => {
      const active = this._listActive().filter((m) => m.session_id !== sessionId);
      const conflicts = [];
      const claimed = [];

      for (const file of files) {
        const owner = active.find((m) => m.files && m.files.includes(file));
        if (owner) {
          conflicts.push({ file, owner: owner.session_id });
        } else {
          claimed.push(file);
        }
      }

      if (conflicts.length > 0) {
        return { ok: false, conflicts };
      }

      // Merge with existing manifest (if this session already claimed some files)
      const existing = this._readManifest(sessionId);
      const manifest = {
        session_id: sessionId,
        terminal_id: meta.terminal_id || existing?.terminal_id || null,
        task: meta.task || existing?.task || null,
        base_branch: meta.base_branch || existing?.base_branch || null,
        branch: meta.branch || existing?.branch || null,
        files: [...new Set([...(existing?.files || []), ...claimed])],
        status: "active",
        created_at: existing?.created_at || nowIso(),
        updated_at: nowIso(),
        heartbeat_at: nowIso(),
      };
      this._writeManifest(sessionId, manifest);
      return { ok: true, conflicts: [] };
    });
  }

  /**
   * Release a session's claims (files committed). Status → committed.
   */
  release(sessionId) {
    return withLock(this._sessionsDir(), () => {
      const manifest = this._readManifest(sessionId);
      if (!manifest) return { ok: false, reason: "not found" };
      manifest.status = "committed";
      manifest.updated_at = nowIso();
      manifest.heartbeat_at = nowIso();
      this._writeManifest(sessionId, manifest);
      return { ok: true };
    });
  }

  /**
   * Refresh a session's heartbeat (the terminal is alive).
   */
  heartbeat(sessionId) {
    return withLock(this._sessionsDir(), () => {
      const manifest = this._readManifest(sessionId);
      if (!manifest) return { ok: false, reason: "not found" };
      manifest.heartbeat_at = nowIso();
      manifest.updated_at = nowIso();
      this._writeManifest(sessionId, manifest);
      return { ok: true };
    });
  }

  /**
   * Sweep stale sessions (heartbeat older than TTL). Releases their claims.
   * Returns the removed session ids.
   */
  sweep(ttlMinutes = DEFAULT_TTL_MINUTES) {
    return withLock(this._sessionsDir(), () => {
      const cutoff = Date.now() - ttlMinutes * 60 * 1000;
      const removed = [];
      try {
        for (const name of readdirSync(this._sessionsDir())) {
          if (name.startsWith(".")) continue;
          const manifest = this._readManifest(name);
          if (!manifest) continue;
          const hb = new Date(manifest.heartbeat_at || manifest.created_at || 0).getTime();
          if (hb < cutoff) {
            manifest.status = "closed";
            manifest.updated_at = nowIso();
            this._writeManifest(name, manifest);
            removed.push(name);
          }
        }
      } catch {
        // no sessions dir yet
      }
      return removed;
    });
  }

  /**
   * Which active session claims this file? Returns session id or null.
   */
  ownerOf(file) {
    const owner = this._listActive().find((m) => m.files && m.files.includes(file));
    return owner ? owner.session_id : null;
  }

  /**
   * List all sessions (active + committed + closed).
   */
  list() {
    return this._listAll();
  }
}
