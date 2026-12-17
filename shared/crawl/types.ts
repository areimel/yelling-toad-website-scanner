// The crawl data shapes shared by the engine, main and the page. Pure: no electron, no React, no node imports.
import type { ColumnId } from "./columns";
import type { FetchTypes } from "./fetchTypes";
import type { FetchErrorKind, IndexReason, LinkTypeName, ResourceKind, UrlStateValue } from "./facts";
import type { IssueId } from "./issues";
import type { OutputSpec } from "./outputs";
import type { CrawlMode, CrawlStatus } from "./status";
import type { FilterId, ViewId } from "./views";

export { CRAWL_MODES, CRAWL_STATUSES, RESUMABLE } from "./status";
export type { CrawlMode, CrawlStatus } from "./status";
export * from "./facts";

/** One grid or CSV cell. Booleans are 0/1, missing values null. */
export type Cell = string | number | null;

export const SEVERITY_IDS = ["error", "warning", "notice"] as const;
export type Severity = (typeof SEVERITY_IDS)[number];

export const SORT_DIRS = ["asc", "desc"] as const;
export type SortDir = (typeof SORT_DIRS)[number];

/** The crawl settings as snapshotted into meta.config when a crawl starts; resume reads them back from there. */
export interface CrawlConfig {
  concurrency: number;      // parallel requests, 1..20
  delayMs: number;          // pause between requests per worker slot, 0..10000
  respectRobots: boolean;
  userAgent: string;
  maxUrls: number;          // 0 = no limit (counts internal URLs fetched)
  maxDepth: number;         // 0 = no limit; the start URL is depth 0
  checkExternal: boolean;   // check external links one hop (HEAD, then GET on 405/501)
  followNofollow: boolean;  // queue links marked nofollow
  subdomains: boolean;      // treat subdomains of the start host as internal
  timeoutMs: number;        // per request
  renderWaitMs: number;     // rendered mode: settle time after load
  fetchTypes: FetchTypes;   // which non-page files are fetched (shared/crawl/fetchTypes.ts)
  outputs: OutputSpec;      // what the crawl makes when it ends (shared/crawl/outputs.ts)
}

/** Counts the worker reports. `errors`: URLs that got no response or a 4xx/5xx. `issues`: issue rows. */
export interface CrawlCounters {
  crawled: number;          // URLs in state done or skipped
  queued: number;           // URLs still in state queued or fetching
  discovered: number;       // every URL row
  errors: number;
  issues: number;
}

/**
 * The `crawl:progress` payload and `crawl:active` result. `epoch` grows whenever committed data changes, so
 * a page holding rows with an older epoch knows to refetch. `elapsedMs` is crawling time across sessions.
 */
export interface CrawlProgress extends CrawlCounters {
  crawlId: string;
  status: CrawlStatus;
  elapsedMs: number;
  perSecond: number;        // URLs per second over the last few seconds, one decimal
  epoch: number;
}

export interface StartCrawlArgs { url: string; mode: CrawlMode }
export interface StartCrawlResult { crawlId: string }

/** A page of grid rows. The builder rejects a filter or sort that is not of the view. */
export interface RowsQuery {
  crawlId: string;
  view: ViewId;
  filter: FilterId;          // "all" for no filter
  search: string;            // substring of any text or URL column of the view, <= 200 chars, "" for none
  sort: ColumnId;
  dir: SortDir;
  offset: number;            // 0..1e9
  limit: number;             // 1..500
}

/** `rows[i]` has one cell per column of the view, in the view's order; `ids[i]` is its urls.id. */
export interface RowsPage {
  total: number;
  offset: number;
  ids: number[];
  rows: Cell[][];
  epoch: number;
}

export type ExportQuery = Omit<RowsQuery, "offset" | "limit">;
export interface ExportResult { saved: boolean; rows: number }

/** Key of Overview.filters: `${view}:${filter}` (see filterKey in views.ts). */
export type FilterKey = `${ViewId}:${FilterId}`;

export interface OverviewTotals {
  discovered: number;
  crawled: number;          // state done or skipped
  internal: number;         // internal URLs in state done
  external: number;         // external URLs in state done
  errors: number;           // issue rows of severity error
  warnings: number;
  notices: number;
}

/** Counts for the Issues panel, the tab counts and the filter dropdown. */
export interface Overview {
  issues: { id: IssueId; count: number }[];   // every issue with count > 0, in catalogue order
  views: Record<ViewId, number>;               // base rows per view (tab counts)
  filters: Partial<Record<FilterKey, number>>; // rows per view and filter; a missing key means 0
  totals: OverviewTotals;
}

/** One `urls` row in full, for the detail pane. Booleans are decoded; booleans the engine never set are null. */
export interface UrlDetail {
  id: number;
  url: string;
  host: string;
  internal: boolean;
  state: UrlStateValue;
  depth: number | null;
  foundFrom: number | null;          // urls.id of the page it was first found on
  foundFromUrl: string | null;
  status: number | null;
  statusText: string | null;
  error: FetchErrorKind | null;
  contentType: string | null;
  kind: ResourceKind | null;
  size: number | null;
  responseMs: number | null;
  redirectUrl: string | null;
  redirectTo: number | null;         // urls.id of the redirect target
  title: string | null;              // the first title; the count says how many there were
  titleLen: number | null;
  titleCount: number | null;
  metaDesc: string | null;
  descLen: number | null;
  descCount: number | null;
  h1: string | null;
  h1Len: number | null;
  h1Count: number | null;
  h2: string | null;
  h2Count: number | null;
  canonical: string | null;
  canonicalCount: number | null;
  metaRobots: string | null;         // tokens joined with ", "
  xRobots: string | null;            // tokens joined with ", "
  indexable: boolean | null;
  indexReason: IndexReason | null;
  wordCount: number | null;
  lang: string | null;
  inlinks: number;
  outlinks: number;
  extOutlinks: number;
  rendered: boolean;
  crawledAt: number | null;          // ms since the epoch; set when the row becomes done or skipped
  headers: [string, string][];
  issues: IssueId[];                 // in catalogue order
  /** Empty unless this URL redirects; else this URL first, then each hop, at most 20 entries (stops at a loop). */
  redirectChain: { url: string; status: number | null }[];
}

/** Which link types a links tab shows. "link" is hyperlinks only, the same rows urls.inlinks and urls.outlinks count. */
export const LINK_KINDS = ["link", "image", "resource"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export const LINK_KIND_TYPES: Record<LinkKind, readonly LinkTypeName[]> = {
  link: ["a"],
  image: ["img"],
  resource: ["css", "js", "iframe"],
};

export interface LinksQuery {
  crawlId: string;
  urlId: number;
  dir: "in" | "out";         // in: pages linking to urlId; out: what urlId links to
  kind: LinkKind;
  offset: number;
  limit: number;             // 1..500
}

/** One link, seen from `urlId`: the url and status are those of the other end. */
export interface LinkRow {
  urlId: number;
  url: string;
  status: number | null;
  internal: boolean;
  type: LinkTypeName;
  anchor: string | null;
  alt: string | null;
  nofollow: boolean;
  pos: number;               // order in the source page
}

export interface LinksPage { total: number; rows: LinkRow[] }
