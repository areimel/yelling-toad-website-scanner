// Owns the crawl worker (one crawl at a time) and keeps the `crawls` records, the tray and the page in step with it.
// Every worker is tagged by its Run object: a late message or exit from an earlier worker is ignored because
// `current` is no longer that Run.
import { Worker } from "node:worker_threads";
import { isWorkerMessage, type MainToWorker, type RenderRequest, type StartMessage, type WorkerStatus, type WorkerToMain } from "../../../shared/crawl/protocol";
import { parseStartUrl } from "../../../shared/crawl/startUrl";
import { toCrawlConfig } from "../../../shared/crawl/crawlSettings";
import type { CrawlCounters, CrawlMode, CrawlProgress, CrawlStatus, StartCrawlResult } from "../../../shared/crawl/types";
import { emit } from "../../ipc/handle";
import { collection } from "../../store/collection";
import { getSettings } from "../../store/settings";
import { showWindow } from "../../window";
import { log } from "../logger";
import { notify } from "../notifications";
import { setPreventSleep } from "../powerSave";
import { setTrayStatus } from "../tray";
import { newRun, type Run } from "./crawlRun";
import { crawlIdOfFile } from "./crawlFilesCore";
import { crawlFileExists, crawlPath, deleteCrawlFiles, listCrawlFiles } from "./crawlFiles";
import {
  ALREADY_RUNNING, RATE_WINDOW_MS, SHUTDOWN_MS, ANALYSIS_TIMEOUT_MS, buildProgress, exitStatus, finishedNotice, hostName, isSettled, pushRate,
  readyTimeoutMs, recordPatch, resumeError, signalKillMs, trayText, workerBundlePath,
} from "./crawlManagerCore";
import { closeAllReaders, closeReader } from "./crawlReader";
import { renderPage } from "./crawlRender";
import { destroyRenderPool, prepareRenderPool } from "./renderPool";
import { STOPPED, failure, sanitizeRenderRequest } from "./renderCore";

const TERMINATE_GRACE_MS = 2_000;
const MAX_WORKER_LOG_LINES = 200;

let current: Run | null = null;
const crawls = () => collection("crawls");

const startError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

function progressOf(run: Run): CrawlProgress {
  return buildProgress({ crawlId: run.crawlId, status: run.status, counters: run.counters, elapsedMs: run.elapsedMs, epoch: run.epoch, samples: run.samples });
}

/** The latest progress of the running crawl, or null when none runs. */
export function activeProgress(): CrawlProgress | null {
  return current === null ? null : progressOf(current);
}

export const hasActiveCrawl = (): boolean => current !== null;
/** The epoch rows of this crawl are stamped with: the running crawl's latest, else 0. */
export const epochOf = (crawlId: string): number => (current?.crawlId === crawlId ? current.epoch : 0);
/** True while the worker of this crawl has not yet posted ready: its database may not be opened yet. */
export const isStarting = (crawlId: string): boolean => current?.crawlId === crawlId && !current.ready;

function post(run: Run, msg: MainToWorker): void {
  try { run.worker.postMessage(msg); } catch (e) { log.warn("crawl", "Could not message the crawl worker", e); }
}

function patchRecord(crawlId: string, patch: Record<string, unknown>): void {
  try {
    crawls().update(crawlId, patch, { keepUpdatedAt: true });
  } catch (e) {
    log.warn("crawl", `Could not update the crawl record: ${startError(e).message}`);
  }
}

function setTimer(run: Run, ms: number, fn: () => void): void {
  if (run.timer !== null) clearTimeout(run.timer);
  run.timer = setTimeout(fn, ms);
}

/** terminate() after `ms`; if the worker is still there TERMINATE_GRACE_MS later, end the run by hand. */
function armKill(run: Run, ms: number): void {
  setTimer(run, ms, () => {
    run.killedByMain = true;
    void run.worker.terminate();
    setTimer(run, TERMINATE_GRACE_MS, () => onExit(run));
  });
}

function applyStatus(run: Run, status: CrawlStatus, error?: string): void {
  run.status = status;
  if (isSettled(status)) run.settled = status as WorkerStatus;
  if (error !== undefined) log.warn("crawl", `Crawl ${run.crawlId} ${status}: ${error}`);
  const p = progressOf(run);
  run.throttle.push(p);
  run.throttle.flush();
  patchRecord(run.crawlId, recordPatch(status, run.counters, Date.now()));
  setTrayStatus(trayText(p));
  // A stop drains and then analyses, and that analysis must finish (the crawl ends stopped). Only a stop or pause
  // sent while analysis is running cuts it short: signal() arms the short timer then.
  if (status === "analysing") armKill(run, ANALYSIS_TIMEOUT_MS);
  if (status === "done") {
    const n = finishedNotice(run.name, p);
    notify({ ...n, onClick: showWindow });
  }
}

function onProgress(run: Run, m: Extract<WorkerToMain, { t: "progress" }>): void {
  run.counters = m.counters;
  run.epoch = m.epoch;
  run.elapsedMs = m.elapsedMs;
  run.samples = pushRate(run.samples, { t: Date.now(), crawled: m.counters.crawled }, RATE_WINDOW_MS);
  const p = progressOf(run);
  run.throttle.push(p);
  const now = Date.now();
  if (now - run.lastTrayAt >= 1000) {
    run.lastTrayAt = now;
    setTrayStatus(trayText(p));
  }
}

function onRender(run: Run, raw: RenderRequest): void {
  const req = sanitizeRenderRequest(raw);       // the worker is not trusted: http(s) only, bounded times
  const checked = req === null ? Promise.resolve(failure("Not a web address")) : renderPage(req);
  checked.then(
    (r) => ({ ok: r.ok, finalUrl: r.finalUrl, status: r.status, html: r.html, truncated: r.truncated, error: r.error }),
    (e: unknown) => ({ ok: false, finalUrl: null, status: null, html: null, truncated: false, error: startError(e).message }),
  ).then((r) => {
    if (current !== run || r.error === STOPPED) return;   // the crawl ended, or the pool was shut: the worker requeues it
    post(run, { t: "rendered", reqId: raw.reqId, ...r });
  });
}

function onMessage(run: Run, raw: unknown): void {
  if (current !== run) return;
  if (!isWorkerMessage(raw)) {
    if (!run.invalidLogged) { run.invalidLogged = true; log.warn("crawl", "Dropped an invalid message from the crawl worker"); }
    return;
  }
  switch (raw.t) {
    case "ready":
      run.ready = true;
      if (run.timer !== null) { clearTimeout(run.timer); run.timer = null; }
      run.readyWait?.resolve();
      run.readyWait = null;
      break;
    case "progress": onProgress(run, raw); break;
    case "status": applyStatus(run, raw.status, raw.error); break;
    case "render": onRender(run, raw); break;
    case "log":
      if (run.logLines++ < MAX_WORKER_LOG_LINES) log[raw.level]("crawl", raw.msg);
      break;
  }
}

function cleanup(run: Run): void {
  if (run.cleaned) return;
  run.cleaned = true;
  if (current === run) { current = null; destroyRenderPool(); }
  if (run.timer !== null) clearTimeout(run.timer);
  run.timer = null;
  run.throttle.cancel();
  run.worker.removeAllListeners();
  run.worker.on("error", () => { /* late errors of a finished worker */ });
  setPreventSleep(false, "prevent-app-suspension");
  setTrayStatus(null);
  for (const done of run.exitWaiters.splice(0)) done();
}

function onExit(run: Run): void {
  if (current !== run) return;
  if (!run.ready) {
    cleanup(run);
    run.readyWait?.reject(new Error("The crawl engine stopped before it could start. Try again."));
    run.readyWait = null;
    return;
  }
  if (run.settled === null) {
    const status = exitStatus({ settled: null, errored: run.errored, killedByMain: run.killedByMain });
    applyStatus(run, status, status === "failed" ? "The crawl stopped unexpectedly" : undefined);
  }
  cleanup(run);
}

/** Spawns the worker and resolves after it posts ready. Throws (and leaves no run behind) if it cannot. */
function launch(crawlId: string, rec: { name: string; startUrl: string; mode: CrawlMode }, resume: boolean): Promise<void> {
  const msg: StartMessage = {
    t: "start", crawlId, dbPath: crawlPath(crawlId), startUrl: rec.startUrl, mode: rec.mode,
    config: toCrawlConfig(getSettings()), resume,
  };
  if (rec.mode === "rendered") prepareRenderPool({ concurrency: msg.config.concurrency, userAgent: msg.config.userAgent });
  const worker = new Worker(workerBundlePath(__dirname), { workerData: msg, resourceLimits: { maxOldGenerationSizeMb: 2048 } });
  const run = newRun(crawlId, rec.name, worker, (p) => emit("crawl:progress", p));
  current = run;
  setPreventSleep(true, "prevent-app-suspension");
  worker.on("message", (m: unknown) => onMessage(run, m));
  worker.on("error", (e) => { run.errored = true; log.error("crawl", "The crawl worker failed", e); });
  worker.on("exit", () => onExit(run));
  return new Promise<void>((resolve, reject) => {
    run.readyWait = { resolve, reject };
    setTimer(run, readyTimeoutMs(resume), () => {
      run.readyWait = null;
      run.killedByMain = true;
      // Wait for the thread to be gone before the caller deletes the files: a worker still opening the database could recreate it.
      void worker.terminate().catch(() => undefined).then(() => {
        cleanup(run);
        reject(new Error("The crawl engine did not start in time. Try again."));
      });
    });
    post(run, msg);
  });
}

export async function startCrawl(args: { url: string; mode: CrawlMode }): Promise<StartCrawlResult> {
  if (current !== null) throw new Error(ALREADY_RUNNING);
  const parsed = parseStartUrl(args.url);
  if (!parsed.ok) throw new Error(parsed.error);
  const name = hostName(parsed.url);
  const rec = crawls().create({
    name, startUrl: parsed.url, mode: args.mode, status: "running", urlCount: 0, issueCount: 0, startedAt: Date.now(), finishedAt: null,
  });
  try {
    await launch(rec.id, { name, startUrl: parsed.url, mode: args.mode }, false);
  } catch (e) {
    // Nothing was crawled: leave no record and no file behind.
    try { deleteCrawlFiles(rec.id); crawls().remove(rec.id); } catch (e2) { log.warn("crawl", "Could not clean up a crawl that did not start", e2); }
    throw startError(e);
  }
  return { crawlId: rec.id };
}

export async function resumeCrawl(crawlId: string): Promise<void> {
  if (current !== null) throw new Error(ALREADY_RUNNING);
  const rec = crawls().get(crawlId);
  const problem = resumeError(rec?.status, rec !== undefined && crawlFileExists(crawlId));
  if (problem !== null || rec === undefined) throw new Error(problem ?? "That crawl no longer exists.");
  const before = rec.status;
  patchRecord(crawlId, { status: "running", finishedAt: null });
  try {
    await launch(crawlId, { name: rec.name, startUrl: rec.startUrl, mode: rec.mode }, true);
  } catch (e) {
    patchRecord(crawlId, { status: before });
    throw startError(e);
  }
}

/** Posts pause or stop to the worker of this crawl and resolves when it has exited. No-op when it is not the running crawl. */
async function signal(crawlId: string, kind: "pause" | "stop"): Promise<void> {
  const run = current;
  if (run === null || run.crawlId !== crawlId) return;
  const gone = new Promise<void>((res) => run.exitWaiters.push(res));
  run.signalled = true;
  post(run, { t: kind });           // an analysing worker cannot read it: the kill timer ends it (status interrupted, resumable)
  armKill(run, signalKillMs(run.status));
  await gone;
}

export const pauseCrawl = (crawlId: string): Promise<void> => signal(crawlId, "pause");
export const stopCrawl = (crawlId: string): Promise<void> => signal(crawlId, "stop");

export function deleteCrawl(crawlId: string): void {
  if (current?.crawlId === crawlId) throw new Error("Stop the crawl before deleting it.");
  closeReader(crawlId);
  deleteCrawlFiles(crawlId);
  if (crawls().get(crawlId) !== undefined) crawls().remove(crawlId);
}

/** Quit and window close: pause the running crawl (so it can resume), terminate it after SHUTDOWN_MS, close the readers. */
export function shutdownCrawls(): Promise<void> {
  const run = current;
  if (run === null) { closeAllReaders(); return Promise.resolve(); }
  run.closing ??= (async () => {
    const gone = new Promise<void>((res) => run.exitWaiters.push(res));
    post(run, { t: "pause" });
    armKill(run, SHUTDOWN_MS);
    await gone;
    closeAllReaders();
  })();
  return run.closing;
}

/** Settings > Data > Reset: stop whatever runs, close the readers, delete every crawl file. */
export async function resetCrawls(): Promise<void> {
  // A new crawl may start while this waits: keep going until none runs. Everything after the loop is synchronous,
  // so no worker can open a file that is deleted below.
  for (let run = current; run !== null; run = current) {
    const gone = new Promise<void>((res) => run.exitWaiters.push(res));
    post(run, { t: "stop" });
    armKill(run, 0);              // no drain: the data is going away
    await gone;
  }
  closeAllReaders();
  for (const name of listCrawlFiles()) {
    const id = crawlIdOfFile(name);
    if (id !== null) deleteCrawlFiles(id);
  }
}

