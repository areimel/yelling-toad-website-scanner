// What `list` and `show` share: the status a person should see, short ids and local times. Pure apart from reading
// crawl.lock; writes nothing.
import { CRAWL_LOCK, readLock } from "../../electron/features/crawl/dataLock";
import type { CrawlStatus } from "../../shared/crawl/status";
import type { Context } from "../context";

export const shortId = (id: string): string => id.slice(0, 8);

const LIVE: readonly CrawlStatus[] = ["running", "analysing"];

/** The crawl id in a live crawl.lock, or null (no live crawl, or one without an id). Read once per command. */
export function liveCrawlId(ctx: Context): string | null {
  return readLock(ctx.dataDir, CRAWL_LOCK)?.crawlId ?? null;
}

/**
 * A `running` or `analysing` status that no live crawl.lock backs is a crawl killed hard: shown as `interrupted`, as
 * the app would after its next start. The stored status is not touched (read commands never write).
 */
export function displayStatus(status: CrawlStatus, id: string, liveId: string | null): CrawlStatus {
  return LIVE.includes(status) && liveId !== id ? "interrupted" : status;
}

const two = (n: number): string => String(n).padStart(2, "0");

/** `yyyy-mm-dd hh:mm` in the local time zone; an em dash for a missing time. */
export function localTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "—";
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
