import { describe, expect, it } from "vitest";
import { createCliLockWatch } from "../../electron/features/crawl/cliLockWatchCore";
import type { LockInfo } from "../../electron/features/crawl/dataLock";

const CLI: LockInfo = { pid: 5, owner: "cli", crawlId: "0123456789abcdef", at: 1 };

function setup(initial: LockInfo | null) {
  const s = { lock: initial, reloads: 0, timers: [] as (() => void)[], cleared: 0 };
  const watch = createCliLockWatch({
    read: () => s.lock,
    reload: () => { s.reloads++; },
    setTimer: (fn) => { s.timers.push(fn); return s.timers.length; },
    clearTimer: () => { s.cleared++; },
  });
  return { s, watch };
}

describe("createCliLockWatch", () => {
  it("does nothing while no lock is live", () => {
    const { s, watch } = setup(null);
    expect(watch.check()).toBeNull();
    expect(s.reloads).toBe(0);
    expect(s.timers).toHaveLength(0);
    expect(watch.isWatching()).toBe(false);
  });
  it("starts one timer for a live CLI lock, reloads on every tick, and stops with a final reload when it goes", () => {
    const { s, watch } = setup(CLI);
    expect(watch.check()).toEqual(CLI);
    watch.check();                       // a second check does not start a second timer
    expect(s.timers).toHaveLength(1);
    expect(watch.isWatching()).toBe(true);
    const before = s.reloads;
    s.timers[0]();
    expect(s.reloads).toBe(before + 1);
    s.lock = null;
    s.timers[0]();                       // the next tick sees the lock gone
    expect(watch.isWatching()).toBe(false);
    expect(s.cleared).toBe(1);
    expect(s.reloads).toBe(before + 2);  // the final reload
    s.timers[0]();
    expect(s.reloads).toBe(before + 2);  // no more reloads once stopped
  });
  it("ignores a lock the app itself holds, but reloads on a forced check", () => {
    const { s, watch } = setup({ ...CLI, owner: "app" });
    watch.check();
    expect(s.reloads).toBe(0);
    watch.check(true);
    expect(s.reloads).toBe(1);
    expect(s.timers).toHaveLength(0);
  });
  it("stop() clears the timer and survives a throwing reload", () => {
    const watch = createCliLockWatch({ read: () => CLI, reload: () => { throw new Error("x"); }, setTimer: () => 1, clearTimer: () => undefined });
    expect(() => watch.check()).not.toThrow();
    watch.stop();
    expect(watch.isWatching()).toBe(false);
  });

  it("calls onGone after the final reload when a watched lock goes, not on a forced check alone or while it is live", () => {
    const calls: string[] = [];
    const s = { lock: CLI as LockInfo | null };
    const watch = createCliLockWatch({
      read: () => s.lock, reload: () => { calls.push("reload"); }, onGone: () => { calls.push("gone"); },
      setTimer: () => 1, clearTimer: () => undefined,
    });
    watch.check(true);                       // no lock yet... live here
    expect(calls).toEqual(["reload"]);
    s.lock = null;
    watch.check();
    expect(calls).toEqual(["reload", "reload", "gone"]);
    watch.check(true);                       // forced, but it was not being watched
    expect(calls).toEqual(["reload", "reload", "gone", "reload"]);
  });
  it("does not call onGone when the lock changes to the app's own", () => {
    const calls: string[] = [];
    const s = { lock: CLI as LockInfo | null };
    const watch = createCliLockWatch({ read: () => s.lock, reload: () => undefined, onGone: () => { calls.push("gone"); }, setTimer: () => 1, clearTimer: () => undefined });
    watch.check();
    s.lock = { ...CLI, owner: "app" };
    watch.check();
    expect(calls).toEqual([]);
  });
  it("survives a throwing onGone", () => {
    const s = { lock: CLI as LockInfo | null };
    const watch = createCliLockWatch({ read: () => s.lock, reload: () => undefined, onGone: () => { throw new Error("x"); }, setTimer: () => 1, clearTimer: () => undefined });
    watch.check();
    s.lock = null;
    expect(() => watch.check()).not.toThrow();
  });
});
