import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquireLock, APP_LOCK, CRAWL_LOCK, readLock } from "../../electron/features/crawl/dataLock";

const ID = "0123456789abcdef";
let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "lock-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const alive = (set: number[]) => (pid: number) => set.includes(pid);

describe("dataLock", () => {
  it("acquires then reads", () => {
    const deps = { pid: 100, now: () => 5, isAlive: alive([100]) };
    const r = acquireLock(dir, CRAWL_LOCK, { owner: "cli", crawlId: ID }, deps);
    expect(r.ok).toBe(true);
    expect(readLock(dir, CRAWL_LOCK, deps)).toEqual({ pid: 100, owner: "cli", crawlId: ID, at: 5 });
    expect(readLock(dir, APP_LOCK, deps)).toBeNull();
  });

  it("refuses a second acquire with the holder", () => {
    const deps = { pid: 100, now: () => 5, isAlive: alive([100, 200]) };
    acquireLock(dir, APP_LOCK, { owner: "app" }, deps);
    const r = acquireLock(dir, APP_LOCK, { owner: "cli" }, { ...deps, pid: 200 });
    expect(r).toEqual({ ok: false, holder: { pid: 100, owner: "app", crawlId: null, at: 5 } });
  });

  it("refuses our own pid", () => {
    const deps = { pid: 100, isAlive: alive([100]) };
    acquireLock(dir, APP_LOCK, { owner: "app" }, deps);
    expect(acquireLock(dir, APP_LOCK, { owner: "app" }, deps).ok).toBe(false);
  });

  it("can acquire after release", () => {
    const deps = { pid: 100, isAlive: alive([100]) };
    const a = acquireLock(dir, APP_LOCK, { owner: "app" }, deps);
    if (!a.ok) throw new Error("no");
    a.release();
    expect(existsSync(join(dir, APP_LOCK))).toBe(false);
    expect(acquireLock(dir, APP_LOCK, { owner: "app" }, deps).ok).toBe(true);
  });

  it("replaces a stale lock (dead pid)", () => {
    acquireLock(dir, APP_LOCK, { owner: "app" }, { pid: 100, now: () => 1 });
    const deps = { pid: 200, now: () => 2, isAlive: alive([200]) };
    expect(readLock(dir, APP_LOCK, deps)).toBeNull();
    expect(acquireLock(dir, APP_LOCK, { owner: "cli" }, deps).ok).toBe(true);
    expect(readLock(dir, APP_LOCK, deps)?.pid).toBe(200);
  });

  it("replaces invalid content", () => {
    for (const text of ["", "not json", "[]", '{"pid":-1,"owner":"app","at":1}', '{"pid":5,"owner":"x","at":1}',
      '{"pid":5,"owner":"app","crawlId":"zz","at":1}', '{"pid":5,"owner":"app","at":null}']) {
      writeFileSync(join(dir, APP_LOCK), text);
      const deps = { pid: 200, now: () => 2, isAlive: () => true };
      expect(readLock(dir, APP_LOCK, deps)).toBeNull();
      const r = acquireLock(dir, APP_LOCK, { owner: "cli" }, deps);
      expect(r.ok).toBe(true);
      if (r.ok) r.release();
    }
  });

  it("does not remove a lock someone else took after ours was replaced", () => {
    const a = acquireLock(dir, APP_LOCK, { owner: "app" }, { pid: 100, now: () => 1 });
    if (!a.ok) throw new Error("no");
    const deps = { pid: 200, now: () => 2, isAlive: alive([200]) };
    expect(acquireLock(dir, APP_LOCK, { owner: "cli" }, deps).ok).toBe(true);
    a.release();
    expect(readLock(dir, APP_LOCK, deps)?.pid).toBe(200);
  });

  it("release twice is harmless and does not remove a later lock of ours", () => {
    const deps = { pid: 100, isAlive: alive([100]) };
    const a = acquireLock(dir, APP_LOCK, { owner: "app" }, { ...deps, now: () => 1 });
    if (!a.ok) throw new Error("no");
    a.release();
    const b = acquireLock(dir, APP_LOCK, { owner: "app" }, { ...deps, now: () => 2 });
    expect(b.ok).toBe(true);
    a.release();
    expect(existsSync(join(dir, APP_LOCK))).toBe(true);
  });

  it("readLock on a missing directory returns null; acquire creates it", () => {
    const sub = join(dir, "a", "b");
    expect(readLock(sub, APP_LOCK)).toBeNull();
    const r = acquireLock(sub, APP_LOCK, { owner: "app" });
    expect(r.ok).toBe(true);
    expect(JSON.parse(readFileSync(join(sub, APP_LOCK), "utf8")).pid).toBe(process.pid);
    if (r.ok) r.release();
  });

  it("validates the crawl id", () => {
    expect(() => acquireLock(dir, CRAWL_LOCK, { owner: "cli", crawlId: "../x" })).toThrow();
    expect(acquireLock(dir, CRAWL_LOCK, { owner: "cli", crawlId: ID }).ok).toBe(true);
  });

  it("uses the real liveness check: own pid alive, an exited child dead", () => {
    const child = spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"], { encoding: "utf8" });
    const deadPid = Number(child.stdout);
    expect(deadPid).toBeGreaterThan(0);
    writeFileSync(join(dir, APP_LOCK), JSON.stringify({ pid: deadPid, owner: "app", crawlId: null, at: 1 }));
    expect(readLock(dir, APP_LOCK)).toBeNull();
    const r = acquireLock(dir, APP_LOCK, { owner: "cli" });
    expect(r.ok).toBe(true);
    expect(readLock(dir, APP_LOCK)?.pid).toBe(process.pid);
    expect(acquireLock(dir, APP_LOCK, { owner: "cli" }).ok).toBe(false);
  });

  it("treats a lock taken before this boot as stale even when the pid is alive (a reused pid)", () => {
    const boot = 1_000_000;                                  // now = 1_000_000 + uptime
    const deps = { pid: 200, now: () => 10_000_000, uptimeMs: () => 10_000_000 - boot, isAlive: () => true };
    writeFileSync(join(dir, APP_LOCK), JSON.stringify({ pid: 100, owner: "app", crawlId: null, at: boot - 60_000 }));
    expect(readLock(dir, APP_LOCK, deps)).toBeNull();
    expect(acquireLock(dir, APP_LOCK, { owner: "cli" }, deps).ok).toBe(true);
    expect(readLock(dir, APP_LOCK, deps)?.pid).toBe(200);
  });

  it("keeps a lock taken after boot, or within the margin before it", () => {
    const boot = 1_000_000;
    const deps = { pid: 200, now: () => 10_000_000, uptimeMs: () => 10_000_000 - boot, isAlive: () => true };
    writeFileSync(join(dir, APP_LOCK), JSON.stringify({ pid: 100, owner: "app", crawlId: null, at: boot + 1 }));
    expect(readLock(dir, APP_LOCK, deps)?.pid).toBe(100);
    writeFileSync(join(dir, APP_LOCK), JSON.stringify({ pid: 100, owner: "app", crawlId: null, at: boot - 1000 }));
    expect(readLock(dir, APP_LOCK, deps)?.pid).toBe(100);
  });

  it("replaceOwner replaces a live holder of that owner only, and release then removes the new file", () => {
    const deps = { pid: 200, now: () => 2, isAlive: alive([100, 200]) };
    acquireLock(dir, APP_LOCK, { owner: "app" }, { ...deps, pid: 100, now: () => 1 });
    const r = acquireLock(dir, APP_LOCK, { owner: "app", replaceOwner: "app" }, deps);
    expect(r.ok).toBe(true);
    expect(readLock(dir, APP_LOCK, deps)?.pid).toBe(200);
    if (r.ok) r.release();
    expect(existsSync(join(dir, APP_LOCK))).toBe(false);

    acquireLock(dir, APP_LOCK, { owner: "cli" }, { ...deps, pid: 100, now: () => 1 });
    const blocked = acquireLock(dir, APP_LOCK, { owner: "app", replaceOwner: "app" }, deps);
    expect(blocked).toEqual({ ok: false, holder: { pid: 100, owner: "cli", crawlId: null, at: 1 } });
  });

  it("without replaceOwner a live app holder still refuses", () => {
    const deps = { pid: 200, now: () => 2, isAlive: alive([100, 200]) };
    acquireLock(dir, APP_LOCK, { owner: "app" }, { ...deps, pid: 100, now: () => 1 });
    expect(acquireLock(dir, APP_LOCK, { owner: "app" }, deps).ok).toBe(false);
  });
});
