// What a crawl file's `meta` table says about the crawl's config: the settings it started with. `resume` needs them to
// start the render host and to report the run honestly (the worker reads the same value itself).
import type { DatabaseSync } from "node:sqlite";
import { META_KEYS } from "../electron/engine/schema";
import { openCrawlReader } from "../electron/features/crawl/crawlReaderCore";
import { isCrawlConfig } from "../shared/crawl/protocol";
import type { CrawlConfig } from "../shared/crawl/types";
import { CliError } from "./errors";

/** The saved config, or null when the meta has none or it is not a valid CrawlConfig. */
export function savedConfigOf(db: DatabaseSync): CrawlConfig | null {
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(META_KEYS.config) as { value: string } | undefined;
  if (row === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(row.value);
    return isCrawlConfig(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Opens the crawl file read-only, reads its saved config and closes it. Throws DATA_DAMAGED when there is none; the reader's own errors map through toCliError. */
export function readSavedConfig(file: string): CrawlConfig {
  const db = openCrawlReader(file);
  try {
    const config = savedConfigOf(db);
    if (config === null) throw new CliError("DATA_DAMAGED", "This crawl's saved settings are missing or invalid");
    return config;
  } finally {
    try { db.close(); } catch { /* already closed */ }
  }
}
