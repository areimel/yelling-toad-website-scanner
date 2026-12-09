import type { Cell } from "../../shared/crawl/types";

/** A pure page cache for the result grid: fixed-size pages keyed by index, LRU, with a stale flag. */
export const PAGE_SIZE = 100;
export const MAX_PAGES = 20;

export interface Page {
  rows: readonly (readonly Cell[])[];
  ids: readonly number[];
  /** Loaded under an older epoch: it still serves rows until a refetch lands. */
  stale: boolean;
}

export interface PageCache {
  pageSize: number;
  maxPages: number;
  /** Map iteration order is recency: the first key is the least recently used. */
  pages: Map<number, Page>;
  total: number;
}

export interface PageData { total: number; offset: number; ids: readonly number[]; rows: readonly (readonly Cell[])[] }

export function createCache(pageSize = PAGE_SIZE, maxPages = MAX_PAGES): PageCache {
  return { pageSize, maxPages, pages: new Map(), total: 0 };
}

/** Pages overlapping rows first..last (inclusive), clamped to [0, total). Empty when total is 0 or the range is reversed. */
export function pagesForRange(first: number, last: number, pageSize: number, total: number): number[] {
  if (total <= 0 || last < first || !Number.isFinite(first) || !Number.isFinite(last)) return [];
  const lo = Math.max(0, Math.floor(first));
  const hi = Math.min(Math.floor(last), total - 1);
  if (hi < lo) return [];
  const out: number[] = [];
  for (let p = Math.floor(lo / pageSize); p <= Math.floor(hi / pageSize); p++) out.push(p);
  return out;
}

/** The visible pages plus one page of lookahead in the scroll direction (+1 down, -1 up, 0 none). */
export function pagesNeeded(first: number, last: number, pageSize: number, total: number, direction: number): number[] {
  const visible = pagesForRange(first, last, pageSize, total);
  if (visible.length === 0 || direction === 0) return visible;
  const lastPage = Math.floor((total - 1) / pageSize);
  const ahead = direction > 0 ? visible[visible.length - 1] + 1 : visible[0] - 1;
  if (ahead < 0 || ahead > lastPage) return visible;
  return direction > 0 ? [...visible, ahead] : [ahead, ...visible];
}

/** Pages from `needed` that are absent or stale. */
export function pagesToFetch(cache: PageCache, needed: readonly number[]): number[] {
  return needed.filter((p) => {
    const page = cache.pages.get(p);
    return !page || page.stale;
  });
}

/** Mark a page most recently used. */
export function touch(cache: PageCache, p: number): void {
  const page = cache.pages.get(p);
  if (!page) return;
  cache.pages.delete(p);
  cache.pages.set(p, page);
}

/** Store a loaded page (fresh), take its total, and evict least recently used pages, never those in `keep`. */
export function insertPage(cache: PageCache, p: number, data: PageData, keep: readonly number[] = []): void {
  cache.pages.delete(p);
  cache.pages.set(p, { rows: data.rows, ids: data.ids, stale: false });
  const shrunk = data.total !== cache.total;
  cache.total = data.total;
  if (shrunk) dropBeyond(cache);
  const protectedPages = new Set([...keep, p]);
  for (const key of cache.pages.keys()) {
    if (cache.pages.size <= cache.maxPages) break;
    if (!protectedPages.has(key)) cache.pages.delete(key);
  }
}

/** Remove pages that start at or past the total, and trim rows of the last page that lie beyond it. */
function dropBeyond(cache: PageCache): void {
  for (const [p, page] of cache.pages) {
    const startRow = p * cache.pageSize;
    if (startRow >= cache.total) cache.pages.delete(p);
    else if (startRow + page.rows.length > cache.total) {
      const n = cache.total - startRow;
      cache.pages.set(p, { ...page, rows: page.rows.slice(0, n), ids: page.ids.slice(0, n) });
    }
  }
}

/** The epoch changed: every cached page stays readable but must be refetched. */
export function markStale(cache: PageCache): void {
  for (const [p, page] of cache.pages) cache.pages.set(p, { ...page, stale: true });
}

export function rowAt(cache: PageCache, index: number): readonly Cell[] | undefined {
  if (!Number.isInteger(index) || index < 0 || index >= cache.total) return undefined;
  return cache.pages.get(Math.floor(index / cache.pageSize))?.rows[index % cache.pageSize];
}

export function idAt(cache: PageCache, index: number): number | undefined {
  if (!Number.isInteger(index) || index < 0 || index >= cache.total) return undefined;
  return cache.pages.get(Math.floor(index / cache.pageSize))?.ids[index % cache.pageSize];
}

/** Scroll direction from the previous first row to the new one. */
export function directionOf(prevFirst: number, first: number): number {
  return first > prevFirst ? 1 : first < prevFirst ? -1 : 0;
}

/** Minimum gap between refetches caused by an epoch change. */
export const EPOCH_THROTTLE_MS = 1000;

/** Milliseconds to wait before the next epoch refetch may run (0 = now). */
export function epochDelay(now: number, lastRun: number, gap = EPOCH_THROTTLE_MS): number {
  return Math.max(0, lastRun + gap - now);
}
