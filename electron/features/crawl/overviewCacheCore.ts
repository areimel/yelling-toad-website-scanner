// The overview cache in main: crawl:overview scans the whole crawl file on main's thread, and the page asks for it
// once a second while a crawl runs. The answer is kept per crawl with the file's stamp (epoch and status from meta):
// an unchanged stamp reuses it, and a live crawl's changed stamp reuses it until a spacing that grows with the cost
// of the last read has passed, so a huge crawl's window stays responsive. A status change always reads afresh (the
// final numbers after analysis). Pure: no electron, no database.

/** What the crawl file says about its own state: meta epoch and meta status. */
export interface OverviewStamp { epoch: string; status: string }

export interface OverviewCacheOptions {
  now(): number;
  /** Shortest spacing between two reads of a live crawl (default 1000 ms, the page's own interval). */
  minMs?: number;
  /** The spacing is at least this many times the last read's duration (default 5). */
  factor?: number;
  /** Crawls kept (default 4); the oldest entry goes first. */
  max?: number;
}

interface Entry<T> { stamp: OverviewStamp; value: T; at: number; ms: number }

export function createOverviewCache<T>(o: OverviewCacheOptions) {
  const minMs = o.minMs ?? 1000;
  const factor = o.factor ?? 5;
  const max = o.max ?? 4;
  const entries = new Map<string, Entry<T>>();

  return {
    /** The cached overview when it may be reused, else `compute()` (timed and stored). */
    get(crawlId: string, stamp: OverviewStamp, compute: () => T): T {
      const e = entries.get(crawlId);
      if (e !== undefined && e.stamp.status === stamp.status) {
        const unchanged = e.stamp.epoch === stamp.epoch;
        if (unchanged || o.now() - e.at < Math.max(minMs, factor * e.ms)) return e.value;
      }
      const start = o.now();
      const value = compute();
      const end = o.now();
      entries.delete(crawlId);
      entries.set(crawlId, { stamp, value, at: end, ms: end - start });
      while (entries.size > max) entries.delete(entries.keys().next().value as string);
      return value;
    },
    size(): number { return entries.size; },
  };
}
