// The pure decisions of a CLI crawl run: event shapes, the --fail-on rule, the lines people read, how a worker log line
// is shown, and how a failed or never-started run becomes an error. cli/crawlRunner.ts does the effects.
import { brand } from "../shared/brand";
import { durationLabel, formatCount, formatTime } from "../shared/format";
import type { LogLevel } from "../shared/crawl/protocol";
import { SEVERITY_IDS, type CrawlConfig, type CrawlMode, type CrawlProgress, type CrawlStatus, type OverviewTotals, type Severity } from "../shared/crawl/types";
import { CliError, toCliError } from "./errors";
import { etaSeconds, percentOf } from "./output/progressModel";

export const BIN = brand.packageName;
export const PLAIN_PROGRESS_MS = 5_000;
export const JSON_PROGRESS_MS = 1_000;

export interface IssueCounts { error: number; warning: number; notice: number }
export interface RunSummary { totals: OverviewTotals; issues: IssueCounts }

export const issueCounts = (t: OverviewTotals): IssueCounts => ({ error: t.errors, warning: t.warnings, notice: t.notices });

/** The first eight characters of an id, as the other commands print it. */
export const idPrefix = (id: string): string => id.slice(0, 8);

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
    totals: i.summary.totals, issues: i.summary.issues,
    ...(i.exported ? { export: i.exported } : {}),
  };
}

/** `example.com  rendered  crawl 0123456789abcdef` */
export const headerLine = (host: string, mode: CrawlMode, crawlId: string): string => `${host}  ${mode}  crawl ${crawlId}`;

const plural = (n: number, one: string, many: string): string => `${formatCount(n)} ${n === 1 ? one : many}`;

/** `Done in 1 min 02 s: 2,130 URLs, 12 errors, 48 warnings, 96 notices` (the first word follows the status). */
export function resultLine(status: CrawlStatus, durationMs: number, s: RunSummary): string {
  const head = status === "stopped" ? "Stopped after" : "Done in";
  return `${head} ${durationLabel(durationMs)}: ${plural(s.totals.crawled, "URL", "URLs")}, ${plural(s.issues.error, "error", "errors")}, `
    + `${plural(s.issues.warning, "warning", "warnings")}, ${plural(s.issues.notice, "notice", "notices")}`;
}

export const nextLine = (id: string): string => `Next: ${BIN} issues ${idPrefix(id)}   |   ${BIN} export ${idPrefix(id)} -o site.csv`;
export const pausedLine = (id: string): string => `Paused. Resume with: ${BIN} resume ${idPrefix(id)}`;
export const interruptedLine = (id: string): string => `Interrupted. Resume with: ${BIN} resume ${idPrefix(id)}`;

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
  const message = text !== null && text !== "" ? text : "The crawl failed";
  const e = toCliError(new Error(message));
  return e.code === "INTERNAL" ? new CliError("CRAWL_FAILED", message) : e;
}

/** The error for a worker that never posted ready: its own error text when it gave one, else the session's. */
export function notStartedError(workerError: string | null, readyError: unknown): CliError {
  if (workerError !== null && workerError !== "") return toCliError(new Error(workerError));
  return toCliError(readyError instanceof Error ? readyError : new Error(String(readyError)));
}
