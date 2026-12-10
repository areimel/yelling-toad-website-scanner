// Pure part of the job queue: which job may start now, when a run holds the queue, which refusals mean "try later".
import type { Job } from "../../../shared/collections/jobs";
import type { HoldReason } from "../../../shared/jobs/types";
import type { CrawlStatus } from "../../../shared/crawl/types";
import { ALREADY_RUNNING, CLI_CRAWL_RUNNING } from "../crawl/crawlManagerCore";

/** How many crawls the queue runs at once. */
export const MAX_PARALLEL = 1;
export const MAX_ERROR_LENGTH = 200;

export interface PickInput {
  jobs: readonly Job[];
  running: number;           // crawls running now
  maxParallel: number;
  held: boolean;
  suspended: boolean;
  cliBusy: boolean;          // the command line tool holds a crawl lock
}

/** The job to start now, or null: the first one not waiting on a failure, and only when nothing blocks. */
export function pickStartable(i: PickInput): Job | null {
  if (i.held || i.suspended || i.cliBusy || i.running >= i.maxParallel) return null;
  return i.jobs.find((j) => j.lastError === "") ?? null;
}

/**
 * A run that ends paused (the owner pressed Pause) holds the queue, and so does one that ends interrupted: a pause or a
 * stop sent during analysis cannot be read, so main kills the worker and the crawl reads interrupted. Any other end lets
 * the queue go on.
 */
export function holdAfter(endStatus: CrawlStatus | null): HoldReason | null {
  return endStatus === "paused" || endStatus === "interrupted" ? "paused" : null;
}

/** True when the manager refused because a crawl runs already or the command line tool holds the lock: not the job's fault. */
export function isBusyRefusal(message: string): boolean {
  return message === ALREADY_RUNNING || message === CLI_CRAWL_RUNNING;
}

/** One line, at most 200 characters. */
export function clipError(message: string): string {
  const line = message.replace(/\s+/g, " ").trim();
  return line.length <= MAX_ERROR_LENGTH ? line : `${line.slice(0, MAX_ERROR_LENGTH - 1)}…`;
}
