// The crawl worker entry (built to dist-electron/crawlWorker.js). Runs as a worker_threads Worker, or as an Electron
// utilityProcess (process.parentPort) as a fallback. Speaks shared/crawl/protocol.ts. Must never import electron.
//
// Start: workerData (when it is a valid start message) or the first "start" message. Opens the crawl file, runs the
// engine, closes the store and the database, then lets the thread end. "pause" and "stop" go to the engine;
// "rendered" answers a render request by reqId (a request with no answer in timeoutMs + settleMs + 10 s fails).
import { parentPort, workerData } from "node:worker_threads";
import type { DatabaseSync } from "node:sqlite";
import { isMainMessage, isWorkerMessage, type MainToWorker, type RenderResult, type StartMessage, type WorkerToMain } from "../../shared/crawl/protocol";
import { openDatabase } from "../store/sql/dbOpen";
import { createEngine, type Engine } from "./engine";
import type { RenderOutcome } from "./pagePipeline";
import { CRAWL_MIGRATIONS, WRITER_CLOSE_CHECKPOINT, WRITER_PRAGMAS } from "./schema";

export interface WorkerPort {
  post(msg: unknown): void;
  onMessage(fn: (msg: unknown) => void): void;
  /** Stop listening so the thread can end. */
  close(): void;
}

interface UtilityParentPort {
  postMessage(msg: unknown): void;
  on(event: "message", fn: (e: { data: unknown }) => void): void;
  removeAllListeners(event?: string): void;
}

/** worker_threads' parentPort, else Electron utilityProcess' process.parentPort, else null. */
export function choosePort(): WorkerPort | null {
  if (parentPort !== null) {
    const p = parentPort;
    return { post: (m) => p.postMessage(m), onMessage: (fn) => { p.on("message", fn); }, close: () => { p.removeAllListeners("message"); p.unref(); } };
  }
  const up = (process as unknown as { parentPort?: UtilityParentPort }).parentPort;
  if (up !== undefined) {
    return { post: (m) => up.postMessage(m), onMessage: (fn) => up.on("message", (e) => fn(e.data)), close: () => up.removeAllListeners("message") };
  }
  return null;
}

const RENDER_SLACK_MS = 10_000;

export function runWorker(port: WorkerPort, initial: unknown): void {
  let engine: Engine | null = null;
  let started = false;
  let finished = false;
  let reqSeq = 0;
  const renders = new Map<number, { resolve(r: RenderOutcome): void; timer: ReturnType<typeof setTimeout> }>();

  const post = (msg: WorkerToMain): void => {
    if (isWorkerMessage(msg)) port.post(msg);
    else port.post({ t: "log", level: "error", msg: `Dropped a malformed worker message (${String((msg as { t?: unknown }).t)})` });
  };

  const end = (): void => {
    finished = true;
    for (const r of renders.values()) clearTimeout(r.timer);
    renders.clear();
    port.close();
    // Anything still holding the event loop (keep-alive sockets) gets a moment, then the thread ends.
    setTimeout(() => process.exit(0), 1000).unref();
  };

  const failEarly = (e: unknown): void => {
    post({ t: "status", status: "failed", error: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    end();
  };

  function render(url: string, timeoutMs: number, settleMs: number): Promise<RenderOutcome> {
    const reqId = ++reqSeq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        renders.delete(reqId);
        resolve({ ok: false, finalUrl: null, status: null, html: null, truncated: false, error: "Rendering timed out" });
      }, timeoutMs + settleMs + RENDER_SLACK_MS);
      renders.set(reqId, { resolve, timer });
      post({ t: "render", reqId, url, timeoutMs, settleMs });
    });
  }

  function onRendered(m: RenderResult): void {
    const r = renders.get(m.reqId);
    if (r === undefined) return;
    clearTimeout(r.timer);
    renders.delete(m.reqId);
    r.resolve({ ok: m.ok, finalUrl: m.finalUrl, status: m.status, html: m.html, truncated: m.truncated, error: m.error });
  }

  function start(m: StartMessage): void {
    if (started) return;
    started = true;
    let db: DatabaseSync;
    try {
      const opened = openDatabase(m.dbPath, {
        migrations: CRAWL_MIGRATIONS, quickCheck: false, onDamage: "throw", now: Date.now,
        warn: (msg) => post({ t: "log", level: "warn", msg: msg.slice(0, 500) }),
      });
      db = opened.db;
      if (opened.newer) {
        db.close();
        throw new Error("This crawl was saved by a newer version of the app");
      }
      db.exec(WRITER_PRAGMAS);
    } catch (e) { failEarly(e); return; }
    const eng = createEngine({
      db, post, now: Date.now, render: m.mode === "rendered" ? render : undefined,
      start: { crawlId: m.crawlId, startUrl: m.startUrl, mode: m.mode, config: m.config, resume: m.resume },
    });
    engine = eng;
    void eng.done.then(() => {
      try { db.exec(WRITER_CLOSE_CHECKPOINT); } catch { /* a reader mid-read: the -wal is emptied later */ }
      try { db.close(); } catch (e) { post({ t: "log", level: "warn", msg: `Closing the crawl file failed: ${String(e)}`.slice(0, 500) }); }
      end();
    });
  }

  port.onMessage((raw) => {
    if (finished) return;
    if (!isMainMessage(raw)) { post({ t: "log", level: "warn", msg: "Ignored a malformed message from main" }); return; }
    const m: MainToWorker = raw;
    if (m.t === "start") start(m);
    else if (m.t === "pause") engine?.pause();
    else if (m.t === "stop") engine?.stop();
    else onRendered(m);
  });

  const fatal = (e: unknown): void => {
    if (finished) return;
    failEarly(e);
    setTimeout(() => process.exit(1), 200).unref();
  };
  process.on("uncaughtException", fatal);
  process.on("unhandledRejection", fatal);

  if (isMainMessage(initial) && initial.t === "start") start(initial);
}

const port = choosePort();
if (port !== null) runWorker(port, workerData);
