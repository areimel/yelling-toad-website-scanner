// Opens a crawl database read-only. No electron, no logger: the app and the CLI both use it.
import { existsSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { CRAWL_MIGRATIONS } from "../../engine/schema";
import { openDatabase } from "../../store/sql/dbOpen";

export const MISSING_MESSAGE = "This crawl's data is missing. Delete the crawl and run it again.";
export const NEWER_MESSAGE = "This crawl was made by a newer version of the app and cannot be read.";

/** A new read-only connection to the crawl file at `path` (the caller closes it). Throws the plain messages the page shows. */
export function openCrawlReader(path: string, warn: (msg: string) => void = () => undefined): DatabaseSync {
  if (!existsSync(path)) throw new Error(MISSING_MESSAGE);
  const { db, newer } = openDatabase(path, {
    readOnly: true, migrations: CRAWL_MIGRATIONS, quickCheck: false, onDamage: "throw",
    now: Date.now, warn,
  });
  if (newer) {
    db.close();
    throw new Error(NEWER_MESSAGE);
  }
  return db;
}
