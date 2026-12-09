// A stand-in for a worker_threads Worker plus a harness around startCrawlSession, for crawlSession.test.ts.
import { EventEmitter } from "node:events";
import { vi } from "vitest";
import type { LogLevel, RenderRequest, StartMessage, WorkerToMain } from "../../shared/crawl/protocol";
import type { CrawlProgress } from "../../shared/crawl/types";
import type { RenderOutcome } from "../../electron/features/crawl/renderCore";
import {
  startCrawlSession, type CrawlSession, type SessionEnd, type SpawnWorker, type StatusEvent, type WorkerLike,
} from "../../electron/features/crawl/crawlSession";
import { TEST_CONFIG } from "../engine/engineHelpers";

export class FakeWorker extends EventEmitter {
  posted: unknown[] = [];
  terminated = 0;
  private release: (() => void) | null = null;
  constructor(private autoExit = false) { super(); }
  postMessage(m: unknown): void { this.posted.push(m); }
  terminate(): Promise<number> {
    this.terminated++;
    if (this.autoExit) { this.emit("exit", 1); return Promise.resolve(1); }
    return new Promise<number>((resolve) => { this.release = () => resolve(1); });
  }
  /** Settles a pending terminate() (the thread is gone), without emitting exit. */
  finishTerminate(): void { this.release?.(); this.release = null; }
  /** What the worker posts to main. */
  send(m: WorkerToMain | Record<string, unknown> | string): void { this.emit("message", m); }
  postedTypes(): string[] { return this.posted.map((m) => (m as { t: string }).t); }
}

export const START: StartMessage = {
  t: "start", crawlId: "0123456789abcdef", dbPath: "/tmp/x.db", startUrl: "https://example.test/", mode: "raw",
  config: TEST_CONFIG, resume: false,
};
export const COUNTERS = { crawled: 0, queued: 0, discovered: 0, errors: 0, issues: 0 };
export const progressMsg = (crawled: number, epoch = 1, elapsedMs = 0): WorkerToMain =>
  ({ t: "progress", counters: { ...COUNTERS, crawled }, epoch, elapsedMs });
export const statusMsg = (status: "running" | "analysing" | "paused" | "done" | "stopped" | "failed", error?: string): WorkerToMain =>
  error === undefined ? { t: "status", status } : { t: "status", status, error };
export const renderMsg = (reqId: number, url = "https://example.test/p", timeoutMs = 1000, settleMs = 100): WorkerToMain =>
  ({ t: "render", reqId, url, timeoutMs, settleMs });

export interface HarnessOptions {
  autoExit?: boolean;
  start?: Partial<StartMessage>;
  /** Omitted: a hook that resolves ok. `null`: no render hook at all. */
  render?: ((req: RenderRequest) => Promise<RenderOutcome>) | null;
}

export const OK_RENDER: RenderOutcome = { ok: true, finalUrl: "https://example.test/p", status: 200, html: "<p>x</p>", truncated: false, error: null };

export interface Harness {
  worker: FakeWorker;
  session: CrawlSession;
  /** One ordered log of every hook call and of the ready promise settling. */
  calls: string[];
  statuses: StatusEvent[];
  progresses: CrawlProgress[];
  logs: { level: LogLevel; msg: string }[];
  ends: SessionEnd[];
  renderReqs: RenderRequest[];
  spawn: ReturnType<typeof vi.fn>;
  /** Rejection of `ready`, once it happened. */
  readyError: () => Error | null;
}

export function harness(o: HarnessOptions = {}): Harness {
  const worker = new FakeWorker(o.autoExit === true);
  const calls: string[] = [];
  const h = { statuses: [] as StatusEvent[], progresses: [] as CrawlProgress[], logs: [] as { level: LogLevel; msg: string }[], ends: [] as SessionEnd[], renderReqs: [] as RenderRequest[] };
  const spawn = vi.fn((_p: string, _o: unknown) => worker as unknown as WorkerLike);
  const render = o.render === undefined ? () => Promise.resolve(OK_RENDER) : o.render;
  const session = startCrawlSession({
    workerPath: "/bundle/crawlWorker.js",
    start: { ...START, ...o.start },
    spawn: spawn as unknown as SpawnWorker,
    hooks: {
      onProgress(p) { calls.push("progress"); h.progresses.push(p); },
      onStatus(e) { calls.push(`status:${e.status}`); h.statuses.push(e); },
      log(level, msg) { calls.push(`log:${level}`); h.logs.push({ level, msg }); },
      ...(render === null ? {} : { render: (req: RenderRequest) => { h.renderReqs.push(req); return render(req); } }),
      onEnd(_s, end) { calls.push("end"); h.ends.push(end); },
    },
  });
  let readyError: Error | null = null;
  session.ready.then(() => calls.push("ready:resolved"), (e: Error) => { readyError = e; calls.push(`ready:rejected:${e.message}`); });
  return { worker, session, calls, spawn, readyError: () => readyError, ...h };
}

/** A promise settled by hand. */
export function deferred<T>(): { promise: Promise<T>; resolve(v: T): void; reject(e: unknown): void } {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
