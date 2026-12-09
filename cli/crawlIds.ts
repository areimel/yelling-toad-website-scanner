// Crawl ids as the commands print and read them: the short form and the id a live crawl.lock names.
import { CRAWL_LOCK, readLock } from "../electron/features/crawl/dataLock";
import type { Context } from "./context";

/** The first 8 characters of an id, as the commands print it (any unique prefix of 4 or more works as an argument). */
export const shortId = (id: string): string => id.slice(0, 8);

/** The crawl id in a live crawl.lock, or null (no live crawl, or one without an id). Read once per command. */
export function liveCrawlId(ctx: Context): string | null {
  return readLock(ctx.dataDir, CRAWL_LOCK)?.crawlId ?? null;
}
