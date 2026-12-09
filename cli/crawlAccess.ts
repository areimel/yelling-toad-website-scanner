// The read commands' way in: an id argument to its record and a read-only connection to its crawl file.
import type { DatabaseSync } from "node:sqlite";
import { openCrawlReader } from "../electron/features/crawl/crawlReaderCore";
import type { Crawl } from "../shared/collections/crawls";
import { resolveCrawlId } from "./args";
import type { Context } from "./context";
import { crawlPathOf } from "./dataDir";
import { safeText } from "./output/safeText";

export interface OpenCrawl {
  record: Crawl;
  /** Absolute path of the crawl file. */
  path: string;
  /** Read-only (openCrawlReader); closed by withCrawl when the callback settles. */
  db: DatabaseSync;
}

/** The record an id argument names (full id, unique prefix, or `latest`); throws NOT_FOUND / AMBIGUOUS_ID. */
export function findCrawl(ctx: Context, idInput: string): Crawl {
  return resolveCrawlId(ctx.records.list(), idInput);
}

/**
 * Resolves the id, opens the crawl file read-only, runs `fn`, and closes the connection whatever happens. Opening
 * throws the reader's plain messages (missing, newer, damaged), which toCliError maps to DATA_MISSING, DATA_NEWER and
 * DATA_DAMAGED. Safe while a crawl writes the file (WAL; the reader never writes).
 */
export async function withCrawl<T>(ctx: Context, idInput: string, fn: (c: OpenCrawl) => T | Promise<T>): Promise<T> {
  const record = findCrawl(ctx, idInput);
  const path = crawlPathOf(ctx.dataDir, record.id);
  const db = openCrawlReader(path, (m) => { if (ctx.mode.verbose) ctx.out.warn(safeText(m)); });
  try {
    return await fn({ record, path, db });
  } finally {
    try { db.close(); } catch { /* already closed */ }
  }
}
