import type { Crawl } from "../../../shared/collections/crawls";
import { RESUMABLE, type CrawlStatus } from "../../../shared/crawl/status";
import type { StatusTone } from "../../components/common/StatusDot";

/** The list shows a search field only once it is long enough to need one. */
export const SEARCH_FROM = 9;

const LABELS: Record<CrawlStatus, string> = {
  running: "Running", analysing: "Analysing", paused: "Paused", done: "Done",
  stopped: "Stopped", failed: "Failed", interrupted: "Interrupted",
};

export const statusLabel = (s: CrawlStatus): string => LABELS[s];

export function statusTone(s: CrawlStatus): StatusTone {
  if (s === "running" || s === "analysing") return "accent";
  if (s === "done") return "success";
  if (s === "failed") return "danger";
  return "muted";
}

export const canResume = (s: CrawlStatus): boolean => RESUMABLE.includes(s);
/** The engine refuses to delete the crawl it is working on. */
export const canDelete = (s: CrawlStatus): boolean => s !== "running" && s !== "analysing";

/** Newest first; ties keep a stable order by id. */
export function sortCrawls<T extends Pick<Crawl, "id" | "startedAt">>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => b.startedAt - a.startedAt || a.id.localeCompare(b.id));
}

/** Case-insensitive match on the name or the address; a blank query keeps everything. */
export function filterCrawls<T extends Pick<Crawl, "name" | "startUrl">>(items: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [...items];
  return items.filter((c) => c.name.toLowerCase().includes(q) || c.startUrl.toLowerCase().includes(q));
}

export const countLabel = (n: number): string => `${n} ${n === 1 ? "crawl" : "crawls"}`;

/** "4 min 12 s", "1 h 05 min", "38 s"; an unknown or negative span is an em dash. */
export function durationLabel(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return "—";
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total} s`;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  return `${m} min ${String(s).padStart(2, "0")} s`;
}

/** How long a crawl took; null while it has not ended. */
export const crawlDuration = (c: Pick<Crawl, "startedAt" | "finishedAt">): number | null =>
  c.finishedAt === null ? null : c.finishedAt - c.startedAt;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Just now", "5 min ago", "3 hours ago" for the last day, otherwise a short date ("9 Dec", with the year if not this one). */
export function startedLabel(startedAt: number, now: number): string {
  const diff = now - startedAt;
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 86_400_000) {
    const h = Math.floor(diff / 3_600_000);
    return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  }
  const d = new Date(startedAt);
  const year = d.getFullYear() === new Date(now).getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
}

/** A name is 1 to 120 characters once trimmed. */
export const validName = (raw: string): boolean => { const n = raw.trim().length; return n >= 1 && n <= 120; };
