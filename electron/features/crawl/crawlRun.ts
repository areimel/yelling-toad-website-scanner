// The state of one crawl run, kept by crawlSession. Each worker has its own Run; once `cleaned` is set the session
// ignores everything the old worker still says.
import type { WorkerStatus } from "../../../shared/crawl/protocol";
import type { CrawlCounters, CrawlStatus } from "../../../shared/crawl/types";
import { ZERO_COUNTERS, type RateSample } from "./crawlManagerCore";

/** The part of a worker_threads Worker the session uses (a test injects a fake). */
export interface WorkerLike {
  postMessage(msg: unknown): void;
  terminate(): Promise<number>;
  on(event: "message", fn: (m: unknown) => void): unknown;
  on(event: "error", fn: (e: Error) => void): unknown;
  on(event: "exit", fn: (code: number) => void): unknown;
  removeAllListeners(): unknown;
}

export interface Run {
  crawlId: string;
  worker: WorkerLike;
  ready: boolean;
  settled: WorkerStatus | null;       // the last final-or-paused status the worker posted
  status: CrawlStatus;
  lastError: string | null;           // the error of the last status that carried one
  counters: CrawlCounters;
  epoch: number;
  elapsedMs: number;
  samples: RateSample[];
  readyWait: { resolve(): void; reject(e: Error): void } | null;
  timer: ReturnType<typeof setTimeout> | null;      // ready timeout, then the drain/kill timer
  invalidLogged: boolean;
  logLines: number;
  closing: Promise<void> | null;      // the memo of shutdown()
  killedByMain: boolean;              // main terminated the worker (quit, a drain or analysis that ran too long)
  errored: boolean;                   // the worker raised an error event (out of memory included)
  cleaned: boolean;
}

export function newRun(crawlId: string, worker: WorkerLike): Run {
  return {
    crawlId, worker, ready: false, settled: null, status: "running", lastError: null, counters: ZERO_COUNTERS, epoch: 0, elapsedMs: 0,
    samples: [], readyWait: null, timer: null, invalidLogged: false, logLines: 0, closing: null,
    killedByMain: false, errored: false, cleaned: false,
  };
}
