// Read-only connections to crawl databases. The worker is the only writer; these never write.
import type { DatabaseSync } from "node:sqlite";
import { CRAWL_MIGRATIONS } from "../../engine/schema";
import { openDatabase } from "../../store/sql/dbOpen";
import { log } from "../logger";
import { crawlFileExists, crawlPath } from "./crawlFiles";

export const MISSING_MESSAGE = "This crawl's data is missing. Delete the crawl and run it again.";
const MAX_READERS = 2;

const readers = new Map<string, DatabaseSync>();   // insertion order = least recently used first

/** A new read-only connection (the caller closes it). Throws the plain messages the page shows. */
export function openReader(crawlId: string): DatabaseSync {
  if (!crawlFileExists(crawlId)) throw new Error(MISSING_MESSAGE);
  const { db, newer } = openDatabase(crawlPath(crawlId), {
    readOnly: true, migrations: CRAWL_MIGRATIONS, quickCheck: false, onDamage: "throw",
    now: Date.now, warn: (m) => log.warn("crawl", m),
  });
  if (newer) {
    db.close();
    throw new Error("This crawl was made by a newer version of the app and cannot be read.");
  }
  return db;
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
