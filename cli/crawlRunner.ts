// The CLI's side of one crawl: the adapter over electron/features/crawl/crawlSession.ts (as crawlManager.ts is the app's).
// It starts the render host when the crawl is rendered, runs the worker, keeps the crawl record in step with each status,
// reports through crawlReporter.ts, turns SIGINT/SIGTERM into pause (then kill), and on the way out reads the totals,
// runs the `--export` callback and prints the result. The caller (crawl, resume) owns the lock and the record's creation.
import { resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { workerBundlePath, recordPatch } from "../electron/features/crawl/crawlManagerCore";
import { queryOverview } from "../electron/features/crawl/crawlQuery";
import { Worker } from "node:worker_threads";
import { asError, startCrawlSession, type CrawlSession, type SessionEnd, type SpawnWorker } from "../electron/features/crawl/crawlSession";
import type { RenderRequest, StartMessage } from "../shared/crawl/protocol";
import { hasOutputs } from "../shared/crawl/outputs";
import type { CrawlConfig, CrawlMode, CrawlStatus, Severity } from "../shared/crawl/types";
import type { Context } from "./context";
import { safeText } from "./output/safeText";
import { withCrawl } from "./crawlAccess";
import { createReporter, type Reporter } from "./crawlReporter";
import {
  EXPORT_INTERRUPTED, EXPORT_INTERRUPTED_STDOUT, MAX_HOST_LOG_LINES, cappedLines, NOT_STARTED_INTERRUPTED, exportedLine, failOnExceeded, failureError, finishedEvent, interruptedLine, isInterruptedStart, issueCounts,
  nextLine, notStartedError, pausedLine, resultLine, signalAction, type RunSummary,
} from "./crawlRunnerCore";
import { ERROR_CODES, INTERRUPTED_EXIT, toCliError } from "./errors";
import { outputLines, outputsEvent, hostLease, makeOutputs, type HostLease, type OutputsDeps, type OutputsOutcome } from "./outputsRun";
import { NO_SANDBOX_ENV, resolveElectron, startRenderHost, type RenderHost, type StartRenderHostOptions } from "./renderClient";

export interface RunSpec {
  record: { id: string; name: string; startUrl: string; mode: CrawlMode };
  /** Absolute path of the crawl file. */
  file: string;
  resume: boolean;
  config: CrawlConfig;
  failOn?: Severity | undefined;
  /**
   * After a done or stopped crawl, on its read-only connection (`--export`). Its error is reported after the result. The
   * signal aborts once a Ctrl+C arrives (the export then throws and cleans up after itself).
   */
  after?: ((db: DatabaseSync, signal: AbortSignal) => Promise<{ file: string | null; rows: number } | null>) | undefined;
  /** The result line goes to stderr when stdout carries the export (`--export -`). */
  resultOnStderr?: boolean;
  /** Called once when the crawl never started (render host or worker did not come up), before the error is thrown. */
  onNotStarted(): void;
}

export interface SignalTarget {
  on(signal: "SIGINT" | "SIGTERM", fn: () => void): unknown;
  off(signal: "SIGINT" | "SIGTERM", fn: () => void): unknown;
}

export interface RunDeps {
  startSession?: typeof startCrawlSession;
  startHost?: (o: HostOptions) => Promise<RenderHost>;
  signals?: SignalTarget;
  workerPath?: string;
  /** Totals and the `after` callback, read from the crawl file once the worker has exited. */
  readSummary?: (ctx: Context, spec: RunSpec, signal: AbortSignal, outputs?: OutputsStep) => Promise<SummaryRead>;
  /** Overrides for the outputs step (the builder, the fonts, the print host); tests only. */
  outputs?: Partial<Omit<OutputsDeps, "host">>;
}

/** Makes the crawl's outputs on its read connection (set by `finish` when the crawl's config asks for some). */
export type OutputsStep = (db: DatabaseSync) => Promise<OutputsOutcome>;
export interface SummaryRead {
  summary: RunSummary; exported: { file: string | null; rows: number } | null; exportError: Error | null;
  outputs?: OutputsOutcome | null; outputsError?: Error | null;
}

export type HostOptions = Omit<StartRenderHostOptions, "electronPath" | "appPath">;

/** The crawl worker is a thread of this process; its own node:sqlite load would print the ExperimentalWarning that main.ts silences here. */
const spawnQuietWorker: SpawnWorker = (path, opts) =>
  new Worker(path, { ...opts, execArgv: [...process.execArgv, "--disable-warning=ExperimentalWarning"] });

const SIGNALS = ["SIGINT", "SIGTERM"] as const;

export async function readCrawlSummary(ctx: Context, spec: RunSpec, withAfter: boolean, signal: AbortSignal, outputs?: OutputsStep): Promise<SummaryRead> {
  return withCrawl(ctx, spec.record.id, async ({ db }) => {
    const totals = queryOverview(db).totals;
    let exported: { file: string | null; rows: number } | null = null;
    let exportError: Error | null = null;
    if (withAfter && spec.after) {
      try { exported = await spec.after(db, signal); } catch (e) { exportError = asError(e); }
    }
    let made: OutputsOutcome | null = null;
    let outputsError: Error | null = null;
    if (withAfter && outputs !== undefined && !signal.aborted) {
      try { made = await outputs(db); } catch (e) { outputsError = asError(e); }
    }
    return { summary: { totals, issues: issueCounts(totals) }, exported, exportError, outputs: made, outputsError };
  });
}

/** The render host for a rendered crawl: Electron found from the environment, the app folder one level above the bundle. */
export function defaultStartHost(ctx: Context): (o: HostOptions) => Promise<RenderHost> {
  return (o) => {
    const electronPath = resolveElectron(ctx.io.env, { electronVersion: process.versions.electron, execPath: process.execPath, fromDir: __dirname });
    const appPath = process.versions.electron ? undefined : resolve(__dirname, "..");
    return startRenderHost({ ...o, electronPath, appPath });
  };
}

/**
 * Runs the crawl to its end and returns the exit code: 0, FAIL_ON (6), or INTERRUPTED (130). Throws CRAWL_FAILED (or the
 * data error the worker reported) for a failed crawl, and the start error (after spec.onNotStarted) when it never started.
 * Never calls process.exit; always removes its signal handlers, clears the bar and closes the render host.
 */
export async function runCrawl(ctx: Context, spec: RunSpec, deps: RunDeps = {}): Promise<number> {
  const reporter: Reporter = createReporter(ctx);
  const target = deps.signals ?? process;
  const { record } = spec;
  let host: RenderHost | null = null;
  let session: CrawlSession | null = null;
  let signals = 0;
  const abort = new AbortController();
  // The first signal pauses, a later one kills. A signal that arrives while the host or worker is still starting waits for
  // the session. Once the session has ended there is nothing to pause: a signal then aborts what is left (the export).
  const applySignal = (): void => {
    if (session === null) return;
    if ((session as CrawlSession).isEnded()) {
      abort.abort();
      return;
    }
    if (signalAction(signals) === "pause") {
      reporter.notice("Pausing... press Ctrl+C again to stop at once.");
      void session.signal("pause");
    } else {
      void session.kill();
    }
  };
  const onSignal = (): void => { signals++; applySignal(); };
  for (const sig of SIGNALS) target.on(sig, onSignal);

  const patchRecord = (status: CrawlStatus, counters: Parameters<typeof recordPatch>[1]): void => {
    try {
      ctx.records.update(record.id, recordPatch(status, counters, ctx.now()), { keepUpdatedAt: true });
    } catch (e) {
      reporter.log("warn", `Could not update the crawl record: ${asError(e).message}`);
    }
  };

  /** The render host (rendered crawls), then the worker, up to its ready. Throws the start error. */
  async function startUp(): Promise<CrawlSession> {
    if (record.mode === "rendered") {
      const start = deps.startHost ?? defaultStartHost(ctx);
      if (ctx.io.env[NO_SANDBOX_ENV] === "1") {
        ctx.out.warn(`Rendering without the Chromium sandbox (${NO_SANDBOX_ENV}=1). Only crawl sites you trust this way.`);
      }
      host = await start({ env: { ...ctx.io.env }, concurrency: spec.config.concurrency, userAgent: spec.config.userAgent, onLog: cappedLines(MAX_HOST_LOG_LINES, (l) => reporter.log("info", `render host: ${l}`)) });
    }
    const h = host as RenderHost | null;
    const startMsg: StartMessage = {
      t: "start", crawlId: record.id, dbPath: spec.file, startUrl: record.startUrl, mode: record.mode, config: spec.config, resume: spec.resume,
    };
    const s = (deps.startSession ?? startCrawlSession)({
      ...(deps.startSession === undefined ? { spawn: spawnQuietWorker } : {}),
      workerPath: deps.workerPath ?? workerBundlePath(__dirname),
      start: startMsg,
      hooks: {
        onProgress: (p) => reporter.progress(p),
        onStatus: ({ status, progress, counters }) => { patchRecord(status, counters); reporter.status(status, progress); },
        log: (level, msg, err) => reporter.log(level, err === undefined ? msg : `${msg}: ${asError(err).message}`),
        ...(h !== null ? { render: (req: RenderRequest) => h.render(req) } : {}),
        onEnd: () => { /* the host is closed by runCrawl once the end is known */ },
      },
    });
    session = s;
    if (signals > 0) applySignal();
    try {
      await s.ready;
    } catch (e) {
      throw notStartedError((await s.ended).error, e);
    }
    return s;
  }

  try {
    let s: CrawlSession;
    try {
      s = await startUp();
    } catch (e) {
      spec.onNotStarted();
      if (signals > 0 && isInterruptedStart(toCliError(e), true)) {
        reporter.stop();
        ctx.out.info(NOT_STARTED_INTERRUPTED);
        return INTERRUPTED_EXIT;
      }
      throw e;
    }
    reporter.started({ crawlId: record.id, url: record.startUrl, mode: record.mode, file: spec.file, config: spec.config, resumed: spec.resume });
    const end = await s.ended;
    reporter.stop();
    // The crawl's render host stays up through the outputs step, so a PDF is printed by it; the finally below closes it.
    return await finish(ctx, spec, end, signals > 0, deps, abort.signal, host);
  } finally {
    for (const sig of SIGNALS) target.off(sig, onSignal);
    reporter.stop();
    const left = session as CrawlSession | null;
    if (left !== null && !left.isEnded()) await left.kill();
    await (host as RenderHost | null)?.close();
  }
}

async function finish(ctx: Context, spec: RunSpec, end: SessionEnd, signalled: boolean, deps: RunDeps, abort: AbortSignal, crawlHost: RenderHost | null): Promise<number> {
  const { record } = spec;
  if (end.status === "failed") throw failureError(end.error);
  const resting = end.status === "paused" || end.status === "interrupted";
  const withAfter = !resting;
  const lease: HostLease = hostLease(crawlHost, () => defaultStartHost(ctx)({
    env: { ...ctx.io.env }, concurrency: 1, userAgent: spec.config.userAgent, onLog: cappedLines(MAX_HOST_LOG_LINES, (l) => ctx.out.warn(`render host: ${safeText(l)}`)),
  }));
  const step: OutputsStep | undefined = withAfter && hasOutputs(spec.config.outputs)
    ? (db) => makeOutputs(ctx, db, record.id, end.status === "stopped" ? "stopped" : "done", spec.config.outputs, { host: lease, ...deps.outputs })
    : undefined;
  let read: SummaryRead;
  try {
    read = deps.readSummary ? await deps.readSummary(ctx, spec, abort, step) : await readCrawlSummary(ctx, spec, withAfter, abort, step);
  } finally {
    await lease.close();
  }
  if (read.outputs) ctx.out.event(outputsEvent(record.id, read.outputs));
  ctx.out.event(finishedEvent({
    status: end.status, crawlId: record.id, file: spec.file, durationMs: end.elapsedMs, summary: read.summary, exported: read.exported,
  }));
  if (resting) {
    ctx.out.info(end.status === "paused" ? pausedLine(record.id) : interruptedLine(record.id));
    return signalled || end.status === "interrupted" ? INTERRUPTED_EXIT : 0;
  }
  // The result is what --quiet keeps; json mode has the `finished` event instead. With `--export -` stdout is the export.
  const result = resultLine(end.status, end.elapsedMs, read.summary);
  if (spec.resultOnStderr) {
    ctx.out.info(result);
    if (read.exported) ctx.out.info(exportedLine(read.exported));
    ctx.out.info(ctx.out.ansiErr.dim(nextLine(record.id)));
  } else if (!ctx.mode.json) {
    ctx.out.text(result);
    if (read.exported) ctx.out.text(exportedLine(read.exported));
    if (!ctx.mode.quiet) ctx.out.text(ctx.out.ansi.dim(nextLine(record.id)));
  }
  if (read.outputs) outputLines(ctx, read.outputs, spec.resultOnStderr === true);
  if (read.outputsError) throw read.outputsError;
  if (read.exportError !== null) {
    if (abort.aborted) {
      // On stdout the reader may keep a half file: say so even with --quiet.
      if (spec.resultOnStderr) ctx.out.warn(EXPORT_INTERRUPTED_STDOUT);
      else ctx.out.info(EXPORT_INTERRUPTED);
      return INTERRUPTED_EXIT;
    }
    throw read.exportError;
  }
  if (failOnExceeded(spec.failOn, read.summary.issues)) {
    ctx.out.info(`--fail-on ${spec.failOn}: the crawl found ${spec.failOn} issues or worse.`);
    return ERROR_CODES.FAIL_ON.exit;
  }
  if (read.outputs?.pdfError) return ERROR_CODES.PDF_UNAVAILABLE.exit;
  return 0;
}
