// Pure parts of the crawl manager (no electron, no worker_threads): the worker bundle path, the sliding-window
// rate, the record patches, the tray and notification text, and the startup reconcile plan.
import { join } from "node:path";
import { orphans } from "./crawlFilesCore";
import { RESUMABLE, type CrawlCounters, type CrawlProgress, type CrawlStatus } from "../../../shared/crawl/types";
import type { WorkerStatus } from "../../../shared/crawl/protocol";

export const ALREADY_RUNNING = "A crawl is already running. Stop it before starting another.";
export const WORKER_FILE = "crawlWorker.js";

/** Where the worker bundle is: next to main.js, and outside the asar archive when packaged (a worker cannot load from inside it). */
export function workerBundlePath(dir: string): string {
  return join(dir.replace(/app\.asar(?=[\\/]|$)/, "app.asar.unpacked"), WORKER_FILE);
}

/** Statuses after which the worker has nothing more to say (it exits). */
export const SETTLED: readonly WorkerStatus[] = ["paused", "done", "stopped", "failed"];
export const isSettled = (s: CrawlStatus): boolean => (SETTLED as readonly string[]).includes(s);
/** Statuses that end a crawl for good (the record gets a finishedAt). */
export const isFinal = (s: CrawlStatus): boolean => s === "done" || s === "stopped" || s === "failed";

/** The status a worker leaves behind when it exits: its last settled status, else failed. */
export function statusOnExit(settled: WorkerStatus | null): WorkerStatus {
  return settled ?? "failed";
}

export interface RateSample { t: number; crawled: number }
export const RATE_WINDOW_MS = 5000;

/** Adds a sample and drops those older than the window, always keeping the newest one before the window as its start. */
export function pushRate(samples: readonly RateSample[], s: RateSample, windowMs = RATE_WINDOW_MS): RateSample[] {
  const all = [...samples, s];
  let first = 0;
  while (first + 1 < all.length && all[first + 1].t <= s.t - windowMs) first++;
  return all.slice(first);
}

/** URLs per second across the samples, one decimal; 0 with fewer than two samples or under half a second of span. */
export function perSecond(samples: readonly RateSample[]): number {
  if (samples.length < 2) return 0;
  const a = samples[0];
  const b = samples[samples.length - 1];
  const span = b.t - a.t;
  if (span < 500) return 0;
  return Math.max(0, Math.round(((b.crawled - a.crawled) / span) * 10_000) / 10);
}

export const ZERO_COUNTERS: CrawlCounters = { crawled: 0, queued: 0, discovered: 0, errors: 0, issues: 0 };

export function buildProgress(o: {
  crawlId: string; status: CrawlStatus; counters: CrawlCounters; elapsedMs: number; epoch: number; samples: readonly RateSample[];
}): CrawlProgress {
  const live = o.status === "running";
  return { crawlId: o.crawlId, status: o.status, ...o.counters, elapsedMs: o.elapsedMs, perSecond: live ? perSecond(o.samples) : 0, epoch: o.epoch };
}

/** The record fields a status change writes. finishedAt is set only when the crawl ended for good. */
export function recordPatch(status: CrawlStatus, c: CrawlCounters, now: number): Record<string, unknown> {
  return { status, urlCount: c.crawled, issueCount: c.issues, ...(isFinal(status) ? { finishedAt: now } : {}) };
}

/** The tray line while a crawl runs, else null. */
export function trayText(p: CrawlProgress): string | null {
  if (p.status !== "running" && p.status !== "analysing") return null;
  return p.status === "analysing" ? "Crawl: analysing" : `Crawl: ${p.crawled} crawled, ${p.queued} queued`;
}

/** Title and body of the notification shown when a crawl finishes. */
export function finishedNotice(name: string, p: CrawlProgress): { title: string; body: string } {
  const urls = `${p.crawled} ${p.crawled === 1 ? "URL" : "URLs"}`;
  const issues = `${p.issues} ${p.issues === 1 ? "issue" : "issues"}`;
  return { title: "Crawl finished", body: `${name}: ${urls}, ${issues}` };
}

/** null when a crawl can be resumed, else the reason (shown to the person). */
export function resumeError(status: CrawlStatus | undefined, fileExists: boolean): string | null {
  if (status === undefined) return "That crawl no longer exists.";
  if (!RESUMABLE.includes(status)) return "Only a paused or interrupted crawl can be resumed.";
  if (!fileExists) return "This crawl's data is missing. Delete the crawl and run it again.";
  return null;
}

/** Only web addresses are ever handed to the system browser. */
export function isHttpUrl(url: string): boolean {
  try {
    const p = new URL(url).protocol;
    return p === "http:" || p === "https:";
  } catch {
    return false;
  }
}

export function hostName(startUrl: string): string {
  try {
    return new URL(startUrl).host.slice(0, 120) || "Crawl";
  } catch {
    return "Crawl";
  }
}

export interface ReconcilePlan { interrupt: string[]; missingFiles: string[]; orphanFiles: string[] }

/** What startup does: records left running or analysing become interrupted; stray files and files-less records are only reported. */
export function reconcilePlan(records: readonly { id: string; status: CrawlStatus }[], fileNames: string[]): ReconcilePlan {
  const o = orphans(fileNames, records.map((r) => r.id));
  return {
    interrupt: records.filter((r) => r.status === "running" || r.status === "analysing").map((r) => r.id),
    missingFiles: o.missingFiles, orphanFiles: o.orphanFiles,
  };
}
