// Pure part of the watch over the command line tool's crawl lock (no electron, no real timers needed in tests).
// While the CLI crawls it patches crawls.json; the app re-reads the list every interval, and once more when the lock goes.
import type { LockInfo } from "./dataLock";

export const CLI_WATCH_MS = 2000;

export interface CliLockWatchDeps {
  /** The live holder of crawl.lock, or null. */
  read(): LockInfo | null;
  /** Re-reads the crawl list from disk. */
  reload(): void;
  setTimer?(fn: () => void, ms: number): unknown;
  clearTimer?(t: unknown): void;
  intervalMs?: number;
}

export interface CliLockWatch {
  /**
   * Looks at the lock. A live CLI lock: reloads the list and keeps (or starts) the timer. No lock: stops the timer and,
   * if it was running or `force` is set, reloads once. Returns the live holder.
   */
  check(force?: boolean): LockInfo | null;
  stop(): void;
  isWatching(): boolean;
}

export function createCliLockWatch(d: CliLockWatchDeps): CliLockWatch {
  const setTimer = d.setTimer ?? ((fn, ms) => { const t = setInterval(fn, ms); t.unref(); return t; });
  const clearTimer = d.clearTimer ?? ((t) => clearInterval(t as NodeJS.Timeout));
  let timer: unknown = null;

  const stop = (): void => {
    if (timer !== null) { clearTimer(timer); timer = null; }
  };
  const safeReload = (): void => { try { d.reload(); } catch { /* a failed reload keeps the list as it is */ } };

  function check(force = false): LockInfo | null {
    const holder = d.read();
    if (holder !== null && holder.owner === "cli") {
      safeReload();
      timer ??= setTimer(() => { check(); }, d.intervalMs ?? CLI_WATCH_MS);
      return holder;
    }
    const wasWatching = timer !== null;
    stop();
    if (wasWatching || force) safeReload();
    return holder;
  }

  return { check, stop, isWatching: () => timer !== null };
}
