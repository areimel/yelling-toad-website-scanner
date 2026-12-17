// The SQL the outputs read with. Constants only; every value is a parameter. Text is clipped in SQL.
import { ISSUES } from "../../../shared/crawl/issues";
import { CELL_TEXT_MAX } from "../crawl/viewSql";

const clip = (e: string): string => `substr(${e}, 1, ${CELL_TEXT_MAX})`;
const ids = (xs: readonly string[]): string => xs.map((x) => `'${x}'`).join(", ");   // catalogue ids: constants

export const META_ROWS_SQL = "SELECT key, value FROM meta";
export const START_ROW_SQL = "SELECT redirect_to, status, url FROM urls WHERE url = ?";
export const FIRST_ROW_SQL = "SELECT redirect_to, status, url FROM urls ORDER BY id LIMIT 1";
export const ROW_BY_ID_SQL = "SELECT redirect_to, status, url FROM urls WHERE id = ?";

/** Last-Modified straight from the stored headers JSON; invalid JSON gives NULL. */
const LAST_MODIFIED = `CASE WHEN json_valid(r.headers) THEN (SELECT json_extract(h.value, '$[1]') FROM json_each(r.headers) h
  WHERE lower(json_extract(h.value, '$[0]')) = 'last-modified' LIMIT 1) END`;

export const PAGES_BASE = "u.internal = 1 AND u.kind = 'html' AND u.state = 2";
export const PAGES_SELECT = `SELECT u.id AS id, ${clip("u.url")} AS url, ${clip("u.title")} AS title, u.status AS status, u.indexable AS indexable,
  u.index_reason AS index_reason, u.inlinks AS inlinks, ${clip(LAST_MODIFIED)} AS last_modified
  FROM urls u LEFT JOIN responses r ON r.url_id = u.id`;
export const PAGES_ALL_SQL = `${PAGES_SELECT} WHERE ${PAGES_BASE} ORDER BY u.url`;
export const PAGES_INDEXABLE_SQL = `${PAGES_SELECT} WHERE ${PAGES_BASE} AND u.status = 200 AND u.indexable = 1 ORDER BY u.url`;

export const STATUS_CLASSES_SQL = `SELECT CASE WHEN status BETWEEN 200 AND 299 THEN '2xx' WHEN status BETWEEN 300 AND 399 THEN '3xx'
  WHEN status BETWEEN 400 AND 499 THEN '4xx' WHEN status BETWEEN 500 AND 599 THEN '5xx' ELSE 'none' END AS cls, COUNT(*) AS n
  FROM urls WHERE internal = 1 AND state = 2 GROUP BY cls`;
export const INDEXABLE_SQL = `SELECT COALESCE(SUM(indexable = 1), 0) AS yes, COALESCE(SUM(indexable IS NOT 1), 0) AS no
  FROM urls u WHERE ${PAGES_BASE}`;

/** Up to ?1 example URLs for every issue (internal and external rows alike), in url_id order. */
export const EXAMPLES_SQL = `SELECT issue, url FROM (SELECT i.issue AS issue, ${clip("u.url")} AS url,
  ROW_NUMBER() OVER (PARTITION BY i.issue ORDER BY i.url_id) AS rn FROM issues i JOIN urls u ON u.id = i.url_id) WHERE rn <= ?1`;

const ERROR_IDS = ids(ISSUES.filter((i) => i.severity === "error").map((i) => i.id));
const ALL_IDS = ids(ISSUES.map((i) => i.id));
export const TOP_PAGES_SQL = `SELECT ${clip("u.url")} AS url, COUNT(*) AS issue_count, COALESCE(SUM(i.issue IN (${ERROR_IDS})), 0) AS errors
  FROM issues i JOIN urls u ON u.id = i.url_id WHERE u.internal = 1 AND i.issue IN (${ALL_IDS})
  GROUP BY u.id ORDER BY errors DESC, issue_count DESC, u.url LIMIT ?1`;
