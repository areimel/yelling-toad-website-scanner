// Messages between main and the crawl worker (worker_thread). Main validates every worker message with
// isWorkerMessage; the worker checks main's with isMainMessage. A worker that exits without a final status
// (done, stopped, paused or failed) counts as failed.
import { ALL_FETCH_TYPES, isFetchTypes } from "./fetchTypes";
import { healOutputSpec, isOutputSpec, NO_OUTPUTS } from "./outputs";
import { CRAWL_MODES } from "./status";
import type { CrawlConfig, CrawlCounters, CrawlMode, CrawlStatus } from "./types";

/** Sent as workerData and as the first message. `resume`: reopen dbPath and carry on from its queue. */
export interface StartMessage {
  t: "start";
  crawlId: string;
  dbPath: string;
  startUrl: string;
  mode: CrawlMode;
  config: CrawlConfig;
  resume: boolean;
}

/** Main's answer to a RenderRequest. On failure ok is false, `error` says why and the worker keeps the raw HTML. */
export interface RenderResult {
  t: "rendered";
  reqId: number;
  ok: boolean;
  finalUrl: string | null;
  status: number | null;
  html: string | null;
  truncated: boolean;
  error: string | null;
}

/** How long a pausing engine waits for in-flight requests before it aborts them. Main's shutdown kill timer is longer. */
export const PAUSE_GRACE_MS = 5000;

/** Drain: finish in-flight requests, commit, post status "paused", exit. */
export interface PauseMessage { t: "pause" }
/** As pause, but the final status is "stopped" (and analysis still runs). */
export interface StopMessage { t: "stop" }

export type MainToWorker = StartMessage | PauseMessage | StopMessage | RenderResult;

/** The database is migrated and open: main may open its read connection. */
export interface ReadyMessage { t: "ready" }
/** After each commit, at most every ~250 ms. `elapsedMs` is crawling time summed over every session. */
export interface ProgressMessage { t: "progress"; counters: CrawlCounters; epoch: number; elapsedMs: number }

export type WorkerStatus = Exclude<CrawlStatus, "interrupted">;
export const WORKER_STATUSES: readonly WorkerStatus[] = ["running", "analysing", "paused", "done", "stopped", "failed"];
export interface StatusMessage { t: "status"; status: WorkerStatus; error?: string }

/** Ask main to render one internal HTML page. `settleMs` = CrawlConfig.renderWaitMs. */
export interface RenderRequest { t: "render"; reqId: number; url: string; timeoutMs: number; settleMs: number }

export const LOG_LEVELS = ["info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export interface LogMessage { t: "log"; level: LogLevel; msg: string }

export type WorkerToMain = ReadyMessage | ProgressMessage | StatusMessage | RenderRequest | LogMessage;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0;
const isStr = (x: unknown): x is string => typeof x === "string";
const isBool = (x: unknown): x is boolean => typeof x === "boolean";
const isNullable = <T>(x: unknown, f: (y: unknown) => y is T): boolean => x === null || f(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

function isCounters(x: unknown): x is CrawlCounters {
  return isObj(x) && isCount(x.crawled) && isCount(x.queued) && isCount(x.discovered) && isCount(x.errors) && isCount(x.issues);
}

export function isCrawlConfig(x: unknown): x is CrawlConfig {
  return isObj(x)
    && isCount(x.concurrency) && isCount(x.delayMs) && isBool(x.respectRobots) && isStr(x.userAgent)
    && isCount(x.maxUrls) && isCount(x.maxDepth) && isBool(x.checkExternal) && isBool(x.followNofollow)
    && isBool(x.subdomains) && isCount(x.timeoutMs) && isCount(x.renderWaitMs) && isFetchTypes(x.fetchTypes)
    && isOutputSpec(x.outputs);
}

/**
 * A config read from a crawl file. One saved before fetchTypes existed fetched everything, so it gets ALL_FETCH_TYPES
 * and resumes as it began; a present but invalid fetchTypes is not healed. A missing `outputs` is NO_OUTPUTS.
 */
export function healSavedConfig(raw: unknown): CrawlConfig | null {
  if (!isObj(raw)) return null;
  const withTypes = "fetchTypes" in raw ? raw : { ...raw, fetchTypes: { ...ALL_FETCH_TYPES, extensions: [...ALL_FETCH_TYPES.extensions] } };
  // A file saved before outputs existed resumes making nothing; a present spec is healed.
  const healed = { ...withTypes, outputs: "outputs" in withTypes ? healOutputSpec(withTypes.outputs) : { ...NO_OUTPUTS } };
  return isCrawlConfig(healed) ? healed : null;
}

/** Strict: the tag must be known and every field of that message present with the right type. */
export function isWorkerMessage(x: unknown): x is WorkerToMain {
  if (!isObj(x)) return false;
  switch (x.t) {
    case "ready": return true;
    case "progress": return isCounters(x.counters) && isCount(x.epoch) && isCount(x.elapsedMs);
    case "status":
      return (WORKER_STATUSES as readonly unknown[]).includes(x.status) && (x.error === undefined || isStr(x.error));
    case "render":
      return isCount(x.reqId) && isStr(x.url) && isCount(x.timeoutMs) && isCount(x.settleMs);
    case "log": return (LOG_LEVELS as readonly unknown[]).includes(x.level) && isStr(x.msg);
    default: return false;
  }
}

export function isMainMessage(x: unknown): x is MainToWorker {
  if (!isObj(x)) return false;
  switch (x.t) {
    case "start":
      return isStr(x.crawlId) && isStr(x.dbPath) && isStr(x.startUrl)
        && (CRAWL_MODES as readonly unknown[]).includes(x.mode) && isCrawlConfig(x.config) && isBool(x.resume);
    case "pause": case "stop": return true;
    case "rendered":
      return isCount(x.reqId) && isBool(x.ok) && isNullable(x.finalUrl, isStr) && isNullable(x.status, isNum)
        && isNullable(x.html, isStr) && isBool(x.truncated) && isNullable(x.error, isStr);
    default: return false;
  }
}
