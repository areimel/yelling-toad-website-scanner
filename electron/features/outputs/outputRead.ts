// What the Reports sheet reads, from a crawl file: the saved config, the report model, the sitemap's sites, the children
// of one tree node and a page of rows. SQL from constants, every value a parameter, crawled text clipped in SQL and the
// search escaped (never a regex or SQL text). Never imports electron: callers pass the connection.
import type { DatabaseSync } from "node:sqlite";
import type { ReportModel, SitemapOrigin, SitemapPage, TreeNodeRow } from "../../../shared/crawl/outputModel";
import { healSavedConfig } from "../../../shared/crawl/protocol";
import type { CrawlConfig } from "../../../shared/crawl/types";
import { META_KEYS } from "../../engine/schema";
import { escapeLike } from "../crawl/crawlQuery";
import { CELL_TEXT_MAX } from "../crawl/viewSql";
import { readCrawlFacts, readReportModel, toPage } from "./outputModel";
import { PAGES_BASE, PAGES_SELECT } from "./outputSql";

export const TREE_CHILDREN_MAX = 500;
const MAX_ORIGINS = 50;

type Raw = Record<string, unknown>;
const num = (x: unknown): number => (typeof x === "number" ? x : 0);
const strOrNull = (x: unknown): string | null => (typeof x === "string" ? x : null);
const clip = (e: string): string => `substr(${e}, 1, ${CELL_TEXT_MAX})`;

/** The pages an output lists: internal fetched HTML; unless `all`, only 200 and indexable (as selectSitemapPages). */
const where = (all: boolean): string => (all ? PAGES_BASE : `${PAGES_BASE} AND u.status = 200 AND u.indexable = 1`);

/** meta.config healed; null when it is missing or unreadable. */
export function readSavedConfig(db: DatabaseSync): CrawlConfig | null {
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(META_KEYS.config) as { value?: unknown } | undefined;
  try {
    return typeof row?.value === "string" ? healSavedConfig(JSON.parse(row.value)) : null;
  } catch {
    return null;
  }
}

export function readReport(db: DatabaseSync, crawlId: string, generatedAt: number, sitemapFiles: string[]): ReportModel {
  return readReportModel(db, readCrawlFacts(db, crawlId), generatedAt, sitemapFiles);
}

/** `scheme://host[:port]` of a stored url, in SQL. */
const ORIGIN_SQL = "substr(u.url, 1, instr(u.url, '://') + 2 + instr(substr(u.url, instr(u.url, '://') + 3) || '/', '/') - 1)";

/** The sites the output lists pages of, biggest first, with the home page's title when it was crawled. */
export function readSitemapOrigins(db: DatabaseSync, all: boolean): SitemapOrigin[] {
  const rows = db.prepare(`SELECT ${ORIGIN_SQL} AS origin, COUNT(*) AS n FROM urls u WHERE ${where(all)}
    GROUP BY origin ORDER BY n DESC, origin LIMIT ${MAX_ORIGINS}`).all() as Raw[];
  const home = db.prepare(`SELECT ${clip("u.url")} AS url, ${clip("u.title")} AS title FROM urls u WHERE u.url = ? AND ${where(all)}`);
  return rows.flatMap((r) => {
    if (typeof r.origin !== "string") return [];
    const h = home.get(`${r.origin}/`) as Raw | undefined;
    return [{ origin: r.origin, count: num(r.n), url: strOrNull(h?.url), title: strOrNull(h?.title) }];
  });
}

// The segment below the prefix: up to the next "/", or the whole rest when a "?" comes first (a query belongs to its
// segment, as in sitemapTree.ts). `rest` is what follows the prefix; the url range uses the UNIQUE index on urls.url.
const SEG = "CASE WHEN instr(rest, '?') > 0 AND (instr(rest, '/') = 0 OR instr(rest, '?') < instr(rest, '/')) THEN rest ELSE substr(rest, 1, instr(rest || '/', '/') - 1) END";
const CHILDREN = (all: boolean): string => `WITH p AS (SELECT u.url AS url, substr(u.url, length(?1) + 1) AS rest FROM urls u
  WHERE ${where(all)} AND u.url >= ?1 AND u.url < ?2), s AS (SELECT url, rest, ${SEG} AS seg FROM p WHERE rest <> '')`;
const CHILDREN_SQL = (all: boolean): string => `${CHILDREN(all)} SELECT seg, COUNT(*) AS n, MAX(length(rest) > length(seg) + 1) AS deeper,
  COALESCE(MIN(CASE WHEN rest = seg THEN url END), MIN(CASE WHEN rest = seg || '/' THEN url END)) AS own
  FROM s GROUP BY seg ORDER BY seg LIMIT ${TREE_CHILDREN_MAX + 1}`;
const CHILD_COUNT_SQL = (all: boolean): string => `${CHILDREN(all)} SELECT COUNT(DISTINCT seg) AS n FROM s`;

/** The children of one node, `origin` + `path` being the node ("/" for a site's root): at most 500, `more` the rest. */
export function readTreeChildren(db: DatabaseSync, o: { all: boolean; origin: string; path: string }): { nodes: TreeNodeRow[]; more: number } {
  const prefix = o.path.endsWith("/") ? o.path : `${o.path}/`;
  const lo = `${o.origin}${prefix}`;
  const rows = db.prepare(CHILDREN_SQL(o.all)).all(lo, `${lo}\uffff`) as Raw[];
  const title = db.prepare(`SELECT ${clip("u.title")} AS title FROM urls u WHERE u.url = ?`);
  const nodes: TreeNodeRow[] = rows.slice(0, TREE_CHILDREN_MAX).flatMap((r) => {
    if (typeof r.seg !== "string") return [];
    const own = strOrNull(r.own);
    return [{
      segment: r.seg, path: `${prefix}${r.seg}`, url: own, count: num(r.n), hasChildren: num(r.deeper) === 1,
      title: own === null ? null : strOrNull((title.get(own) as Raw | undefined)?.title),
    }];
  });
  let more = 0;
  if (rows.length > TREE_CHILDREN_MAX) {
    const total = num((db.prepare(CHILD_COUNT_SQL(o.all)).get(lo, `${lo}\uffff`) as Raw).n);
    more = Math.max(0, total - TREE_CHILDREN_MAX);
  }
  return { nodes, more };
}

/** A page of the sitemap's rows ordered by url; `search` matches the address and the title literally. */
export function readSitemapRows(db: DatabaseSync, o: { all: boolean; offset: number; limit: number; search: string }): { rows: SitemapPage[]; total: number } {
  const term = o.search.trim();
  const like = term === "" ? "" : " AND (u.url LIKE ?1 ESCAPE '\\' OR u.title LIKE ?1 ESCAPE '\\')";
  const params: (string | number)[] = term === "" ? [] : [`%${escapeLike(term)}%`];
  const n = params.length;
  const total = num((db.prepare(`SELECT COUNT(*) AS n FROM urls u WHERE ${where(o.all)}${like}`).get(...params) as Raw).n);
  const rows = db.prepare(`${PAGES_SELECT} WHERE ${where(o.all)}${like} ORDER BY u.url LIMIT ?${n + 1} OFFSET ?${n + 2}`)
    .all(...params, o.limit, o.offset) as Raw[];
  return { rows: rows.flatMap((r) => { const p = toPage(r); return p === null ? [] : [p]; }), total };
}
