// What a command that writes to the data folder (crawl, resume, delete) checks first, so the CLI and the app never write
// the crawl list or a crawl file at once. Lock files and their rules: electron/features/crawl/dataLock.ts.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ALREADY_RUNNING, reconcilePlan } from "../electron/features/crawl/crawlManagerCore";
import { APP_LOCK, CRAWL_LOCK, acquireLock, readLock } from "../electron/features/crawl/dataLock";
import type { Context } from "./context";
import { CliError } from "./errors";

/** Throws APP_RUNNING when the app is open on this data folder (a live app.lock). */
export function assertNoApp(ctx: Context): void {
  const app = readLock(ctx.dataDir, APP_LOCK);
  if (app !== null) throw new CliError("APP_RUNNING", `The app is open on this data folder (pid ${app.pid}).`);
}

/** Throws ALREADY_RUNNING when a crawl is running anywhere (a live crawl.lock, held by the app or another CLI). */
export function assertNoCrawl(ctx: Context): void {
  const held = readLock(ctx.dataDir, CRAWL_LOCK);
  if (held !== null) throw new CliError("ALREADY_RUNNING", ALREADY_RUNNING);
}

/**
 * Records left `running` or `analysing` by a CLI killed hard become `interrupted` (resumable), as the app does at
 * startup (reconcilePlan). Does nothing while a crawl.lock is live that is not the caller's own (`ownCrawlId`, the id the
 * caller took the lock for): that other crawl really is running. A damaged crawl list is left for the command to deal
 * with (create moves it aside; the others report it).
 */
export function fixStaleRecords(ctx: Context, ownCrawlId?: string): void {
  const held = readLock(ctx.dataDir, CRAWL_LOCK);
  if (held !== null && (ownCrawlId === undefined || held.crawlId !== ownCrawlId)) return;
  let records;
  try {
    records = ctx.records.list();
  } catch (e) {
    if (e instanceof CliError && e.code === "DATA_DAMAGED") return;
    throw e;
  }
  const dir = join(ctx.dataDir, "crawls");
  const files = existsSync(dir) ? readdirSync(dir) : [];
  for (const id of reconcilePlan(records, files).interrupt) {
    ctx.records.update(id, { status: "interrupted" }, { keepUpdatedAt: true });
  }
}

/**
 * Takes crawl.lock for `crawlId` ({pid, owner "cli"}); the caller releases it in a finally. Throws APP_RUNNING or
 * ALREADY_RUNNING when someone else holds a lock. The order every writer follows: take this lock FIRST, and only then
 * touch crawls.json (fixStaleRecords, create, update). crawls.json is a read-modify-write with no lock of its own; this
 * lock is what keeps two CLIs from writing it at once. (The exclusive create in acquireLock decides a race.)
 */
export function takeCrawlLock(ctx: Context, crawlId: string): { release(): void } {
  assertNoApp(ctx);
  const lock = acquireLock(ctx.dataDir, CRAWL_LOCK, { owner: "cli", crawlId }, { now: ctx.now });
  if (!lock.ok) throw new CliError("ALREADY_RUNNING", ALREADY_RUNNING);
  return { release: () => lock.release() };
}
