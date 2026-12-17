// The app's output jobs: one at a time (FIFO, in memory). A job writes its entries `pending`, builds in the output worker
// (a worker_threads Worker, killed after 10 minutes), prints the PDF in a hidden window here, merges the result into the
// crawl's manifest and says so. The queue of crawls does not wait for it. Delete, reset and quit cancel it: a cancelled job
// writes nothing more, so no folder is left behind after a delete, and what was pending is rebuilt at the next launch.
import { readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { isRecordId } from "../../../shared/collections/base";
import { upsertEntry, type OutputEntry, type OutputManifest } from "../../../shared/crawl/outputManifest";
import { hasOutputs, type OutputSpec } from "../../../shared/crawl/outputs";
import type { CrawlStatus } from "../../../shared/crawl/status";
import { emit } from "../../ipc/handle";
import { collection } from "../../store/collection";
import { addCrawlEndListener, activeProgress, type CrawlEnd } from "../crawl/crawlManager";
import { outputWorkerBundlePath } from "../crawl/crawlManagerCore";
import { crawlFileExists, crawlPath, outputsDir, outputsDirOf } from "../crawl/crawlFiles";
import { openReader } from "../crawl/crawlReader";
import { deliverDeepLink } from "../deepLink";
import { log } from "../logger";
import { notify } from "../notifications";
import { sweepTempFiles, writeBinaryAtomic } from "./outputFiles";
import { failEntries, mergeBuilt, pendingEntries, pendingToResume, planAfterCrawl, readyNotice, type PdfResult } from "./outputJobsCore";
import { isWorkerReply, type BuildMessage, type WorkerReply } from "./outputProtocol";
import { readSavedConfig } from "./outputRead";
import { readManifest, writeManifest } from "./manifestStore";
import { printPdf } from "./printPdf";

export const OUTPUT_TIMEOUT_MS = 10 * 60_000;
const WORKER_HEAP_MB = 2048;
export const NOT_FINISHED = "Only a finished crawl can make outputs.";

interface Job { crawlId: string; spec: OutputSpec; cancelled: boolean; worker: Worker | null }

const queue: Job[] = [];
let running: Job | null = null;
let suspended = false;
let removeListener: (() => void) | null = null;
let chain: Promise<void> = Promise.resolve();   // manifest edits, one at a time

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** done or stopped from the crawl's record; anything else reads as done (the build reads the file's own status). */
function recordStatus(crawlId: string): CrawlStatus {
  const s = collection("crawls").get(crawlId)?.status;
  return s === "stopped" ? "stopped" : "done";
}

/** Every crawl with at least one entry, newest first (by its newest entry). */
export function listManifests(): OutputManifest[] {
  let names: string[] = [];
  try { names = readdirSync(outputsDir()); } catch { names = []; }
  const found = names.filter(isRecordId).map((id) => readManifest(outputsDirOf(id), id)).filter((m) => m.entries.length > 0);
  const newest = (m: OutputManifest): number => Math.max(...m.entries.map((e) => e.createdAt));
  return found.sort((a, b) => newest(b) - newest(a));
}

/**
 * Reads the crawl's manifest fresh, applies `fn` (null: leave it), writes it (an empty one removes the folder) and
 * announces it. Edits run one after another; a cancelled job's edit does nothing.
 */
export function editManifest(crawlId: string, fn: (m: OutputManifest) => OutputManifest | null, job?: Job): Promise<void> {
  const next = chain.then(async () => {
    if (job?.cancelled) return;
    const dir = outputsDirOf(crawlId);
    const m = fn(readManifest(dir, crawlId));
    if (m === null) return;
    if (m.entries.length === 0) await rm(dir, { recursive: true, force: true });
    else await writeManifest(dir, m);
    emit("outputs:changed", { crawlId });
  });
  chain = next.catch(() => undefined);
  return next;
}

/** True while a build of this crawl is queued or running. */
export const isBuilding = (crawlId: string): boolean => running?.crawlId === crawlId || queue.some((j) => j.crawlId === crawlId);

/** The build in the output worker; always answers (an error reply for a timeout, a crash or a cancel). */
function runWorker(job: Job, now: number): Promise<WorkerReply> {
  return new Promise((resolve) => {
    const w = new Worker(outputWorkerBundlePath(__dirname), { resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB } });
    job.worker = w;
    let done = false;
    const timer = setTimeout(() => finish({ t: "error", message: "Took too long" }), OUTPUT_TIMEOUT_MS);
    function finish(r: WorkerReply): void {
      if (done) return;
      done = true;
      clearTimeout(timer);
      job.worker = null;
      void w.terminate();
      resolve(r);
    }
    w.once("message", (m: unknown) => finish(isWorkerReply(m) ? m : { t: "error", message: "The output worker sent an answer that could not be read" }));
    w.once("error", (e) => finish({ t: "error", message: message(e) }));
    w.once("exit", () => finish({ t: "error", message: job.cancelled ? "Cancelled" : "The output worker stopped unexpectedly" }));
    const build: BuildMessage = { t: "build", crawlId: job.crawlId, dbPath: crawlPath(job.crawlId), dir: outputsDirOf(job.crawlId), spec: job.spec, now };
    w.postMessage(build);
  });
}

async function printReport(html: string, dir: string): Promise<PdfResult> {
  try {
    await writeBinaryAtomic(join(dir, "report.pdf"), await printPdf(html));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

async function runJob(job: Job): Promise<void> {
  const { crawlId, spec } = job;
  const dir = outputsDirOf(crawlId);
  const now = Date.now();
  const reply = await runWorker(job, now);
  if (job.cancelled) return;
  let entries: OutputEntry[];
  if (reply.t === "built") {
    const pdf = reply.reportHtml === null ? null : await printReport(reply.reportHtml, dir);
    if (job.cancelled) return;
    entries = reply.entries;
    await editManifest(crawlId, (m) => mergeBuilt(m, entries, pdf), job);
    if (pdf !== null && !pdf.ok) log.warn("outputs", `The PDF report of crawl ${crawlId} could not be made: ${pdf.error}`);
  } else {
    log.warn("outputs", `Outputs of crawl ${crawlId} failed: ${reply.message}`);
    await sweepTempFiles(dir);
    entries = failEntries(pendingEntries(spec, now, recordStatus(crawlId)), reply.message);
    await editManifest(crawlId, (m) => entries.reduce(upsertEntry, m), job);
  }
  if (job.cancelled) return;
  for (const e of entries) if (e.errors.length > 0) log.warn("outputs", `Crawl ${crawlId} ${e.kind}: ${e.errors.join("; ")}`);
  if (!crawlFileExists(crawlId) && collection("crawls").get(crawlId) === undefined) await rm(dir, { recursive: true, force: true });   // deleted behind our back
  else if (entries.some((e) => e.state === "ready" || e.state === "partial")) {
    notify({ ...readyNotice(collection("crawls").get(crawlId)?.name ?? "Crawl", entries), onClick: () => deliverDeepLink({ view: "app", appId: "reports" }) });
  }
}

function pump(): void {
  if (running !== null || suspended) return;
  const job = queue.shift();
  if (job === undefined) return;
  running = job;
  void runJob(job)
    .catch((e) => {
      log.error("outputs", `Outputs of crawl ${job.crawlId} failed`, e);
      return editManifest(job.crawlId, (m) => failEntries(pendingEntries(job.spec, Date.now(), recordStatus(job.crawlId)), message(e)).reduce(upsertEntry, m), job);
    })
    .catch(() => undefined)
    .finally(() => { running = null; pump(); });
}

/**
 * Queues the outputs of a finished crawl. The entries are written `pending` first (so the sheet shows them while they
 * wait); the returned promise resolves then, not when the build ends. Throws while the app is leaving or resetting.
 */
export async function requestOutputs(crawlId: string, spec: OutputSpec): Promise<void> {
  if (suspended) throw new Error("Outputs cannot be made right now.");
  if (!hasOutputs(spec)) throw new Error("Pick at least one output.");
  const job: Job = { crawlId, spec, cancelled: false, worker: null };
  queue.push(job);
  try {
    const now = Date.now();
    const status = recordStatus(crawlId);
    await editManifest(crawlId, (m) => pendingEntries(spec, now, status).reduce(upsertEntry, m), job);
  } catch (e) {
    queue.splice(queue.indexOf(job), 1);
    throw e;
  }
  pump();
}

/** Cancels this crawl's queued and running builds and waits for the worker and the manifest edits to stop. */
export async function cancelOutputsOf(crawlId: string): Promise<void> {
  cancel((j) => j.crawlId === crawlId);
  await chain;
}

function cancel(which: (j: Job) => boolean): void {
  for (const j of queue.filter(which)) { j.cancelled = true; queue.splice(queue.indexOf(j), 1); }
  if (running !== null && which(running)) { running.cancelled = true; void running.worker?.terminate(); }
}

/** Reset and shutdown: nothing starts or goes on; entries not yet built stay `pending` (rebuilt at the next launch). */
export async function suspendOutputs(): Promise<void> {
  suspended = true;
  cancel(() => true);
  await chain;
}

/** Lets jobs start again, and queues the `pending` entries a suspension cancelled (none after a reset: the folders are gone). */
export function resumeOutputs(): void {
  suspended = false;
  queuePending();
  pump();
}

function queuePending(): void {
  try {
    for (const r of pendingToResume(listManifests(), crawlFileExists)) {
      if (!isBuilding(r.crawlId)) queue.push({ crawlId: r.crawlId, spec: r.spec, cancelled: false, worker: null });
    }
  } catch (e) {
    log.error("outputs", "Could not look for outputs left unfinished", e);
  }
}

function onCrawlEnd(end: CrawlEnd): void {
  if (end.status !== "done" && end.status !== "stopped") return;
  let spec: OutputSpec | null = null;
  try {
    const db = openReader(end.crawlId);
    try { spec = planAfterCrawl(end, readSavedConfig(db)); } finally { db.close(); }
  } catch (e) {
    log.warn("outputs", `Could not read the settings of crawl ${end.crawlId}: ${message(e)}`);
    return;
  }
  if (spec !== null) requestOutputs(end.crawlId, spec).catch((e) => log.warn("outputs", `Could not queue the outputs of crawl ${end.crawlId}: ${message(e)}`));
}

/** True when this crawl runs now or is still starting (its outputs cannot be made yet). */
export const crawlIsRunning = (crawlId: string): boolean => activeProgress()?.crawlId === crawlId;

/** Startup: listen for crawl ends, and rebuild what a quit left `pending` (when its crawl file still exists). */
export function startOutputJobs(): void {
  suspended = false;
  removeListener?.();
  removeListener = addCrawlEndListener(onCrawlEnd);
  queuePending();
  pump();
}
