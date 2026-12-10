// The views: one table drives the tabs, the grid columns, the filter dropdown, the row SQL (viewSql.ts) and the
// CSV export. A view is a set of base rows (`base`), its columns, a default sort and its predicates; its issues
// (issues.ts, `view`) are filters too. No SQL here: `base` is declarative and viewSql.ts turns it into a WHERE.
import type { ColumnId } from "./columns";
import { ISSUES, ISSUE_BY_ID, ISSUE_IDS, type IssueDef, type IssueId } from "./issues";
import { URL_STATE, type FilterKey, type ResourceKind, type SortDir, type UrlStateValue } from "./types";

export const VIEW_IDS = [
  "internal", "external", "response", "url", "titles", "descriptions", "headings", "canonicals", "directives", "images",
] as const;
export type ViewId = (typeof VIEW_IDS)[number];

/**
 * Filters every view may list before its issues. Ids never clash with issue ids. Kind predicates (html .. other)
 * match urls.kind; status predicates match the status class; `blocked` is state skipped with index_reason
 * blocked_robots; `unreachable` is no status (a fetch error).
 */
export const PREDICATE_IDS = [
  "all", "html", "js", "css", "image", "pdf", "other", "2xx", "3xx", "4xx", "5xx", "blocked", "unreachable",
] as const;
export type PredicateId = (typeof PREDICATE_IDS)[number];

export const PREDICATES: Record<PredicateId, { label: string }> = {
  all: { label: "All" },
  html: { label: "HTML" },
  js: { label: "JavaScript" },
  css: { label: "CSS" },
  image: { label: "Images" },
  pdf: { label: "PDF" },
  other: { label: "Other" },
  "2xx": { label: "Success (2xx)" },
  "3xx": { label: "Redirection (3xx)" },
  "4xx": { label: "Client error (4xx)" },
  "5xx": { label: "Server error (5xx)" },
  blocked: { label: "Blocked" },
  unreachable: { label: "No response" },
};

export type FilterId = PredicateId | IssueId;
export const FILTER_IDS: readonly FilterId[] = [...PREDICATE_IDS, ...ISSUE_IDS];

/** Base rows of a view. */
export interface ViewBase {
  internal: boolean | null;              // null: internal and external
  states: readonly UrlStateValue[];
  kind: ResourceKind | null;             // null: any kind
  ok: boolean;                           // only status 200..299
}

export interface ViewDef {
  id: ViewId;
  label: string;                         // tab label
  base: ViewBase;
  columns: readonly ColumnId[];          // address first
  defaultSort: { column: ColumnId; dir: SortDir };
  predicates: readonly PredicateId[];    // "all" first
}

const DONE = [URL_STATE.done] as const;
const INTERNAL: ViewBase = { internal: true, states: DONE, kind: null, ok: false };
const PAGES: ViewBase = { internal: true, states: DONE, kind: "html", ok: true };

export const VIEWS: readonly ViewDef[] = [
  {
    id: "internal", label: "Internal", base: INTERNAL,
    columns: ["address", "contentType", "status", "statusText", "indexable", "indexReason", "title", "titleLen", "metaDesc",
      "descLen", "h1", "h1Count", "canonical", "metaRobots", "wordCount", "size", "responseMs", "depth", "inlinks", "outlinks",
      "extOutlinks", "rendered", "crawledAt"],
    defaultSort: { column: "crawledAt", dir: "asc" },
    predicates: ["all", "html", "js", "css", "image", "pdf", "other"],
  },
  {
    id: "external", label: "External", base: { internal: false, states: DONE, kind: null, ok: false },
    columns: ["address", "status", "statusText", "contentType", "error", "size", "responseMs", "inlinks", "crawledAt"],
    defaultSort: { column: "crawledAt", dir: "asc" },
    predicates: ["all", "2xx", "3xx", "4xx", "5xx", "unreachable"],
  },
  {
    id: "response", label: "Response codes",
    base: { internal: null, states: [URL_STATE.done, URL_STATE.skipped], kind: null, ok: false },
    columns: ["address", "status", "statusText", "indexable", "indexReason", "contentType", "redirectUrl", "error",
      "responseMs", "depth", "inlinks", "crawledAt"],
    defaultSort: { column: "crawledAt", dir: "asc" },
    predicates: ["all", "2xx", "3xx", "4xx", "5xx", "blocked", "unreachable"],
  },
  {
    id: "url", label: "URL", base: INTERNAL,
    columns: ["address", "status", "contentType", "indexable", "indexReason", "canonical", "depth", "inlinks"],
    defaultSort: { column: "address", dir: "asc" },
    predicates: ["all"],
  },
  {
    id: "titles", label: "Page titles", base: PAGES,
    columns: ["address", "title", "titleLen", "titleCount", "indexable", "indexReason", "h1"],
    defaultSort: { column: "title", dir: "asc" },
    predicates: ["all"],
  },
  {
    id: "descriptions", label: "Meta description", base: PAGES,
    columns: ["address", "metaDesc", "descLen", "descCount", "indexable", "indexReason", "title"],
    defaultSort: { column: "metaDesc", dir: "asc" },
    predicates: ["all"],
  },
  {
    id: "headings", label: "Headings", base: PAGES,
    columns: ["address", "h1", "h1Len", "h1Count", "h2", "h2Count", "indexable", "title"],
    defaultSort: { column: "h1", dir: "asc" },
    predicates: ["all"],
  },
  {
    id: "canonicals", label: "Canonicals", base: PAGES,
    columns: ["address", "canonical", "canonicalCount", "indexable", "indexReason", "metaRobots"],
    defaultSort: { column: "address", dir: "asc" },
    predicates: ["all"],
  },
  {
    id: "directives", label: "Directives", base: PAGES,
    columns: ["address", "metaRobots", "xRobots", "indexable", "indexReason", "canonical"],
    defaultSort: { column: "address", dir: "asc" },
    predicates: ["all"],
  },
  {
    id: "images", label: "Images", base: { internal: null, states: [URL_STATE.done, URL_STATE.skipped], kind: "image", ok: false },
    columns: ["address", "status", "contentType", "size", "responseMs", "inlinks"],
    defaultSort: { column: "size", dir: "desc" },
    predicates: ["all"],
  },
];

const VIEW_BY_ID = Object.fromEntries(VIEWS.map((v) => [v.id, v])) as Record<ViewId, ViewDef>;

export const isViewId = (x: unknown): x is ViewId => typeof x === "string" && Object.hasOwn(VIEW_BY_ID, x);

export function viewById(id: ViewId): ViewDef {
  return VIEW_BY_ID[id];
}

/** That view's issues, in catalogue order. */
export function issuesOfView(viewId: ViewId): readonly IssueDef[] {
  return ISSUES.filter((i) => i.view === viewId);
}

/** The filter dropdown of a view: its predicates, then its issues. */
export function filtersOfView(viewId: ViewId): FilterId[] {
  return [...viewById(viewId).predicates, ...issuesOfView(viewId).map((i) => i.id)];
}

export function isFilterOfView(viewId: ViewId, filterId: string): filterId is FilterId {
  return (filtersOfView(viewId) as readonly string[]).includes(filterId);
}

export function isColumnOfView(viewId: ViewId, columnId: string): columnId is ColumnId {
  return (viewById(viewId).columns as readonly string[]).includes(columnId);
}

export const isPredicateId = (x: unknown): x is PredicateId => typeof x === "string" && Object.hasOwn(PREDICATES, x);

/** A predicate's or an issue's label. */
export function filterLabel(filterId: FilterId): string {
  return isPredicateId(filterId) ? PREDICATES[filterId].label : ISSUE_BY_ID[filterId].label;
}

/** The Overview.filters key of a view's filter. */
export function filterKey(viewId: ViewId, filterId: FilterId): FilterKey {
  return `${viewId}:${filterId}`;
}
