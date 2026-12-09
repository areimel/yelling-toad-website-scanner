/** How pages are fetched: the raw HTML only, or the raw HTML and then the page as a browser renders it. */
export const CRAWL_MODES = ["raw", "rendered"] as const;
export type CrawlMode = (typeof CRAWL_MODES)[number];

/**
 * Where a crawl is. `interrupted` is set at startup for a crawl that was running when the app went away;
 * it resumes like a paused one.
 */
export const CRAWL_STATUSES = ["running", "analysing", "paused", "done", "stopped", "failed", "interrupted"] as const;
export type CrawlStatus = (typeof CRAWL_STATUSES)[number];

/** Statuses the engine can leave and pick up again. */
export const RESUMABLE: readonly CrawlStatus[] = ["paused", "interrupted"];
