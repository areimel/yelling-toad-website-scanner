// One crawl worker from spawn to exit, without Electron: the ready wait, status and progress bookkeeping, render
// answers, pause/stop signals and the kill timers. crawlManager (the app) and the CLI each wrap it with their own hooks.
// A session ignores everything once it has ended (`cleaned`): a late message or exit from its worker changes nothing.
import { Worker } from "node:worker_threads";
import { isWorkerMessage, type LogLevel, type MainToWorker, type RenderRequest, type StartMessage, type WorkerStatus, type WorkerToMain } from "../../../shared/crawl/protocol";
import type { CrawlCounters, CrawlProgress, CrawlStatus } from "../../../shared/crawl/types";
import { ANALYSIS_TIMEOUT_MS, RATE_WINDOW_MS, SHUTDOWN_MS, buildProgress, exitStatus, isSettled, pushRate, readyTimeoutMs, signalKillMs } from "./crawlManagerCore";
import { newRun, type Run, type WorkerLike } from "./crawlRun";
import { STOPPED, failure, sanitizeRenderRequest, type RenderOutcome } from "./renderCore";

export type { WorkerLike } from "./crawlRun";
export const TERMINATE_GRACE_MS = 2_000;
export const MAX_WORKER_LOG_LINES = 200;
export const WORKER_HEAP_MB = 2048;
export const NOT_IN_TIME = "The crawl engine did not start in time. Try again.";
export const STOPPED_EARLY = "The crawl engine stopped before it could start. Try again.";
export const UNEXPECTED_EXIT = "The crawl stopped unexpectedly";
export const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

export type SpawnWorker = (path: string, opts: { workerData: StartMessage; resourceLimits: { maxOldGenerationSizeMb: number } }) => WorkerLike;
const defaultSpawn: SpawnWorker = (path, opts) => new Worker(path, opts);

export interface StatusEvent { status: CrawlStatus; error?: string; progress: CrawlProgress; counters: CrawlCounters }

export interface SessionEnd {
  started: boolean;          // false: the worker never posted ready (ready rejects)
  status: CrawlStatus;       // last applied status ("running" if none was ever applied)
  counters: CrawlCounters; elapsedMs: number; epoch: number;
  error: string | null;      // error of the last applied status, else null
}

export interface CrawlSessionHooks {
  /** Every valid progress message, after counters, epoch, elapsed and rate samples are updated. */
  onProgress(p: CrawlProgress): void;
  /** Every applied status: worker-posted (also before ready), or the exitStatus one on an exit without a settled status. */
  onStatus(e: StatusEvent): void;
  /** Session warnings, the worker's error event, and worker log lines (the first MAX_WORKER_LOG_LINES only). */
  log(level: LogLevel, msg: string, err?: unknown): void;
  /** Answers a sanitised render request. Absent: every request fails "Rendering is not available". */
  render?(req: RenderRequest): Promise<RenderOutcome>;
  /** Exactly once, when the run ends; before `ended` resolves, signal() callers resume and `ready` rejects. */
  onEnd(session: CrawlSession, end: SessionEnd): void;
}

export interface CrawlSessionOptions {
  workerPath: string;
  start: StartMessage;       // workerData and the first message; crawlId and resume come from here
  hooks: CrawlSessionHooks;
  spawn?: SpawnWorker;       // tests inject a fake
}

export interface CrawlSession {
  readonly crawlId: string;
  /** Resolves on "ready". Rejects with STOPPED_EARLY (exit before ready) or NOT_IN_TIME (after the thread is gone). */
  readonly ready: Promise<void>;
  /** Never rejects. */
  readonly ended: Promise<SessionEnd>;
  isReady(): boolean;
  isEnded(): boolean;
  progress(): CrawlProgress;
  epoch(): number;
  status(): CrawlStatus;
  /** Posts pause|stop, arms the kill (default signalKillMs(status) read now), resolves on exit. Ended: resolves at once, posts nothing. */
  signal(kind: "pause" | "stop", killAfterMs?: number): Promise<void>;
  /** No message, armKill(0), resolves on exit (status interrupted unless settled). */
  kill(): Promise<void>;
  /** Memoised: the first call does signal("pause", SHUTDOWN_MS); later calls return the same promise. */
  shutdown(): Promise<void>;
}

/** Spawns the worker synchronously (a spawn throw propagates, with no hook called). Never calls a hook synchronously. */
export function startCrawlSession(o: CrawlSessionOptions): CrawlSession {
  const { hooks, start } = o;
  const worker = (o.spawn ?? defaultSpawn)(o.workerPath, { workerData: start, resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB } });
  const run: Run = newRun(start.crawlId, worker);
  let resolveEnded!: (e: SessionEnd) => void;
  const ended = new Promise<SessionEnd>((res) => { resolveEnded = res; });

  const progress = (): CrawlProgress =>
    buildProgress({ crawlId: run.crawlId, status: run.status, counters: run.counters, elapsedMs: run.elapsedMs, epoch: run.epoch, samples: run.samples });

  function post(msg: MainToWorker): void {
    try { run.worker.postMessage(msg); } catch (e) { hooks.log("warn", "Could not message the crawl worker", e); }
  }

  // One shared slot: the ready timeout, then whichever drain/kill timer was armed last.
  function setTimer(ms: number, fn: () => void): void {
    if (run.timer !== null) clearTimeout(run.timer);
    run.timer = setTimeout(fn, ms);
  }

  /** terminate() after `ms`; if the worker is still there TERMINATE_GRACE_MS later, end the run by hand. */
  function armKill(ms: number): void {
    setTimer(ms, () => {
      run.killedByMain = true;
      void run.worker.terminate();
      setTimer(TERMINATE_GRACE_MS, onExit);
    });
  }

  function applyStatus(status: CrawlStatus, error?: string): void {
    run.status = status;
    if (isSettled(status)) run.settled = status as WorkerStatus;
    if (error !== undefined) {
      run.lastError = error;
      hooks.log("warn", `Crawl ${run.crawlId} ${status}: ${error}`);
    }
    hooks.onStatus({ status, error, progress: progress(), counters: run.counters });
    // A stop drains and then analyses, and that analysis must finish (the crawl ends stopped). Only a stop or pause
    // sent while analysis is running cuts it short: signal() arms the short timer then.
    if (status === "analysing") armKill(ANALYSIS_TIMEOUT_MS);
  }

  function onProgress(m: Extract<WorkerToMain, { t: "progress" }>): void {
    run.counters = m.counters;
    run.epoch = m.epoch;
    run.elapsedMs = m.elapsedMs;
    run.samples = pushRate(run.samples, { t: Date.now(), crawled: m.counters.crawled }, RATE_WINDOW_MS);
    hooks.onProgress(progress());
  }

  function onRender(raw: RenderRequest): void {
    const req = sanitizeRenderRequest(raw);       // the worker is not trusted: http(s) only, bounded times
    let answer: Promise<RenderOutcome>;
    if (req === null) answer = Promise.resolve(failure("Not a web address"));
    else if (hooks.render === undefined) answer = Promise.resolve(failure("Rendering is not available"));
    else {
      try { answer = hooks.render(req); } catch (e) { answer = Promise.reject(e); }
    }
    answer.then(
      (r) => ({ ok: r.ok, finalUrl: r.finalUrl, status: r.status, html: r.html, truncated: r.truncated, error: r.error }),
      (e: unknown) => ({ ok: false, finalUrl: null, status: null, html: null, truncated: false, error: asError(e).message }),
    ).then((r) => {
      if (run.cleaned || r.error === STOPPED) return;   // the crawl ended, or the pool was shut: the worker requeues it
      post({ t: "rendered", reqId: raw.reqId, ...r });
    });
  }

  function onMessage(raw: unknown): void {
    if (run.cleaned) return;
    if (!isWorkerMessage(raw)) {
      if (!run.invalidLogged) { run.invalidLogged = true; hooks.log("warn", "Dropped an invalid message from the crawl worker"); }
      return;
    }
    switch (raw.t) {
      case "ready":
        run.ready = true;
        // Clears whatever timer is in the slot, a kill armed by a signal sent before ready included (harmless: the
        // worker starts its engine from workerData before it reads any message).
        if (run.timer !== null) { clearTimeout(run.timer); run.timer = null; }
        run.readyWait?.resolve();
        run.readyWait = null;
        break;
      case "progress": onProgress(raw); break;
      case "status": applyStatus(raw.status, raw.error); break;
      case "render": onRender(raw); break;
      case "log":
        if (run.logLines++ < MAX_WORKER_LOG_LINES) hooks.log(raw.level, raw.msg);
        break;
    }
  }

  function cleanup(): void {
    if (run.cleaned) return;
    run.cleaned = true;
    if (run.timer !== null) clearTimeout(run.timer);
    run.timer = null;
    run.worker.removeAllListeners();
    run.worker.on("error", () => { /* late errors of a finished worker */ });
    const end: SessionEnd = {
      started: run.ready, status: run.status, counters: run.counters, elapsedMs: run.elapsedMs, epoch: run.epoch, error: run.lastError,
    };
    // The hook runs before `ended` resolves: callers waiting on a signal() find the owner's state already reset.
    try { hooks.onEnd(session, end); } catch (e) { hooks.log("error", "Crawl cleanup failed", e); }
    resolveEnded(end);
  }

  function onExit(): void {
    if (run.cleaned) return;
    if (!run.ready) {
      cleanup();
      run.readyWait?.reject(new Error(STOPPED_EARLY));
      run.readyWait = null;
      return;
    }
    if (run.settled === null) {
      const status = exitStatus({ settled: null, errored: run.errored, killedByMain: run.killedByMain });
      applyStatus(status, status === "failed" ? UNEXPECTED_EXIT : undefined);
    }
    cleanup();
  }

  function onReadyTimeout(): void {
    const w = run.readyWait;
    run.readyWait = null;
    run.killedByMain = true;
    // Wait for the thread to be gone before the caller deletes the files: a worker still opening the database could recreate it.
    void run.worker.terminate().catch(() => undefined).then(() => {
      cleanup();
      w?.reject(new Error(NOT_IN_TIME));
    });
  }

  function signal(kind: "pause" | "stop", killAfterMs?: number): Promise<void> {
    if (run.cleaned) return Promise.resolve();
    post({ t: kind });           // an analysing worker cannot read it: the kill timer ends it (status interrupted, resumable)
    armKill(killAfterMs ?? signalKillMs(run.status));
    return ended.then(() => undefined);
  }

  const session: CrawlSession = {
    crawlId: run.crawlId,
    ready: new Promise<void>((resolve, reject) => { run.readyWait = { resolve, reject }; }),
    ended,
    isReady: () => run.ready,
    isEnded: () => run.cleaned,
    progress,
    epoch: () => run.epoch,
    status: () => run.status,
    signal,
    kill(): Promise<void> {
      if (run.cleaned) return Promise.resolve();
      armKill(0);
      return ended.then(() => undefined);
    },
    shutdown(): Promise<void> {
      run.closing ??= signal("pause", SHUTDOWN_MS);
      return run.closing;
    },
  };
  session.ready.catch(() => undefined);     // never an unhandled rejection when the caller does not await it

  worker.on("message", onMessage);
  worker.on("error", (e) => { run.errored = true; hooks.log("error", "The crawl worker failed", e); });
  worker.on("exit", onExit);
  setTimer(readyTimeoutMs(start.resume), onReadyTimeout);
  post(start);
  return session;
}
