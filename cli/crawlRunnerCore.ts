// The pure decisions of a CLI crawl run: event shapes, the --fail-on rule, the lines people read, how a worker log line
// is shown, and how a failed or never-started run becomes an error. cli/crawlRunner.ts does the effects.
import { durationLabel, formatCount, formatTime } from "../shared/format";
import type { LogLevel } from "../shared/crawl/protocol";
import { SEVERITY_IDS, type CrawlConfig, type CrawlMode, type CrawlProgress, type CrawlStatus, type OverviewTotals, type Severity } from "../shared/crawl/types";
import { BIN } from "./bin";
import { shortId } from "./crawlIds";
import { CliError, toCliError } from "./errors";
import { issueCounts, type IssueCounts } from "./issueCounts";
import { safeText } from "./output/safeText";
import { etaSeconds, percentOf } from "./output/progressModel";
import { plural } from "./output/plural";

export { BIN, issueCounts, type IssueCounts };
export const PLAIN_PROGRESS_MS = 5_000;
export const JSON_PROGRESS_MS = 1_000;

export interface RunSummary { totals: OverviewTotals; issues: IssueCounts }


/** True when an issue of `threshold` severity or worse exists (error > warning > notice). */
export function failOnExceeded(threshold: Severity | undefined, issues: IssueCounts): boolean {
  if (threshold === undefined) return false;
  const rank = SEVERITY_IDS.indexOf(threshold);
  return SEVERITY_IDS.slice(0, rank + 1).some((s) => issues[s] > 0);
}

export interface StartedInfo { crawlId: string; url: string; mode: CrawlMode; file: string; config: CrawlConfig; resumed: boolean }

export function startedEvent(i: StartedInfo): Record<string, unknown> {
  return { event: "started", crawlId: i.crawlId, url: i.url, mode: i.mode, file: i.file, config: i.config, ...(i.resumed ? { resumed: true } : {}) };
}

export const statusEvent = (status: CrawlStatus): Record<string, unknown> => ({ event: "status", status });
export const logEvent = (level: LogLevel, msg: string): Record<string, unknown> => ({ event: "log", level, msg });

export interface FinishedInfo { status: CrawlStatus; crawlId: string; file: string; durationMs: number; summary: RunSummary; exported?: { file: string | null; rows: number } | null }

export function finishedEvent(i: FinishedInfo): Record<string, unknown> {
  return {
    event: "finished", status: i.status, crawlId: i.crawlId, file: i.file, durationMs: i.durationMs,
    totals: i.summary.totals, issueCounts: i.summary.issues,
    ...(i.exported ? { export: i.exported } : {}),
  };
}

/** `example.com  rendered  crawl 0123456789abcdef` */
export const headerLine = (host: string, mode: CrawlMode, crawlId: string): string => `${host}  ${mode}  crawl ${crawlId}`;


/** `Done in 1 min 02 s: 2,130 URLs, 12 errors, 48 warnings, 96 notices` (the first word follows the status). */
/** "Exported 42 rows to /abs/site.csv" (a file) or "... to stdout". */
export const exportedLine = (e: { file: string | null; rows: number }): string => `Exported ${plural(e.rows, "row")} to ${e.file ?? "stdout"}`;

export function resultLine(status: CrawlStatus, durationMs: number, s: RunSummary): string {
  const head = status === "stopped" ? "Stopped after" : "Done in";
  return `${head} ${durationLabel(durationMs)}: ${plural(s.totals.crawled, "URL")}, ${plural(s.issues.error, "error")}, `
    + `${plural(s.issues.warning, "warning")}, ${plural(s.issues.notice, "notice")}`;
}

export const nextLine = (id: string): string => `Next: ${BIN} issues ${shortId(id)}   |   ${BIN} export ${shortId(id)} -o site.csv`;
export const pausedLine = (id: string): string => `Paused. Resume with: ${BIN} resume ${shortId(id)}`;
export const interruptedLine = (id: string): string => `Interrupted. Resume with: ${BIN} resume ${shortId(id)}`;

/** The progress line printed every few seconds when there is no bar. */
export function plainProgressLine(p: CrawlProgress): string {
  if (p.status === "analysing") return `Analysing ${formatCount(p.crawled)} URLs (${formatTime(p.elapsedMs / 1000)})`;
  const rate = Math.round(Number.isFinite(p.perSecond) ? p.perSecond : 0);
  const eta = etaSeconds(p);
  return `Crawled ${formatCount(p.crawled)} of ${formatCount(p.discovered)} URLs (${percentOf(p)}%), ${rate}/s, `
    + `ETA ${eta === null ? "-" : `~${formatTime(eta)}`}, errors ${formatCount(p.errors)}, ${formatTime(p.elapsedMs / 1000)}`;
}

/** How a worker or session log line is shown: warn and error always, info only with --verbose. */
export function logRoute(level: LogLevel, mode: { json: boolean; verbose: boolean }): "event" | "warning" | "line" | "drop" {
  if (mode.json) return mode.verbose ? "event" : level === "info" ? "drop" : "warning";
  if (level === "info") return mode.verbose ? "line" : "drop";
  return "warning";
}

/** What the next SIGINT or SIGTERM does: the first pauses, any later one kills the worker. */
export const signalAction = (count: number): "pause" | "kill" => (count <= 1 ? "pause" : "kill");

/** The error for a run that failed after it started: the worker's own text, mapped when it is a known data problem. */
export function failureError(text: string | null): CliError {
  const message = text !== null && text !== "" ? safeText(text) : "The crawl failed";
  const e = toCliError(new Error(message));
  return e.code === "INTERNAL" ? new CliError("CRAWL_FAILED", message) : e;
}

/** The error for a worker that never posted ready: its own error text when it gave one, else the session's. */
export function notStartedError(workerError: string | null, readyError: unknown): CliError {
  if (workerError !== null && workerError !== "") return toCliError(new Error(safeText(workerError)));
  return toCliError(readyError instanceof Error ? readyError : new Error(String(readyError)));
}

/** The line printed when a signal arrives before the crawl got going: nothing was started, so nothing was saved. */
export const NOT_STARTED_INTERRUPTED = "Interrupted before the crawl started; nothing was saved.";
/** The line printed when a signal arrives after the crawl finished, while `--export` was still writing. */
export const EXPORT_INTERRUPTED_STDOUT = "The crawl finished, but the export to stdout was interrupted: the output is incomplete.";
export const EXPORT_INTERRUPTED = "The crawl finished, but the export was interrupted; what was written is incomplete.";
/** True when a start failure is only the worker going away early, which a signal the person sent explains. */
export const isInterruptedStart = (e: CliError, signalled: boolean): boolean => signalled && e.code === "CRAWL_FAILED";

/** Render host output lines forwarded to the log per run, as for the worker's own log lines (MAX_WORKER_LOG_LINES). */
export const MAX_HOST_LOG_LINES = 200;
/**
 * A sink that forwards the first `max` lines, then one note that the rest are dropped, then nothing: a chatty render
 * host (Chromium) cannot flood the log or the NDJSON events.
 */
export function cappedLines(max: number, sink: (line: string) => void): (line: string) => void {
  let n = 0;
  return (line) => {
    if (n < max) sink(line);
    else if (n === max) sink(`(further lines dropped after ${max})`);
    n = Math.min(n + 1, max + 1);
  };
}
