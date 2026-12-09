// Read-only connections to crawl databases. The worker is the only writer; these never write.
import type { DatabaseSync } from "node:sqlite";
import { log } from "../logger";
import { crawlPath } from "./crawlFiles";
import { MISSING_MESSAGE, openCrawlReader } from "./crawlReaderCore";

export { MISSING_MESSAGE };
const MAX_READERS = 2;

const readers = new Map<string, DatabaseSync>();   // insertion order = least recently used first

/** A new read-only connection (the caller closes it). Throws the plain messages the page shows. */
export function openReader(crawlId: string): DatabaseSync {
  return openCrawlReader(crawlPath(crawlId), (m) => log.warn("crawl", m));
}

const quietClose = (db: DatabaseSync): void => {
  try { db.close(); } catch { /* already closed */ }
};

/** The cached connection of a crawl, opened on first use; at most two stay open. */
export function readerFor(crawlId: string): DatabaseSync {
  const have = readers.get(crawlId);
  if (have !== undefined) {
    readers.delete(crawlId);
    readers.set(crawlId, have);
    return have;
  }
  const db = openReader(crawlId);
  readers.set(crawlId, db);
  while (readers.size > MAX_READERS) {
    const [oldId, old] = readers.entries().next().value as [string, DatabaseSync];
    readers.delete(oldId);
    quietClose(old);
  }
  return db;
}

export function closeReader(crawlId: string): void {
  const db = readers.get(crawlId);
  if (db === undefined) return;
  readers.delete(crawlId);
  quietClose(db);
}

export function closeAllReaders(): void {
  for (const db of readers.values()) quietClose(db);
  readers.clear();
}
