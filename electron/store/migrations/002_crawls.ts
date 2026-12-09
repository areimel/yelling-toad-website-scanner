// Schema 002: the crawls collection. CHECKs mirror the heal() rules in shared/collections/crawls.ts and the lists in
// shared/crawl/status.ts. The notes, tasks and snippets tables from 001 stay: a shipped migration is never edited.
import { CRAWL_MODES, CRAWL_STATUSES } from "../../../shared/crawl/status";
import type { Migration } from "./index";

const ID = "id TEXT PRIMARY KEY CHECK (length(id) = 16)";
const STAMPS = "created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, position INTEGER NOT NULL";
const list = (items: readonly string[]): string => items.map((s) => `'${s}'`).join(", ");

const sql = `
CREATE TABLE crawls (
  ${ID}, ${STAMPS},
  name TEXT NOT NULL CHECK (name <> '' AND length(name) <= 120),
  start_url TEXT NOT NULL DEFAULT '' CHECK (length(start_url) <= 2048),
  mode TEXT NOT NULL CHECK (mode IN (${list(CRAWL_MODES)})),
  status TEXT NOT NULL CHECK (status IN (${list(CRAWL_STATUSES)})),
  url_count INTEGER NOT NULL DEFAULT 0 CHECK (url_count >= 0),
  issue_count INTEGER NOT NULL DEFAULT 0 CHECK (issue_count >= 0),
  started_at INTEGER NOT NULL DEFAULT 0 CHECK (started_at >= 0),
  finished_at INTEGER CHECK (finished_at IS NULL OR finished_at >= 0)
);
`;

export const CRAWLS: Migration = { version: 2, name: "crawls", sql };
