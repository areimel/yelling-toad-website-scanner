// The crawl loop: takes queued URLs breadth first, runs them through the page pipeline under the scheduler's limits,
// writes results in batches and posts progress. Everything it touches is injected, so it runs in-process under vitest;
// worker.ts wires it to a worker thread. Never imports electron.
//
// Lifecycle (messages posted, in order):
//   start:  ready, status running, progress...           resume: the same (config, mode and start URL come from the file)
//   end of queue: progress, status analysing, progress, status done
//   stop(): in-flight requests are aborted and go back to the queue; status analysing, progress, status stopped
//   pause(): no new requests; in-flight ones may finish for pauseGraceMs (5 s), then are aborted and requeued;
//            progress, status paused (no analysis)
//   any unexpected throw: the open batch is rolled back, status failed (error: a short message)
// `done` resolves with the final status once everything is committed and the store is closed (the db stays open).
import type { DatabaseSync } from "node:sqlite";
import type { CrawlConfig, CrawlMode } from "../../shared/crawl/types";
import { healSavedConfig, PAUSE_GRACE_MS, type WorkerToMain } from "../../shared/crawl/protocol";
import { runAnalysis } from "./analysis";
import { createCrawlStore, type CrawlMeta, type QueuedUrl } from "./crawlStore";
import { checkExternal as realCheckExternal, fetchOnce as realFetchOnce } from "./fetcher";
import { applyGuarded, errorOutcome, processUrl, type CheckFn, type FetchFn, type Outcome, type PipelineDeps, type RenderFn } from "./pagePipeline";
import { createRobotsCache } from "./robotsCache";
import { createScheduler, type Scheduler } from "./scheduler";
import { hostKey, makeScope, normalizeUrl } from "./urlNorm";

export interface EngineStart { crawlId: string; startUrl: string; mode: CrawlMode; config: CrawlConfig; resume: boolean }

export interface EngineDeps {
  /** Open and migrated crawl database; the engine never closes it. */
  db: DatabaseSync;
  start: EngineStart;
  post(msg: WorkerToMain): void;
  now(): number;
  /** Rendered mode: ask main to render one internal HTML page. Without it rendered mode uses the raw HTML. */
  render?: RenderFn;
  fetchOnce?: FetchFn;
  checkExternal?: CheckFn;
  /** HTML body cap (default 10 MB). */
  maxHtmlBytes?: number;
  /** Commit at least this often while work is pending (default 250 ms). */
  commitMs?: number;
  /** How long pause lets in-flight requests finish before aborting them (default 5000 ms). */
  pauseGraceMs?: number;
  /** saveUrl/markSkipped calls per batch before a commit is due (the store's default is 100). */
  batchSize?: number;
}

export type EngineEnd = "done" | "stopped" | "paused" | "failed";
export interface Engine { done: Promise<EngineEnd>; pause(): void; stop(): void }

const MAX_HTML_BYTES = 10 * 1024 * 1024;
const BUFFER_MAX = 64;

const shortMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 300);

export function createEngine(deps: EngineDeps): Engine {
  const { db, now, post } = deps;
  const commitMs = deps.commitMs ?? 250;
  const store = createCrawlStore(db, { now, batchSize: deps.batchSize });
  const ac = new AbortController();
  const buffer: QueuedUrl[] = [];          // taken (state fetching) but not started
  const inFlight = new Map<number, QueuedUrl>();
  const held = new Set<number>();          // skipped as "limit" until a followable link reaches them
  let phase: "running" | "pausing" | "stopping" | "ended" = "running";
  let resolveDone: (end: EngineEnd) => void = () => undefined;
  const done = new Promise<EngineEnd>((r) => { resolveDone = r; });
  let sched: Scheduler | null = null;
  let pipe: PipelineDeps | null = null;
  let config: CrawlConfig | null = null;
  let elapsedBase = 0;
  const sessionStart = now();
  let lastCommit = sessionStart;
  let internalFetched = 0;                 // internal URLs fetched or in flight (for maxUrls)
  let wake: ReturnType<typeof setTimeout> | null = null;
  let grace: ReturnType<typeof setTimeout> | null = null;
  let ticker: ReturnType<typeof setInterval> | null = null;

  const elapsed = (): number => Math.max(0, Math.round(elapsedBase + now() - sessionStart));
  const log = (level: "info" | "warn" | "error", msg: string): void => post({ t: "log", level, msg: msg.slice(0, 500) });

  function clearTimers(): void {
    if (wake !== null) clearTimeout(wake);
    if (grace !== null) clearTimeout(grace);
    if (ticker !== null) clearInterval(ticker);
    wake = grace = ticker = null;
  }

  /** Commits the open batch (if any), bumps the epoch and posts progress. */
  function flush(): void {
    if (!store.isOpen()) return;
    store.setElapsed(elapsed());
    const epoch = store.bumpEpoch();
    store.commit();
    lastCommit = now();
    post({ t: "progress", counters: store.counters(), epoch, elapsedMs: elapsed() });
  }

  function fail(e: unknown): void {
    if (phase === "ended") return;
    phase = "ended";
    clearTimers();
    ac.abort();
    store.rollback();
    try { store.setStatus("failed"); store.setElapsed(elapsed()); } catch { /* the database itself is the problem */ }
    try { store.close(); } catch { /* ditto */ }
    post({ t: "status", status: "failed", error: shortMessage(e) });
    resolveDone("failed");
  }

  function setup(): void {
    const s = deps.start;
    let meta: CrawlMeta | null;
    if (s.resume) {
      meta = store.readCrawl();
      if (meta === null) throw new Error("This crawl has no saved settings to resume from");
      store.batch(() => { store.resetFetching(); store.setStatus("running"); });
      for (const r of db.prepare("SELECT id FROM urls WHERE state = 3 AND index_reason IS NULL").all() as { id: number }[]) held.add(r.id);
      internalFetched = (db.prepare("SELECT count(*) AS n FROM urls WHERE internal = 1 AND state = 2").get() as { n: number }).n;
    } else {
      const startUrl = normalizeUrl(s.startUrl);
      if (startUrl === null) throw new Error("The start address is not a valid http or https address");
      store.batch(() => {
        store.initCrawl({ startUrl, mode: s.mode, config: s.config });
        store.setStatus("running");
        store.enqueue(startUrl, { internal: true, depth: 0, foundFrom: null });
      });
      meta = store.readCrawl();
      if (meta === null) throw new Error("The crawl could not be set up");
    }
    const saved = healSavedConfig(meta.config);
    if (saved === null) throw new Error("This crawl's saved settings are unreadable");
    config = saved;
    elapsedBase = meta.elapsedMs;
    const scope = makeScope(meta.startUrl, config.subdomains);
    const scheduler = createScheduler({ concurrency: config.concurrency, delayMs: config.delayMs, now });
    sched = scheduler;
    const fetchOnce = deps.fetchOnce ?? realFetchOnce;
    pipe = {
      config, mode: meta.mode, scope, ruleCtx: { startUrl: meta.startUrl, startIsHttps: scope.startIsHttps },
      maxHtmlBytes: deps.maxHtmlBytes ?? MAX_HTML_BYTES, fetchOnce, checkExternal: deps.checkExternal ?? realCheckExternal,
      robots: config.respectRobots
        ? createRobotsCache({
          userAgent: config.userAgent, timeoutMs: config.timeoutMs, signal: ac.signal, fetchOnce, log,
          onDelay: (host, ms) => scheduler.setHostDelay(host, ms),
        })
        : null,
      render: deps.render,
    };
    post({ t: "ready" });
    post({ t: "status", status: "running" });
    store.begin();
    flush();
    ticker = setInterval(() => {
      try { if (store.isOpen() && now() - lastCommit >= commitMs) flush(); } catch (e) { fail(e); }
    }, commitMs);
  }

  const capReached = (): boolean => config !== null && config.maxUrls > 0 && internalFetched >= config.maxUrls;

  function refill(): void {
    if (buffer.length >= BUFFER_MAX / 2 || store.queuedCount() === 0) return;
    store.begin();
    buffer.push(...store.takeQueued(BUFFER_MAX - buffer.length));
  }

  /**
   * Once maxUrls is reached, every queued internal URL is skipped: those still in the database in one statement (so the
   * queue can drain whatever its size), then those already taken into the buffer. External checks go on.
   */
  function skipOverCap(): void {
    if (!capReached()) return;
    store.begin();
    store.skipQueuedInternal();
    for (let i = buffer.length - 1; i >= 0; i--) {
      if (!buffer[i].internal) continue;
      store.begin();
      store.markSkipped(buffer[i].id, "limit");
      buffer.splice(i, 1);
    }
  }

  function requeueBuffer(): void {
    if (buffer.length === 0) return;
    store.begin();
    for (const item of buffer) store.requeue(item.id);
    buffer.length = 0;
  }

  function pump(): void {
    if (phase !== "running" || sched === null) return;
    try {
      for (;;) {
        skipOverCap();
        refill();
        skipOverCap();
        const p = sched.pick(buffer, (item) => hostKey(item.url));
        if (p === null) break;
        if ("waitMs" in p) {
          if (p.waitMs !== null) {
            if (wake !== null) clearTimeout(wake);
            wake = setTimeout(() => { wake = null; pump(); }, p.waitMs);
          }
          return;
        }
        launch(buffer.splice(p.index, 1)[0]);
      }
      if (inFlight.size === 0 && buffer.length === 0 && store.queuedCount() === 0) finish("done");
      else if (store.due()) flush();
    } catch (e) { fail(e); }
  }

  function launch(item: QueuedUrl): void {
    const p = pipe as PipelineDeps;
    (sched as Scheduler).start(hostKey(item.url));
    inFlight.set(item.id, item);
    if (item.internal) internalFetched++;
    processUrl(item, p, ac.signal)
      .catch((e: unknown): Outcome => {
        log("warn", `Could not process ${item.url}: ${shortMessage(e)}`);
        return errorOutcome(item, p, shortMessage(e));
      })
      .then((out) => complete(item, out));
  }

  function complete(item: QueuedUrl, out: Outcome): void {
    (sched as Scheduler).finish(hostKey(item.url));
    inFlight.delete(item.id);
    if (phase === "ended") return;
    if (item.internal && out.kind !== "saved") internalFetched--;
    try {
      store.begin();
      const failure = applyGuarded(store, item, out, held, pipe as PipelineDeps);
      if (failure !== null) log("warn", `Could not save ${item.url}: ${failure}`);
      else if (out.kind === "saved" && out.note !== undefined) log("warn", out.note);
      if (store.due() || now() - lastCommit >= commitMs) flush();
    } catch (e) { fail(e); return; }
    if (phase === "running") pump();
    else if (inFlight.size === 0) finish(phase === "stopping" ? "stopped" : "paused");
  }

  function finish(end: "done" | "stopped" | "paused"): void {
    if (phase === "ended") return;
    phase = "ended";
    clearTimers();
    try {
      requeueBuffer();
      flush();
      if (end === "paused") {
        store.batch(() => { store.setStatus("paused"); store.setElapsed(elapsed()); });
      } else {
        store.batch(() => store.setStatus("analysing"));
        post({ t: "status", status: "analysing" });
        const { issues } = runAnalysis(db);
        const epoch = store.batch(() => {
          store.setStatus(end);
          store.finish();
          store.setElapsed(elapsed());
          return store.bumpEpoch();
        });
        post({ t: "progress", counters: { ...store.counters(), issues }, epoch, elapsedMs: elapsed() });
      }
      store.close();
      post({ t: "status", status: end });
      resolveDone(end);
    } catch (e) {
      phase = "running";
      fail(e);
    }
  }

  try { setup(); pump(); } catch (e) { fail(e); }

  return {
    done,
    pause(): void {
      if (phase !== "running") return;
      phase = "pausing";
      if (wake !== null) { clearTimeout(wake); wake = null; }
      try { requeueBuffer(); } catch (e) { fail(e); return; }
      grace = setTimeout(() => ac.abort(), deps.pauseGraceMs ?? PAUSE_GRACE_MS);
      if (inFlight.size === 0) finish("paused");
    },
    stop(): void {
      if (phase !== "running" && phase !== "pausing") return;
      phase = "stopping";
      if (wake !== null) { clearTimeout(wake); wake = null; }
      try { requeueBuffer(); } catch (e) { fail(e); return; }
      ac.abort();
      if (inFlight.size === 0) finish("stopped");
    },
  };
}

/** The same as createEngine; the name the brief uses. */
export const runCrawl = createEngine;
