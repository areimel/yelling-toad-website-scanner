import { CRAWL_MODES, CRAWL_STATUSES, type CrawlMode, type CrawlStatus } from "../crawl/status";
import type { CollectionSpec, RecordBase } from "./base";
import { isObject, str } from "./heal";

export interface CrawlFields {
  name: string;               // 1..120 characters, trimmed
  startUrl: string;           // <= 2048
  mode: CrawlMode;
  status: CrawlStatus;
  urlCount: number;           // integer >= 0
  issueCount: number;         // integer >= 0
  startedAt: number;          // ms since epoch
  finishedAt: number | null;  // ms since epoch once it ended
}
export type Crawl = RecordBase & CrawlFields;

/** A finite number as a whole number >= 0; anything else is `fallback`. */
function count(x: unknown, fallback = 0): number {
  return typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.floor(x)) : fallback;
}
const oneOf = <T extends string>(list: readonly T[], x: unknown): T | null => (list as readonly unknown[]).includes(x) ? (x as T) : null;

/**
 * A record without a usable name, mode or status is dropped (null): guessing a mode would misreport how the pages were
 * fetched, and a guessed status could restart a crawl. Counts and times are coerced (negative or fractional values clipped).
 */
export const crawls: CollectionSpec<CrawlFields> = {
  name: "crawls", version: 1, max: 10_000,
  heal: (raw) => {
    if (!isObject(raw)) return null;
    const name = str(raw.name, 120).trim();
    const mode = oneOf(CRAWL_MODES, raw.mode);
    const status = oneOf(CRAWL_STATUSES, raw.status);
    if (name === "" || mode === null || status === null) return null;
    const ended = typeof raw.finishedAt === "number" && Number.isFinite(raw.finishedAt) && raw.finishedAt >= 0;
    return {
      name, startUrl: str(raw.startUrl, 2048), mode, status,
      urlCount: count(raw.urlCount), issueCount: count(raw.issueCount),
      startedAt: count(raw.startedAt), finishedAt: ended ? Math.floor(raw.finishedAt as number) : null,
    };
  },
};
