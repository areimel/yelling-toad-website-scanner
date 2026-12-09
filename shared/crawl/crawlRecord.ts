import type { Crawl } from "../collections/crawls";
import { RESUMABLE, type CrawlStatus } from "./status";

/** A crawl whose worker is alive: it is fetching or analysing. */
export const isActive = (s: CrawlStatus): boolean => s === "running" || s === "analysing";

export const canResume = (s: CrawlStatus): boolean => RESUMABLE.includes(s);
/** The engine refuses to delete the crawl it is working on. */
export const canDelete = (s: CrawlStatus): boolean => !isActive(s);

/** Newest first; ties keep a stable order by id. */
export function sortCrawls<T extends Pick<Crawl, "id" | "startedAt">>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => b.startedAt - a.startedAt || a.id.localeCompare(b.id));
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
