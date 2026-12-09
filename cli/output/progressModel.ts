import { formatCount, formatTime } from "../../shared/format";
import { crawlStatusLabel } from "../../shared/crawl/labels";
import type { CrawlProgress } from "../../shared/crawl/types";
import type { Ansi } from "./ansi";

/** Whole percent crawled of discovered; 0 with nothing discovered; never 100 while URLs are still queued. */
export function percentOf(p: { crawled: number; discovered: number; queued?: number }): number {
  if (!(p.discovered > 0) || !Number.isFinite(p.crawled)) return 0;
  const raw = Math.floor((Math.max(0, p.crawled) / p.discovered) * 100);
  const capped = Math.min(100, Math.max(0, raw));
  return (p.queued ?? 0) > 0 ? Math.min(99, capped) : capped;
}

/** Seconds left at the current rate; null when it cannot be told. */
export function etaSeconds(p: { queued: number; perSecond: number }): number | null {
  if (!(p.queued > 0) || !Number.isFinite(p.perSecond) || p.perSecond <= 0) return null;
  return Math.ceil(p.queued / p.perSecond);
}

export function progressEvent(p: CrawlProgress) {
  return {
    event: "progress" as const,
    crawlId: p.crawlId,
    status: p.status,
    crawled: p.crawled,
    queued: p.queued,
    discovered: p.discovered,
    percent: percentOf(p),
    perSecond: Math.round((Number.isFinite(p.perSecond) ? p.perSecond : 0) * 10) / 10,
    etaSeconds: etaSeconds(p),
    errors: p.errors,
    issues: p.issues,
    elapsedMs: p.elapsedMs,
  };
}

export const MAX_BAR_CELLS = 24;
export const MIN_BAR_CELLS = 8;

/** A bar of `cells` cells filled to `percent`. */
export function barCells(percent: number, cells: number): string {
  const filled = Math.round((Math.min(100, Math.max(0, percent)) / 100) * cells);
  return "█".repeat(filled) + "░".repeat(cells - filled);
}

interface Seg { plain: string; styled: string }
const seg = (plain: string, styled = plain): Seg => ({ plain, styled });
const SEP = "  ";

function join(segs: Seg[]): Seg {
  return { plain: segs.map((s) => s.plain).join(SEP), styled: segs.map((s) => s.styled).join(SEP) };
}

function fit(plain: string, styled: string, width: number): string {
  if (plain.length <= width) return styled;
  return width <= 0 ? "" : plain.slice(0, width);
}

function analysingLine(p: CrawlProgress, width: number, ansi: Ansi): string {
  const head = `Analysing… ${formatCount(p.crawled)} URLs`;
  const time = formatTime(p.elapsedMs / 1000);
  const full = `${head}${SEP}${time}`;
  if (full.length <= width) return `${ansi.bold("Analysing…")} ${formatCount(p.crawled)} URLs${SEP}${ansi.dim(time)}`;
  return fit(head, head, width);
}

/** One status line, at most `width` visible columns. Parts drop in this order: issues, errors, elapsed, rate and ETA; then the bar shrinks, then goes. */
export function progressLine(p: CrawlProgress, width: number, ansi: Ansi): string {
  if (p.status === "analysing") return analysingLine(p, width, ansi);
  const pct = percentOf(p);
  const pctSeg = seg(`${pct}%`.padStart(4));
  const pctBare = seg(`${pct}%`);
  const counts = seg(`${formatCount(p.crawled)} / ${formatCount(p.discovered)} URLs`);
  const rate = seg(`${Math.round(Number.isFinite(p.perSecond) ? p.perSecond : 0)}/s`);
  const eta = etaSeconds(p);
  const etaText = `ETA ${eta === null ? "–" : `~${formatTime(eta)}`}`;
  const etaSeg = seg(etaText, ansi.dim(etaText));
  const errText = `errors ${formatCount(p.errors)}`;
  const errSeg = seg(errText, p.errors > 0 ? ansi.red(errText) : errText);
  const issueSeg = seg(`issues ${formatCount(p.issues)}`);
  const timeText = formatTime(p.elapsedMs / 1000);
  const timeSeg = seg(timeText, ansi.dim(timeText));

  const configs = [
    { issues: true, errors: true, elapsed: true, rate: true },
    { issues: false, errors: true, elapsed: true, rate: true },
    { issues: false, errors: false, elapsed: true, rate: true },
    { issues: false, errors: false, elapsed: false, rate: true },
    { issues: false, errors: false, elapsed: false, rate: false },
  ];
  for (const c of configs) {
    const rest: Seg[] = [pctSeg, counts];
    if (c.rate) rest.push(rate, etaSeg);
    if (c.errors) rest.push(errSeg);
    if (c.issues) rest.push(issueSeg);
    if (c.elapsed) rest.push(timeSeg);
    const tail = join(rest);
    // "[" + cells + "]" + separator + the rest
    const cells = Math.min(MAX_BAR_CELLS, width - tail.plain.length - 1 - 2);
    if (cells >= MIN_BAR_CELLS) {
      return `[${barCells(pct, cells)}] ${tail.styled}`;
    }
  }
  const bare = join([pctBare, counts]);
  if (bare.plain.length <= width) return bare.styled;
  const tight = `${pct}% ${formatCount(p.crawled)}/${formatCount(p.discovered)}`;
  return fit(tight, tight, width);
}
