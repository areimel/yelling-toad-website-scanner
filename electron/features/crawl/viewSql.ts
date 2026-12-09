// The only place SQL fragments for the shared column, predicate and view ids live. Every fragment is a constant
// on the alias `u` (the urls table); nothing from the page is ever concatenated into SQL. Pure: no electron.
import { COLUMNS, type ColumnId } from "../../../shared/crawl/columns";
import { VIEWS, type PredicateId, type ViewDef, type ViewId } from "../../../shared/crawl/views";

/** The SQL expression of each grid column, on the alias `u`. */
export const COLUMN_SQL: Record<ColumnId, string> = {
  address: "u.url",
  status: "u.status",
  statusText: "u.status_text",
  contentType: "u.content_type",
  kind: "u.kind",
  indexable: "u.indexable",
  indexReason: "u.index_reason",
  title: "u.title",
  titleLen: "u.title_len",
  titleCount: "u.title_count",
  metaDesc: "u.meta_desc",
  descLen: "u.desc_len",
  descCount: "u.desc_count",
  h1: "u.h1",
  h1Len: "u.h1_len",
  h1Count: "u.h1_count",
  h2: "u.h2",
  h2Count: "u.h2_count",
  canonical: "u.canonical",
  canonicalCount: "u.canonical_count",
  metaRobots: "u.meta_robots",
  xRobots: "u.x_robots",
  wordCount: "u.word_count",
  size: "u.size",
  responseMs: "u.response_ms",
  depth: "u.depth",
  inlinks: "u.inlinks",
  outlinks: "u.outlinks",
  extOutlinks: "u.ext_outlinks",
  redirectUrl: "u.redirect_url",
  lang: "u.lang",
  rendered: "u.rendered",
  error: "u.error",
  crawledAt: "u.crawled_at",
};

/** WHERE fragments of the predicates, on the alias `u`. States: 2 done, 3 skipped (blocked by robots.txt). */
export const PREDICATE_SQL: Record<PredicateId, string> = {
  all: "1 = 1",
  html: "u.kind = 'html'",
  js: "u.kind = 'js'",
  css: "u.kind = 'css'",
  image: "u.kind = 'image'",
  pdf: "u.kind = 'pdf'",
  other: "u.kind = 'other'",
  "2xx": "u.status BETWEEN 200 AND 299",
  "3xx": "u.status BETWEEN 300 AND 399",
  "4xx": "u.status BETWEEN 400 AND 499",
  "5xx": "u.status BETWEEN 500 AND 599",
  blocked: "u.state = 3 AND u.index_reason = 'blocked_robots'",
  unreachable: "u.state = 2 AND u.status IS NULL",
};

/** The WHERE of a view's base rows, built from `view.base` (booleans and small integers only). */
export function baseWhere(view: ViewDef): string {
  const { internal, states, kind, ok } = view.base;
  const parts: string[] = [];
  if (internal !== null) parts.push(`u.internal = ${internal ? 1 : 0}`);
  parts.push(`u.state IN (${states.map((s) => Math.trunc(s)).join(", ")})`);
  if (kind !== null) parts.push(PREDICATE_SQL[kind]);
  if (ok) parts.push(PREDICATE_SQL["2xx"]);
  return parts.join(" AND ");
}

/** The columns a search term is matched against: every text or url column of the view (the address always). */
export const SEARCH_COLUMNS = Object.fromEntries(
  VIEWS.map((v) => [v.id, v.columns.filter((c) => COLUMNS[c].type === "text" || COLUMNS[c].type === "url")]),
) as Record<ViewId, ColumnId[]>;
