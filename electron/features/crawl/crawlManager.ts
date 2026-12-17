// The app's side of the crawl: owns the one running crawlSession (one crawl at a time) and keeps the `crawls` records,
// the tray, the notification, power save, the render pool and the page's progress pushes in step with it. The worker
// lifecycle itself lives in crawlSession.ts; once a session has ended it ignores its worker, so a late message or exit
// from an earlier crawl cannot touch the current one.
import type { StartMessage } from "../../../shared/crawl/protocol";
import { parseStartUrl } from "../../../shared/crawl/startUrl";
import { toCrawlConfig } from "../../../shared/crawl/crawlSettings";
import type { OutputSpec } from "../../../shared/crawl/outputs";
import type { CrawlConfig, CrawlMode, CrawlProgress, CrawlStatus, StartCrawlResult } from "../../../shared/crawl/types";
import { createThrottle } from "../../../shared/throttle";
import { emit } from "../../ipc/handle";
import { collection } from "../../store/collection";
import { getSettings } from "../../store/settings";
import { showWindow } from "../../window";
import { log } from "../logger";
import { notify } from "../notifications";
import { setPreventSleep } from "../powerSave";
import { setTrayStatus } from "../tray";
import { crawlIdOfFile } from "./crawlFilesCore";
import { crawlFileExists, crawlPath, deleteCrawlFiles, listCrawlFiles, removeAllOutputs } from "./crawlFiles";
import { ALREADY_RUNNING, cliLockRefusal, finishedNotice, hostName, recordPatch, resumeError, trayMenuText, trayText, workerBundlePath } from "./crawlManagerCore";
import { closeAllReaders, closeReader } from "./crawlReader";
import { renderPage } from "./crawlRender";
import { readCrawlLock, takeCrawlLock } from "./dataFolder";
import { asError, startCrawlSession, type CrawlSession } from "./crawlSession";
import { destroyRenderPool, prepareRenderPool } from "./renderPool";

let current: CrawlSession | null = null;
const crawls = () => collection("crawls");

export interface CrawlEnd { crawlId: string; status: CrawlStatus | null }   // null: the worker never got ready
const endListeners: ((end: CrawlEnd) => void)[] = [];
/** The job queue and the output jobs listen here (they import this module, not the other way round). Returns the remover. */
export function addCrawlEndListener(cb: (end: CrawlEnd) => void): () => void {
  endListeners.push(cb);
  return () => { const at = endListeners.indexOf(cb); if (at >= 0) endListeners.splice(at, 1); };
}

/** After the lock is released and `current` is cleared, on a later tick; a throwing listener is logged and the rest still hear it. */
function announceEnd(crawlId: string, status: CrawlStatus | null): void {
  setImmediate(() => {
    for (const cb of [...endListeners]) {
      try { cb({ crawlId, status }); } catch (e) { log.warn("crawl", `A crawl end listener failed: ${asError(e).message}`); }
    }
  });
}

/** The latest progress of the running crawl, or null when none runs. */
export function activeProgress(): CrawlProgress | null {
  return current === null ? null : current.progress();
}

/** The id of the crawl this app is running, or null. */
export const activeCrawlId = (): string | null => current?.crawlId ?? null;
export const hasActiveCrawl = (): boolean => current !== null;
/** The epoch rows of this crawl are stamped with: the running crawl's latest, else 0. */
export const epochOf = (crawlId: string): number => (current?.crawlId === crawlId ? current.epoch() : 0);
/** True while the worker of this crawl has not yet posted ready: its database may not be opened yet. */
export const isStarting = (crawlId: string): boolean => current?.crawlId === crawlId && !current.isReady();

function patchRecord(crawlId: string, patch: Record<string, unknown>): void {
  try {
    crawls().update(crawlId, patch, { keepUpdatedAt: true });
  } catch (e) {
    log.warn("crawl", `Could not update the crawl record: ${asError(e).message}`);
  }
}

/** Spawns the worker and resolves after it posts ready. Throws (and leaves no session behind) if it cannot. */
function launch(
  crawlId: string, rec: { name: string; startUrl: string; mode: CrawlMode }, resume: boolean, outputs: OutputSpec | null = null,
): Promise<void> {
  const start: StartMessage = {
    t: "start", crawlId, dbPath: crawlPath(crawlId), startUrl: rec.startUrl, mode: rec.mode,
    config: withOutputs(toCrawlConfig(getSettings()), outputs), resume,
  };
  // The lock names this crawl; a live holder (the command line tool, a race) refuses before anything is spawned.
  const lock = takeCrawlLock(crawlId);
  if (!lock.ok) throw new Error(cliLockRefusal(lock.holder) ?? ALREADY_RUNNING);
  const throttle = createThrottle<CrawlProgress>((p) => emit("crawl:progress", p), 250);
  let lastTrayAt = 0;
  let s: CrawlSession;
  try {
    if (rec.mode === "rendered") prepareRenderPool({ concurrency: start.config.concurrency, userAgent: start.config.userAgent });
    s = startCrawlSession({
      workerPath: workerBundlePath(__dirname),
      start,
      hooks: {
        onProgress(p) {
          throttle.push(p);
          const now = Date.now();
          if (now - lastTrayAt >= 1000) {
            lastTrayAt = now;
            setTrayStatus(trayText(p), trayMenuText(p));
          }
        },
        onStatus({ status, progress: p, counters }) {
          throttle.push(p);
          throttle.flush();                 // before the record patch: the page sees the status change at once
          patchRecord(crawlId, recordPatch(status, counters, Date.now()));
          setTrayStatus(trayText(p), trayMenuText(p));
          if (status === "done") notify({ ...finishedNotice(rec.name, p), onClick: showWindow });
        },
        log: (level, msg, err) => log[level]("crawl", msg, err),
        render: renderPage,
        onEnd(sess, end) {
          try {
            if (current === sess) { current = null; destroyRenderPool(); }
            throttle.cancel();
            setPreventSleep(false, "prevent-app-suspension");
            setTrayStatus(null);
          } finally {
            lock.release();       // whatever above threw, the next crawl must not be refused by our own lock
          }
          announceEnd(crawlId, end.started ? end.status : null);
        },
      },
    });                                     // a spawn throw propagates here; current stays null
  } catch (e) { lock.release(); throw e; }
  current = s;
  setPreventSleep(true, "prevent-app-suspension");
  return s.ready;
}

/**
 * Throws the plain refusal while the command line tool runs a crawl: nothing is created or spawned before this. Otherwise
 * re-reads the list, so a write of ours (which saves the whole list) cannot undo what the tool changed since we last looked.
 */
function refuseWhileCliCrawls(): void {
  const busy = cliLockRefusal(readCrawlLock());
  if (busy !== null) throw new Error(busy);
  crawls().reload();
}

/** A job's own outputs replace the settings' spec; null leaves the settings' in place. A resume ignores this (the file's config wins). */
function withOutputs(config: CrawlConfig, outputs: OutputSpec | null): CrawlConfig {
  return outputs === null ? config : { ...config, outputs };
}

export async function startCrawl(args: { url: string; mode: CrawlMode; outputs?: OutputSpec | null }): Promise<StartCrawlResult> {
  if (current !== null) throw new Error(ALREADY_RUNNING);
  refuseWhileCliCrawls();
  const parsed = parseStartUrl(args.url);
  if (!parsed.ok) throw new Error(parsed.error);
  const name = hostName(parsed.url);
  const rec = crawls().create({
    name, startUrl: parsed.url, mode: args.mode, status: "running", urlCount: 0, issueCount: 0, startedAt: Date.now(), finishedAt: null,
  });
  try {
    await launch(rec.id, { name, startUrl: parsed.url, mode: args.mode }, false, args.outputs ?? null);
  } catch (e) {
    // Nothing was crawled: leave no record and no file behind.
    try { deleteCrawlFiles(rec.id); crawls().remove(rec.id); } catch (e2) { log.warn("crawl", "Could not clean up a crawl that did not start", e2); }
    throw asError(e);
  }
  return { crawlId: rec.id };
}

export async function resumeCrawl(crawlId: string): Promise<void> {
  if (current !== null) throw new Error(ALREADY_RUNNING);
  refuseWhileCliCrawls();
  const rec = crawls().get(crawlId);
  const problem = resumeError(rec?.status, rec !== undefined && crawlFileExists(crawlId));
  if (problem !== null || rec === undefined) throw new Error(problem ?? "That crawl no longer exists.");
  const before = rec.status;
  patchRecord(crawlId, { status: "running", finishedAt: null });
  try {
    await launch(crawlId, { name: rec.name, startUrl: rec.startUrl, mode: rec.mode }, true);
  } catch (e) {
    patchRecord(crawlId, { status: before });
    throw asError(e);
  }
}

/** Posts pause or stop to the worker of this crawl and resolves when it has exited. No-op when it is not the running crawl. */
async function signal(crawlId: string, kind: "pause" | "stop"): Promise<void> {
  const s = current;
  if (s === null || s.crawlId !== crawlId) return;
  await s.signal(kind);
}

export const pauseCrawl = (crawlId: string): Promise<void> => signal(crawlId, "pause");
export const stopCrawl = (crawlId: string): Promise<void> => signal(crawlId, "stop");

export function deleteCrawl(crawlId: string): void {
  if (current?.crawlId === crawlId) throw new Error("Stop the crawl before deleting it.");
  refuseWhileCliCrawls();
  closeReader(crawlId);
  deleteCrawlFiles(crawlId);
  if (crawls().get(crawlId) !== undefined) crawls().remove(crawlId);
}

/** Quit and window close: pause the running crawl (so it can resume), terminate it after SHUTDOWN_MS, close the readers. */
export function shutdownCrawls(): Promise<void> {
  const s = current;
  if (s === null) { closeAllReaders(); return Promise.resolve(); }
  return s.shutdown().then(() => closeAllReaders());
}

/** Settings > Data > Reset: stop whatever runs, close the readers, delete every crawl file. */
export async function resetCrawls(): Promise<void> {
  // The command line tool is writing one of these files: refuse before anything is stopped or deleted.
  const busy = cliLockRefusal(readCrawlLock());
  if (busy !== null) throw new Error(busy);
  // A new crawl may start while this waits: keep going until none runs. Everything after the loop is synchronous,
  // so no worker can open a file that is deleted below.
  for (let s = current; s !== null; s = current) await s.signal("stop", 0);   // no drain: the data is going away
  closeAllReaders();
  for (const name of listCrawlFiles()) {
    const id = crawlIdOfFile(name);
    if (id !== null) deleteCrawlFiles(id);
  }
  removeAllOutputs();   // folders of crawls whose file is already gone too
}
