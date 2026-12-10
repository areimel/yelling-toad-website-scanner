// The schema of one crawl database (userData/crawls/<crawlId>.db). Applied with dbCore.migrate(db, CRAWL_MIGRATIONS);
// user_version tracks it. Never edit a shipped migration: add version 2 below. Pure: never imports electron.
import type { Migration } from "../store/migrations";

const V1 = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);  -- start_url, mode, config(json), status, started_at, finished_at
CREATE TABLE urls (
  id INTEGER PRIMARY KEY, url TEXT NOT NULL UNIQUE, host TEXT NOT NULL,
  internal INTEGER NOT NULL, state INTEGER NOT NULL DEFAULT 0,      -- 0 queued 1 fetching 2 done 3 blocked/skipped
  depth INTEGER, found_from INTEGER, status INTEGER, status_text TEXT, error TEXT,
  content_type TEXT, kind TEXT,                                     -- html css js image pdf other
  size INTEGER, response_ms INTEGER, redirect_url TEXT, redirect_to INTEGER,
  title TEXT, title_len INTEGER, title_count INTEGER, meta_desc TEXT, desc_len INTEGER, desc_count INTEGER,
  h1 TEXT, h1_len INTEGER, h1_count INTEGER, h2 TEXT, h2_count INTEGER,
  canonical TEXT, canonical_count INTEGER, meta_robots TEXT, x_robots TEXT,
  indexable INTEGER, index_reason TEXT, word_count INTEGER, lang TEXT,
  inlinks INTEGER NOT NULL DEFAULT 0, outlinks INTEGER NOT NULL DEFAULT 0, ext_outlinks INTEGER NOT NULL DEFAULT 0,
  rendered INTEGER NOT NULL DEFAULT 0, crawled_at INTEGER);
CREATE INDEX urls_queue ON urls(depth, id) WHERE state = 0;
CREATE INDEX urls_view ON urls(internal, state, kind, id);
CREATE INDEX urls_status ON urls(status);
CREATE INDEX urls_title ON urls(title) WHERE kind = 'html';
CREATE INDEX urls_desc ON urls(meta_desc) WHERE kind = 'html';
CREATE INDEX urls_inlinks ON urls(inlinks);
CREATE INDEX urls_resp ON urls(response_ms);
CREATE TABLE links (from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, type INTEGER NOT NULL, -- 0 a 1 img 2 canonical 3 css 4 js 5 iframe 6 redirect 7 refresh
  anchor TEXT, alt TEXT, nofollow INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL);
CREATE INDEX links_to ON links(to_id, type);
CREATE INDEX links_from ON links(from_id, type, pos);
CREATE TABLE responses (url_id INTEGER PRIMARY KEY, headers TEXT NOT NULL) WITHOUT ROWID;   -- JSON [[k,v]...], max 64 headers, 8 KB each
CREATE TABLE issues (issue TEXT NOT NULL, url_id INTEGER NOT NULL, detail TEXT, PRIMARY KEY (issue, url_id)) WITHOUT ROWID;
CREATE INDEX issues_url ON issues(url_id);
`;
// urls.state: 0 queued, 1 fetching, 2 done, 3 skipped (URL_STATE). urls.kind: ResourceKind. links.type: LINK_TYPE.
// responses.headers: JSON [[name, value], ...], at most 64 headers, values cut to 8 KB. Duplicate links on one page
// (same to_id and type) are stored once.

export const CRAWL_MIGRATIONS: Migration[] = [{ version: 1, name: "crawl", sql: V1 }];

/** Keys of the `meta` table. Values are text; numbers as decimal strings, config as JSON. */
/**
 * Pragmas for the crawl worker's own connection (the one writer), not for main's readers or the app store.
 * A 32 MB page cache instead of SQLite's 2 MB: the random inserts into links_to and the url indexes miss a small cache
 * all the time (a 30,000-URL crawl: 71 s with 2 MB, 57 s with 16 MB, 47 s with 64 MB). journal_size_limit keeps the
 * -wal file from staying at its largest size after a checkpoint.
 */
export const WRITER_PRAGMAS = "PRAGMA cache_size = -32768; PRAGMA journal_size_limit = 67108864;";
/** Run by the worker before it closes the file: empties the -wal even when main's reader still has the file open. */
export const WRITER_CLOSE_CHECKPOINT = "PRAGMA wal_checkpoint(TRUNCATE)";

export const META_KEYS = {
  startUrl: "start_url",       // normalised start URL (parseStartUrl)
  mode: "mode",                // CrawlMode
  config: "config",            // JSON CrawlConfig snapshot
  status: "status",            // CrawlStatus, as the worker last set it
  startedAt: "started_at",     // ms since the epoch, first start
  finishedAt: "finished_at",   // ms since the epoch, set at done or stopped
  elapsedMs: "elapsed_ms",     // crawling time summed over every session
  epoch: "epoch",              // last data epoch posted, so a resumed worker keeps counting up
} as const;
export type MetaKey = (typeof META_KEYS)[keyof typeof META_KEYS];
