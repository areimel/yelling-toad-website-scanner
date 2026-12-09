// The app's side of sharing its data folder with the command line tool: app.lock for the whole run, crawl.lock while the
// app crawls, and the watch that re-reads the crawl list while the CLI crawls. Lock rules: dataLock.ts. Needs electron.
import { app } from "electron";
import { collection } from "../../store/collection";
import { log } from "../logger";
import { createCliLockWatch } from "./cliLockWatchCore";
import { acquireLock, APP_LOCK, CRAWL_LOCK, readLock, type LockInfo } from "./dataLock";

const dataDir = (): string => app.getPath("userData");

export const readCrawlLock = (): LockInfo | null => readLock(dataDir(), CRAWL_LOCK);

let appLock: { release(): void } | null = null;

/**
 * Startup, after the store opened. Only the instance that won app.requestSingleInstanceLock() gets here (appMain.ts), and
 * that lock is per profile, so no other app instance uses this data folder: an app.lock owned by "app" is a leftover
 * (a crash, a reused pid) and is replaced. In dev two instances with different profiles never share a folder. A holder
 * owned by the CLI is still respected: it is logged and the app carries on.
 */
export function takeAppLock(): void {
  try {
    const r = acquireLock(dataDir(), APP_LOCK, { owner: "app", replaceOwner: "app" });
    if (r.ok) appLock = r; else log.warn("main", `app.lock is held by process ${r.holder.pid}; carrying on`);
  } catch (e) {
    log.warn("main", "Could not take app.lock", e);
  }
}

export function releaseAppLock(): void {
  appLock?.release();
  appLock = null;
}

/** The crawl lock for a crawl the app is about to run: ok, or the live holder that blocks it. Other failures throw. */
export const takeCrawlLock = (crawlId: string) => acquireLock(dataDir(), CRAWL_LOCK, { owner: "app", crawlId });

/** Re-reads crawls.json (never writes it) and pushes data:changed when it differs. */
const reloadCrawls = (): void => { collection("crawls").reload(); };

let onCliGone: (() => void) | null = null;
/** What to do when a live CLI crawl lock goes away (appMain registers the crawl reconcile; kept out of here to avoid an import cycle). */
export const setCliGoneHandler = (fn: () => void): void => { onCliGone = fn; };

const cliWatch = createCliLockWatch({ read: readCrawlLock, reload: reloadCrawls, onGone: () => onCliGone?.() });

/** Startup and window focus: starts the watch when a CLI crawl is live. `force` also reloads when none is (focus). */
export const checkCliCrawl = (force = false): void => { cliWatch.check(force); };
export const stopCliWatch = (): void => cliWatch.stop();
