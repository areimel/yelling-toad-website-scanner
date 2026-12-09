import type { Crawl } from "../../../shared/collections/crawls";

/** The list shows a search field only once it is long enough to need one. */
export const SEARCH_FROM = 9;

/** Case-insensitive match on the name or the address; a blank query keeps everything. */
export function filterCrawls<T extends Pick<Crawl, "name" | "startUrl">>(items: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [...items];
  return items.filter((c) => c.name.toLowerCase().includes(q) || c.startUrl.toLowerCase().includes(q));
}

export const countLabel = (n: number): string => `${n} ${n === 1 ? "crawl" : "crawls"}`;

/** A name is 1 to 120 characters once trimmed. */
export const validName = (raw: string): boolean => { const n = raw.trim().length; return n >= 1 && n <= 120; };
