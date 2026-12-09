import type { Crawl } from "../../../shared/collections/crawls";
import { RESUMABLE, type CrawlStatus } from "../../../shared/crawl/status";
import { durationLabel } from "../../../shared/format";

export { durationLabel };

/** The list shows a search field only once it is long enough to need one. */
export const SEARCH_FROM = 9;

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
