// The job queue: starts the next waiting job through the crawl manager when nothing blocks. The manager knows nothing of
// it (it only offers addCrawlEndListener); the queue is suspended at reset and shutdown, before the manager drains.
import { parseStartUrl } from "../../../shared/crawl/startUrl";
import type { OutputSpec } from "../../../shared/crawl/outputs";
import type { CrawlMode } from "../../../shared/crawl/types";
import type { HoldReason, JobSource, QueueStatus } from "../../../shared/jobs/types";
import { emit } from "../../ipc/handle";
import { collection } from "../../store/collection";
import { cliLockRefusal } from "../crawl/crawlManagerCore";
import { hasActiveCrawl, addCrawlEndListener, startCrawl } from "../crawl/crawlManager";
import { readCrawlLock } from "../crawl/dataFolder";
import { asError } from "../crawl/crawlSession";
import { log } from "../logger";
import { clipError, holdAfter, isBusyRefusal, MAX_PARALLEL, pickStartable } from "./jobQueueCore";

const jobs = () => collection("jobs");

let held = false;
let reason: HoldReason | null = null;
let suspended = false;
let pumping = false;
let again = false;
let lastEmitted = "";

export function queueStatus(): QueueStatus {
  return { held, reason: held ? reason : null };
}

function publish(): void {
  const key = JSON.stringify(queueStatus());
  if (key === lastEmitted) return;
  lastEmitted = key;
  emit("jobs:status-changed", queueStatus());
}

/** Puts a job back at the head, keeping its id; `lastError` only when given. */
function putBack(job: ReturnType<typeof jobs>["list"] extends () => (infer R)[] ? R : never, lastError?: string): void {
  try {
    jobs().restore(lastError === undefined ? job : { ...job, lastError }, 0);
  } catch (e) {
    log.warn("jobs", `Could not put a job back in the queue: ${asError(e).message}`);
  }
}

async function runPump(): Promise<void> {
  for (;;) {
    const job = pickStartable({
      jobs: jobs().list(), running: hasActiveCrawl() ? 1 : 0, maxParallel: MAX_PARALLEL,
      held, suspended, cliBusy: cliLockRefusal(readCrawlLock()) !== null,
    });
    if (job === null) return;
    jobs().remove(job.id);
    try {
      await startCrawl({ url: job.startUrl, mode: job.mode, outputs: job.outputs });
    } catch (e) {
      const message = asError(e).message;
      if (isBusyRefusal(message)) { putBack(job); return; }
      log.warn("jobs", `A queued crawl did not start: ${message}`);
      putBack(job, clipError(message));
    }
    // After the await the world may have changed (suspend, hold, a manual start): the next pick re-reads all of it.
  }
}

/** Safe to call any time; never throws and never runs two pumps at once (a request made meanwhile runs one more pass). */
export function pumpQueue(): void {
  if (pumping) { again = true; return; }
  pumping = true;
  void (async () => {
    try {
      do { again = false; await runPump(); } while (again);
    } catch (e) {
      log.error("jobs", "The job queue failed", e);
    } finally {
      pumping = false;
    }
  })();
}

export function enqueueJob(args: { url: string; mode: CrawlMode; source: JobSource; scheduleId: string | null; outputs: OutputSpec | null }): string {
  const parsed = parseStartUrl(args.url);
  if (!parsed.ok) throw new Error(parsed.error);
  let id: string;
  try {
    id = jobs().create({ startUrl: parsed.url, mode: args.mode, source: args.source, scheduleId: args.scheduleId, lastError: "", outputs: args.outputs }).id;
  } catch (e) {
    const m = asError(e).message;
    throw new Error(m.startsWith("Limit reached") ? "The queue is full. Remove a job before adding another." : m);
  }
  pumpQueue();
  return id;
}

/** Clears the error of a job that could not start, so the pump tries it again in its place. */
export function retryJob(jobId: string): void {
  if (jobs().get(jobId) === undefined) throw new Error("That job is no longer in the queue.");
  jobs().update(jobId, { lastError: "" });
  pumpQueue();
}

export function setQueueHold(isHeld: boolean, why: HoldReason = "manual"): void {
  held = isHeld;
  reason = isHeld ? why : null;
  publish();
  if (!isHeld) pumpQueue();
}

export function suspendQueue(): void { suspended = true; }
export function resumeQueue(): void { suspended = false; pumpQueue(); }

/** Startup: jobs left from the last run wait for a person; then listen for crawl ends. */
export function startJobQueue(): void {
  suspended = false;
  try {
    if (jobs().list().length > 0) { held = true; reason = "startup"; }
    // A hold over an empty queue is one nobody can see: it goes when the last job does (removed by hand, or a reset).
    jobs().onChange((items) => {
      if (held && items.length === 0) { held = false; reason = null; publish(); }
    });
  } catch (e) {
    log.error("jobs", "The queue could not be read at startup", e);   // an unreadable jobs file must not stop the app
  }
  publish();
  addCrawlEndListener(({ status }) => {
    // Only when jobs wait: a hold nobody can see (an empty queue) would silently stall a schedule that comes due later.
    const hold = holdAfter(status);
    if (hold !== null && jobs().list().length > 0) { held = true; reason = hold; publish(); }
    pumpQueue();
  });
  pumpQueue();
}
