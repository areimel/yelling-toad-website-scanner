// Reads a crawl database for the grid, the CSV export and the Issues panel. Every statement is built from the
// constants in viewSql.ts; the page's values (filter, sort, search, paging) only ever go in as parameters or are
// checked against the view first. Takes a DatabaseSync, never imports electron.
import type { DatabaseSync } from "node:sqlite";
import { COLUMNS, type ColumnId } from "../../../shared/crawl/columns";
import { ISSUE_BY_ID, ISSUE_IDS, isIssueId, type IssueId } from "../../../shared/crawl/issues";
import {
  SEVERITY_IDS, SORT_DIRS, URL_STATE, type Cell, type ExportQuery, type FilterKey, type Overview, type OverviewTotals,
  type RowsPage, type RowsQuery,
} from "../../../shared/crawl/types";
import {
  VIEWS, filterKey, filtersOfView, isColumnOfView, isFilterOfView, isPredicateId, isViewId, issuesOfView, viewById,
  type ViewId,
} from "../../../shared/crawl/views";
import { COLUMN_SQL, NOT_NULL_COLUMNS, PREDICATE_SQL, SEARCH_COLUMNS, baseWhere, cellSql } from "./viewSql";

type Param = string | number;
type RowsArgs = Omit<RowsQuery, "crawlId">;
type ExportArgs = Omit<ExportQuery, "crawlId">;

/** Statements built for one query: the rows (with LIMIT/OFFSET) and the count, each with its parameters. */
export interface RowsSql { sql: string; countSql: string; params: Param[]; countParams: Param[] }

const ISSUE_EXISTS = "EXISTS (SELECT 1 FROM issues i WHERE i.issue = ? AND i.url_id = u.id)";

/** Escapes % _ and \ so a search term matches literally under `LIKE ? ESCAPE '\'`. */
export const escapeLike = (term: string): string => term.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Text sorts ignore case; NULLs come last in both directions; the id breaks ties. NOT NULL columns skip the IS NULL
 * term. crawled_at is not monotonic with id (the queue is breadth first), so the default sort keeps its full ORDER BY.
 */
function orderBy(column: ColumnId, dir: "asc" | "desc"): string {
  const t = COLUMNS[column].type;
  const expr = t === "text" || t === "url" || t === "enum" ? `${COLUMN_SQL[column]} COLLATE NOCASE` : COLUMN_SQL[column];
  const nulls = NOT_NULL_COLUMNS.has(column) ? "" : `${COLUMN_SQL[column]} IS NULL, `;
  return `ORDER BY ${nulls}${expr} ${dir === "desc" ? "DESC" : "ASC"}, u.id ASC`;
}

/** WHERE and its parameters for a view, a filter and a search; throws for a filter, sort or view that does not fit. */
function whereOf(q: ExportArgs): { where: string; params: Param[] } {
  if (!isViewId(q.view)) throw new Error("Invalid view");
  if (!isFilterOfView(q.view, q.filter)) throw new Error("Invalid filter for this view");
  if (!isColumnOfView(q.view, q.sort)) throw new Error("Invalid sort for this view");
  if (!(SORT_DIRS as readonly string[]).includes(q.dir)) throw new Error("Invalid sort direction");
  const parts = [baseWhere(viewById(q.view))];
  const params: Param[] = [];
  if (isPredicateId(q.filter)) {
    if (q.filter !== "all") parts.push(PREDICATE_SQL[q.filter]);
  } else {
    parts.push(ISSUE_EXISTS);
    params.push(q.filter);
  }
  const term = typeof q.search === "string" ? q.search.slice(0, 200) : "";
  if (term !== "") {
    const likes = SEARCH_COLUMNS[q.view].map((c) => `${COLUMN_SQL[c]} LIKE ? ESCAPE '\\'`);
    parts.push(`(${likes.join(" OR ")})`);
    for (let n = 0; n < likes.length; n++) params.push(`%${escapeLike(term)}%`);
  }
  return { where: parts.join(" AND "), params };
}

const selectList = (view: ViewId): string =>
  ["u.id AS id", ...viewById(view).columns.map((c, n) => `${cellSql(c)} AS c${n}`)].join(", ");

/** The SQL of one grid page and of its total. Throws "Invalid filter for this view" / "Invalid sort for this view". */
export function buildRowsSql(q: RowsArgs): RowsSql {
  const { where, params } = whereOf(q);
  const limit = Math.min(500, Math.max(1, Math.trunc(q.limit)));
  const offset = Math.max(0, Math.trunc(q.offset));
  return {
    sql: `SELECT ${selectList(q.view)} FROM urls u WHERE ${where} ${orderBy(q.sort, q.dir)} LIMIT ? OFFSET ?`,
    countSql: `SELECT COUNT(*) AS n FROM urls u WHERE ${where}`,
    params: [...params, limit, offset],
    countParams: params,
  };
}

type Raw = Record<string, unknown>;
const cellsOf = (view: ViewId, row: Raw): Cell[] =>
  viewById(view).columns.map((_, n) => {
    const v = row[`c${n}`];
    return v === null || v === undefined ? null : typeof v === "bigint" ? Number(v) : (v as Cell);
  });

// Cost note: every page runs the WHERE twice (rows, then COUNT). A skip-the-count option would need a field on the
// crawl:rows contract (RowsQuery has none and RowsPage.total is always read), so it is not offered here.
/** One page of rows (cells in the view's column order, `ids` the urls.id of each), with the total. */
export function queryRows(db: DatabaseSync, q: RowsArgs, epoch: number): RowsPage {
  const b = buildRowsSql(q);
  const raw = db.prepare(b.sql).all(...b.params) as Raw[];
  const total = (db.prepare(b.countSql).get(...b.countParams) as { n: number }).n;
  return { total, offset: Math.max(0, Math.trunc(q.offset)), ids: raw.map((r) => r.id as number), rows: raw.map((r) => cellsOf(q.view, r)), epoch };
}

/** Every row of a view and filter for the CSV export, streamed (not paged); the header is the column labels. */
export function iterateRows(db: DatabaseSync, q: ExportArgs): { header: string[]; rows: Iterable<Cell[]> } {
  const { where, params } = whereOf(q);
  const sql = `SELECT ${selectList(q.view)} FROM urls u WHERE ${where} ${orderBy(q.sort, q.dir)}`;
  const stmt = db.prepare(sql);
  return {
    header: viewById(q.view).columns.map((c) => COLUMNS[c].label),
    rows: (function* () {
      for (const r of stmt.iterate(...params) as Iterable<Raw>) yield cellsOf(q.view, r);
    })(),
  };
}

const n = (v: unknown): number => (typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : 0);

/**
 * Everything the Issues panel, the tab counts and the filter dropdowns need. Zero-count issues are omitted
 * (as the contract says) and so are zero-count filter keys. Runs 4 statements: issue counts, url totals, one scan of urls
 * with a SUM per view and per predicate, and one grouped join of issues to urls with a SUM per view that has issues.
 */
export function queryOverview(db: DatabaseSync): Overview {
  const counts = new Map<IssueId, number>();
  for (const r of db.prepare("SELECT issue, COUNT(*) AS n FROM issues GROUP BY issue").all() as Raw[]) {
    if (isIssueId(r.issue)) counts.set(r.issue, n(r.n));
  }
  const issues = ISSUE_IDS.filter((id) => (counts.get(id) ?? 0) > 0).map((id) => ({ id, count: counts.get(id) ?? 0 }));
  const bySeverity = Object.fromEntries(SEVERITY_IDS.map((s) => [s, 0])) as Record<(typeof SEVERITY_IDS)[number], number>;
  for (const i of issues) bySeverity[ISSUE_BY_ID[i.id].severity] += i.count;

  const t = db.prepare(
    `SELECT COUNT(*) AS discovered,
       COALESCE(SUM(state IN (${URL_STATE.done}, ${URL_STATE.skipped})), 0) AS crawled,
       COALESCE(SUM(internal = 1 AND state = ${URL_STATE.done}), 0) AS internal,
       COALESCE(SUM(internal = 0 AND state = ${URL_STATE.done}), 0) AS external FROM urls`,
  ).get() as Raw;
  const totals: OverviewTotals = {
    discovered: n(t.discovered), crawled: n(t.crawled), internal: n(t.internal), external: n(t.external),
    errors: bySeverity.error, warnings: bySeverity.warning, notices: bySeverity.notice,
  };

  // One pass over urls for every view's total and predicate counts, and one pass over issues for every view's issue
  // counts: the same numbers as a statement per view, without scanning urls once per view (review H2).
  const views = {} as Record<ViewId, number>;
  const filters: Partial<Record<FilterKey, number>> = {};
  const when = (expr: string): string => `COALESCE(SUM(CASE WHEN ${expr} THEN 1 ELSE 0 END), 0)`;
  const cols: string[] = [];
  VIEWS.forEach((view, v) => {
    const base = baseWhere(view);
    cols.push(`${when(`(${base})`)} AS v${v}`);
    view.predicates.forEach((p, k) => cols.push(`${when(`(${base}) AND (${PREDICATE_SQL[p]})`)} AS v${v}p${k}`));
  });
  const row = db.prepare(`SELECT ${cols.join(", ")} FROM urls u`).get() as Raw;
  VIEWS.forEach((view, v) => {
    views[view.id] = n(row[`v${v}`]);
    view.predicates.forEach((p, k) => { const c = n(row[`v${v}p${k}`]); if (c > 0) filters[filterKey(view.id, p)] = c; });
  });

  const withIssues = VIEWS.filter((view) => issuesOfView(view.id).length > 0);
  const sums = withIssues.map((view, v) => `${when(`(${baseWhere(view)})`)} AS v${v}`);
  const found = db.prepare(`SELECT i.issue AS issue, ${sums.join(", ")} FROM issues i JOIN urls u ON u.id = i.url_id GROUP BY i.issue`).all() as Raw[];
  for (const f of found) {
    if (!isIssueId(f.issue)) continue;
    withIssues.forEach((view, v) => {
      const c = n(f[`v${v}`]);
      if (c > 0 && (filtersOfView(view.id) as readonly string[]).includes(f.issue as string)) filters[filterKey(view.id, f.issue as IssueId)] = c;
    });
  }
  return { issues, views, filters, totals };
}
