// The state of the one running crawl, kept by crawlManager. Each worker has its own Run: it is the tag that tells
// a message from the current worker from a late one of an earlier worker.
import type { Worker } from "node:worker_threads";
import { createThrottle, type Throttle } from "../../../shared/throttle";
import type { WorkerStatus } from "../../../shared/crawl/protocol";
import type { CrawlCounters, CrawlProgress, CrawlStatus } from "../../../shared/crawl/types";
import { ZERO_COUNTERS, type RateSample } from "./crawlManagerCore";

export interface Run {
  crawlId: string;
  name: string;
  worker: Worker;
  ready: boolean;
  settled: WorkerStatus | null;       // the last final-or-paused status the worker posted
  status: CrawlStatus;
  counters: CrawlCounters;
  epoch: number;
  elapsedMs: number;
  samples: RateSample[];
  throttle: Throttle<CrawlProgress>;
  readyWait: { resolve(): void; reject(e: Error): void } | null;
  exitWaiters: (() => void)[];
  timer: ReturnType<typeof setTimeout> | null;      // ready timeout, then the drain/kill timer
  invalidLogged: boolean;
  logLines: number;
  lastTrayAt: number;
  closing: Promise<void> | null;
  killedByMain: boolean;              // main terminated the worker (quit, a drain or analysis that ran too long)
  errored: boolean;                   // the worker raised an error event (out of memory included)
  signalled: boolean;                 // a stop or pause was sent and its caller is waiting for the exit
  cleaned: boolean;
}

export function newRun(crawlId: string, name: string, worker: Worker, send: (p: CrawlProgress) => void): Run {
  return {
    crawlId, name, worker, ready: false, settled: null, status: "running", counters: ZERO_COUNTERS, epoch: 0, elapsedMs: 0,
    samples: [], throttle: createThrottle<CrawlProgress>(send, 250), readyWait: null, exitWaiters: [],
    timer: null, invalidLogged: false, logLines: 0, lastTrayAt: 0, closing: null,
    killedByMain: false, errored: false, signalled: false, cleaned: false,
  };
}
