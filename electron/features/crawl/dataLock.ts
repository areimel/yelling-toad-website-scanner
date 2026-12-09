import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";
import { uptime } from "node:os";
import { join } from "node:path";

// Lock files that keep the desktop app and the CLI from writing the crawl list or running crawls at once.
// No electron import: the CLI uses this too.

export const APP_LOCK = "app.lock";
export const CRAWL_LOCK = "crawl.lock";
export type LockName = typeof APP_LOCK | typeof CRAWL_LOCK;
export type LockOwner = "app" | "cli";
export interface LockInfo {
  pid: number;
  owner: LockOwner;
  crawlId: string | null;
  at: number;
}
export interface LockDeps {
  pid?: number;
  now?: () => number;
  isAlive?: (pid: number) => boolean;
  /** Milliseconds since this machine booted; default os.uptime() * 1000. */
  uptimeMs?: () => number;
}

/** A lock written this long before the boot instant is still believed (clock jitter, a lock taken as the machine came up). */
export const BOOT_MARGIN_MS = 5000;

const ID_RE = /^[0-9a-f]{16}$/;
const CREATE_TRIES = 3;
const READ_TRIES = 5;
const READ_WAIT_MS = 20;

/** Parses and strictly validates a lock file's text; null when it is not a valid lock. */
export function parseLock(text: string): LockInfo | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const { pid, owner, at } = o;
  const crawlId = o.crawlId === undefined ? null : o.crawlId;
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) return null;
  if (owner !== "app" && owner !== "cli") return null;
  if (crawlId !== null && !(typeof crawlId === "string" && ID_RE.test(crawlId))) return null;
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  return { pid, owner, crawlId, at };
}

/** process.kill(pid, 0): no throw or EPERM (exists, other user) = alive; ESRCH = dead. */
function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Live = the pid exists AND the lock was written since this boot. Lock files live in the profile and survive a reboot,
 * after which the pid may belong to an unrelated process, so a lock older than the boot is stale whatever the pid says.
 * Limits: a clock that was set back or forward since the lock was written can misjudge it (a lock written just before
 * a large forward jump looks pre-boot and is dropped; one written before a backward jump may look newer than it is);
 * in a container, os.uptime() may be the host's, so a lock from an earlier container run on a long-running host is not
 * recognised, and pids from a different pid namespace may collide. The margin only absorbs small jitter.
 */
function isLive(info: LockInfo, deps: LockDeps): boolean {
  const now = (deps.now ?? Date.now)();
  const up = (deps.uptimeMs ?? (() => uptime() * 1000))();
  if (info.at < now - up - BOOT_MARGIN_MS) return false;
  return (deps.isAlive ?? processAlive)(info.pid);
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

type Read = { kind: "missing" } | { kind: "invalid"; text: string } | { kind: "valid"; info: LockInfo; text: string };

function readOnce(path: string): Read {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return { kind: "missing" };
  }
  const info = parseLock(text);
  return info ? { kind: "valid", info, text } : { kind: "invalid", text };
}

/**
 * Reads the file. A writer sits briefly between its exclusive create and its write, so an invalid (for
 * example empty) file is read again a few times, 20 ms apart, before it is judged invalid.
 */
function readSettled(path: string): Read {
  let r = readOnce(path);
  for (let i = 1; i < READ_TRIES && r.kind === "invalid"; i++) {
    sleepSync(READ_WAIT_MS);
    r = readOnce(path);
  }
  return r;
}

/** The live holder of this lock, or null (no file, invalid file, or its process is gone). Never throws, never deletes. */
export function readLock(dir: string, name: LockName, deps: LockDeps = {}): LockInfo | null {
  try {
    const r = readSettled(join(dir, name));
    if (r.kind !== "valid") return null;
    return isLive(r.info, deps) ? r.info : null;
  } catch {
    return null;
  }
}

/**
 * Takes the lock or returns the live holder. A stale lock (dead pid, invalid content) is replaced.
 * The exclusive create ("wx") decides the winner; before removing a stale file it is read again and
 * removed only if its content is unchanged, so a lock another process just took is not removed.
 * A lock held by our own pid counts as live (the same process must release before it can take it again).
 * `info.replaceOwner`: a live lock whose owner is that value is replaced too, by the same compare-then-remove step
 * (for a holder that cannot be running, because a higher guarantee excludes it; see dataFolder.ts).
 */
export function acquireLock(
  dir: string,
  name: LockName,
  info: { owner: LockOwner; crawlId?: string | null; replaceOwner?: LockOwner },
  deps: LockDeps = {},
): { ok: true; release(): void } | { ok: false; holder: LockInfo } {
  const own: LockInfo = {
    pid: deps.pid ?? process.pid,
    owner: info.owner,
    crawlId: info.crawlId ?? null,
    at: (deps.now ?? Date.now)(),
  };
  if (own.crawlId !== null && !ID_RE.test(own.crawlId)) throw new Error("Invalid crawl id for a lock");
  const path = join(dir, name);
  mkdirSync(dir, { recursive: true });

  for (let attempt = 0; attempt < CREATE_TRIES; attempt++) {
    let fd: number | null = null;
    try {
      fd = openSync(path, "wx", 0o600);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    if (fd !== null) {
      try {
        writeSync(fd, JSON.stringify(own));
      } catch (e) {
        closeSync(fd);
        try { unlinkSync(path); } catch { /* ignore */ }
        throw e;
      }
      closeSync(fd);
      let released = false;
      return {
        ok: true,
        release() {
          if (released) return;
          released = true;
          try {
            const r = readOnce(path);
            if (r.kind === "valid" && r.info.pid === own.pid && r.info.at === own.at) unlinkSync(path);
          } catch { /* never throws */ }
        },
      };
    }
    const r = readSettled(path);
    if (r.kind === "valid" && isLive(r.info, deps) && r.info.owner !== info.replaceOwner) return { ok: false, holder: r.info };
    if (r.kind === "missing") continue;
    // Stale: remove only if the file still has the content we judged.
    const again = readOnce(path);
    if (again.kind !== "missing" && again.text === r.text) {
      try { unlinkSync(path); } catch { /* someone else removed it */ }
    }
  }
  // Out of tries: another process keeps winning the race. Report whoever holds it now.
  const last = readOnce(path);
  if (last.kind === "valid") return { ok: false, holder: last.info };
  throw new Error("Could not take the lock " + name);
}
