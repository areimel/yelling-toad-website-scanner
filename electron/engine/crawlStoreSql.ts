// The SQL text and row mapping of the crawl store. Pure: no electron, takes nothing, runs nothing.
import type { Cell, UrlFacts } from "../../shared/crawl/types";
import { clip } from "./htmlText";

/** Longest text stored per column (lengths such as desc_len keep the original length). */
export const STORE_TEXT_MAX = 2000;
const STATUS_TEXT_MAX = 100;
const CONTENT_TYPE_MAX = 200;
const LANG_MAX = 35;
const clipped = (s: string | null, max = STORE_TEXT_MAX): string | null => (s === null ? null : clip(s, max));

/** The urls columns saveUrl writes, in the order of urlValues(). */
const SAVE_COLS = [
  "state", "status", "status_text", "error", "content_type", "kind", "size", "response_ms", "redirect_url", "redirect_to",
  "title", "title_len", "title_count", "meta_desc", "desc_len", "desc_count", "h1", "h1_len", "h1_count", "h2", "h2_count",
  "canonical", "canonical_count", "meta_robots", "x_robots", "indexable", "index_reason", "word_count", "lang", "rendered",
  "crawled_at",
] as const;

export const SQL = {
  enqueue: `INSERT INTO urls(url, host, internal, state, depth, found_from) VALUES (?, ?, ?, 0, ?, ?)
    ON CONFLICT(url) DO UPDATE SET depth = MIN(depth, excluded.depth) RETURNING id, state, index_reason`,
  idOf: "SELECT id FROM urls WHERE url = ?",
  take: `UPDATE urls SET state = 1 WHERE id IN
    (SELECT id FROM urls WHERE state = 0 AND (? = 0 OR internal = 1) ORDER BY depth, id LIMIT ?)
    RETURNING id, url, depth, internal`,
  requeue: "UPDATE urls SET state = 0 WHERE id = ? AND state = 1",
  resetFetching: "UPDATE urls SET state = 0 WHERE state = 1",
  revive: "UPDATE urls SET state = 0, crawled_at = NULL, indexable = NULL, index_reason = NULL WHERE id = ? AND state = 3 AND index_reason IS NULL",
  prev: "SELECT state, status, error FROM urls WHERE id = ?",
  save: `UPDATE urls SET ${SAVE_COLS.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
  response: "INSERT OR REPLACE INTO responses(url_id, headers) VALUES (?, ?)",
  issue: "INSERT OR IGNORE INTO issues(issue, url_id, detail) VALUES (?, ?, NULL)",
  skip: "UPDATE urls SET state = 3, crawled_at = ?, indexable = 0, index_reason = ?, kind = COALESCE(?, kind) WHERE id = ?",
  skipQueuedInternal: "UPDATE urls SET state = 3, crawled_at = ?, indexable = 0, index_reason = NULL WHERE state = 0 AND internal = 1",
  skipIssue: "INSERT OR IGNORE INTO issues(issue, url_id, detail) SELECT 'blocked_robots', id, NULL FROM urls WHERE id = ? AND internal = 1",
  delLinks: "DELETE FROM links WHERE from_id = ?",
  link: "INSERT INTO links(from_id, to_id, type, anchor, alt, nofollow, pos) VALUES (?, ?, ?, ?, ?, ?, ?)",
  outCounts: `UPDATE urls SET
    outlinks = (SELECT count(*) FROM links WHERE from_id = ?1 AND type = 0),
    ext_outlinks = (SELECT count(*) FROM links l JOIN urls t ON t.id = l.to_id WHERE l.from_id = ?1 AND l.type = 0 AND t.internal = 0)
    WHERE id = ?1`,
  initCounters: `SELECT count(*) AS discovered,
    coalesce(sum(state >= 2), 0) AS crawled, coalesce(sum(state < 2), 0) AS queued, coalesce(sum(state = 0), 0) AS waiting,
    coalesce(sum(state = 2 AND (error IS NOT NULL OR status >= 400)), 0) AS errors, coalesce(max(id), 0) AS maxId FROM urls`,
  issueCount: "SELECT count(*) AS n FROM issues",
  metaSet: "INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  metaAdd: "INSERT OR IGNORE INTO meta(key, value) VALUES (?, ?)",
  metaAll: "SELECT key, value FROM meta",
};

export const hostOf = (url: string): string => {
  try { return new URL(url).host; } catch { return ""; }
};

/** A response counts as an error when nothing came back or the status is 4xx/5xx. */
export const isErrorRow = (status: number | null, error: string | null): boolean => error !== null || (status !== null && status >= 400);

const first = (a: readonly string[]): string | null => (a.length > 0 ? a[0] : null);
const joined = (a: readonly string[]): string | null => (a.length > 0 ? a.join(", ") : null);

/** Values for SQL.save, in SAVE_COLS order, then the id. Page fields are null unless the URL is a page. */
export function urlValues(id: number, f: UrlFacts, state: number, redirectTo: number | null, now: number): Cell[] {
  const p = f.isPage;
  const title = first(f.titles);
  const desc = first(f.descriptions);
  const h1 = first(f.h1);
  const pg = <T>(v: T): T | null => (p ? v : null);
  return [
    state, f.status, clipped(f.statusText, STATUS_TEXT_MAX), f.error, clipped(f.contentType, CONTENT_TYPE_MAX), f.kind, f.size, f.responseMs, f.redirectUrl, redirectTo,
    clipped(title), pg((title ?? "").length), pg(f.titles.length), clipped(desc), pg((desc ?? "").length), pg(f.descriptions.length),
    clipped(h1), pg((h1 ?? "").length), pg(f.h1.length), clipped(first(f.h2)), pg(f.h2.length),
    clipped(first(f.canonicals), 4096), pg(new Set(f.canonicals).size), clipped(joined(f.metaRobots)), clipped(joined(f.xRobots)),
    f.indexable ? 1 : 0, f.indexReason, pg(f.wordCount), clipped(f.lang, LANG_MAX), f.rendered ? 1 : 0, now, id,
  ];
}
