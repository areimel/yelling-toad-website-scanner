// Pure logic of the crawler workspace: the table query, the top bar's buttons, the progress numbers and the filter list.
import type { ColumnId } from "../../../shared/crawl/columns";
import type { Crawl } from "../../../shared/collections/crawls";
import type { CrawlCounters, CrawlProgress, CrawlStatus, ExportQuery, Overview, RowsQuery, SortDir } from "../../../shared/crawl/types";
import { filterKey, filtersOfView, filterLabel, viewById, type FilterId, type ViewId } from "../../../shared/crawl/views";
import { formatCount, formatTime } from "../../utils/format";

// ---- The table query ---------------------------------------------------------------------------------------------

/**
 * The selected row: the url id is the truth (it drives the detail pane); the index is only where the highlight sits,
 * and is null when the row is no longer among the loaded rows.
 */
export interface Selection { index: number | null; id: number }

/** Where the table is looking. */
export interface QueryState {
  view: ViewId;
  filter: FilterId;
  search: string;
  sort: ColumnId;
  dir: SortDir;
  selected: Selection | null;
}

export type QueryAction =
  | { type: "view"; view: ViewId }
  | { type: "filter"; filter: FilterId }
  | { type: "search"; search: string }
  | { type: "sort"; column: ColumnId }
  | { type: "pick"; view: ViewId; filter: FilterId }
  | { type: "select"; index: number; id: number }
  | { type: "deselect" }
  | { type: "reconcile"; selected: Selection | null };

export const SEARCH_MAX = 200;

/** A view with its default filter, sort and no search or selection. */
export function viewState(view: ViewId): QueryState {
  const { column, dir } = viewById(view).defaultSort;
  return { view, filter: "all", search: "", sort: column, dir, selected: null };
}

export const initialQuery = (): QueryState => viewState("internal");

/** What an issue (or a cleared issue) in the Issues panel does: show that view with that filter. */
export function pickIssue(state: QueryState, view: ViewId, filter: FilterId): QueryState {
  const next = viewState(view);
  // Same view: keep the sort the user chose; the filter changes and the old selection no longer applies.
  return view === state.view ? { ...state, filter, search: "", selected: null } : { ...next, filter };
}

export function queryReducer(state: QueryState, action: QueryAction): QueryState {
  switch (action.type) {
    case "view": return action.view === state.view ? state : viewState(action.view);
    case "filter": return action.filter === state.filter ? state : { ...state, filter: action.filter, selected: null };
    case "search": {
      const search = action.search.slice(0, SEARCH_MAX);
      return search === state.search ? state : { ...state, search, selected: null };
    }
    case "sort": {
      const dir: SortDir = action.column === state.sort ? (state.dir === "asc" ? "desc" : "asc") : "asc";
      return { ...state, sort: action.column, dir, selected: null };
    }
    case "pick": return pickIssue(state, action.view, action.filter);
    case "select": return { ...state, selected: { index: action.index, id: action.id } };
    case "deselect": return state.selected ? { ...state, selected: null } : state;
    case "reconcile": return { ...state, selected: action.selected };
  }
}

/**
 * Keeps the highlight on the selected url while rows reorder or arrive. If the row at the stored index is still that
 * id, nothing changes (same object back). If it is another id, the id is looked for among the loaded rows and the
 * highlight moves there; if it is not there the highlight is dropped but the selection (and so the detail) stays.
 * A row that is not loaded yet is not judged.
 */
export function reconcileSelection(sel: Selection | null, idAt: (i: number) => number | undefined, total: number): Selection | null {
  if (!sel) return sel;
  if (sel.index !== null) {
    const here = idAt(sel.index);
    if (here === sel.id || (here === undefined && sel.index < total)) return sel;
  }
  for (let i = 0; i < total; i++) if (idAt(i) === sel.id) return i === sel.index ? sel : { index: i, id: sel.id };
  // Not among the loaded rows: the detail stays, the highlight goes.
  return sel.index === null ? sel : { index: null, id: sel.id };
}

/** The query minus the page: what the CSV export takes. */
export function exportQuery(crawlId: string, s: QueryState): ExportQuery {
  return { crawlId, view: s.view, filter: s.filter, search: s.search.trim(), sort: s.sort, dir: s.dir };
}

export function rowsQuery(crawlId: string, s: QueryState, offset: number, limit: number): RowsQuery {
  return { ...exportQuery(crawlId, s), offset, limit };
}

/** Changes whenever the rows would be a different list (not when only the selection moves). */
export function queryKey(crawlId: string, s: QueryState): string {
  return JSON.stringify([crawlId, s.view, s.filter, s.search.trim(), s.sort, s.dir]);
}

// ---- Filters and counts ------------------------------------------------------------------------------------------

/** The filter dropdown of a view: predicates, then its issues, each with its count when the overview is in. */
export function filterOptions(view: ViewId, overview: Overview | null): { value: FilterId; label: string }[] {
  return filtersOfView(view).map((f) => {
    const n = overview ? overview.filters[filterKey(view, f)] ?? 0 : null;
    return { value: f, label: n === null ? filterLabel(f) : `${filterLabel(f)} (${formatCount(n)})` };
  });
}

/** "1,204 of 5,310" when the table is narrowed, else just "5,310". */
export function countSummary(shown: number, base: number | null): string {
  const a = formatCount(shown);
  if (base === null || base === shown || shown > base) return a;
  return `${a} of ${formatCount(base)}`;
}

/** The title block's count. */
export const titleCount = (urls: number): string => `${formatCount(urls)} ${urls === 1 ? "URL" : "URLs"}`;

// ---- Status and the top bar --------------------------------------------------------------------------------------

export const isLive = (s: CrawlStatus): boolean => s === "running" || s === "analysing";

export type CrawlActionId = "pause" | "resume" | "stop";
export interface ActionPlan {
  /** True when the address field and Start button show (no crawl, or a finished one): a new crawl can begin. */
  form: boolean;
  actions: { id: CrawlActionId; enabled: boolean }[];
}

/**
 * Buttons for the crawl on screen. `isActive`: some crawl is running or analysing in main right now. Only one can
 * run, so Resume (and Start) wait while another is active. Analysis cannot be interrupted, so it has no buttons.
 */
export function actionsFor(status: CrawlStatus | null, isActive: boolean): ActionPlan {
  switch (status) {
    case "running": return { form: false, actions: [{ id: "pause", enabled: true }, { id: "stop", enabled: true }] };
    case "analysing": return { form: false, actions: [] };
    case "paused":
    case "interrupted":
      return { form: false, actions: [{ id: "resume", enabled: !isActive }, { id: "stop", enabled: !isActive }] };
    default: return { form: true, actions: [] };
  }
}

export const ACTION_LABEL: Record<CrawlActionId, string> = { pause: "Pause", resume: "Resume", stop: "Stop" };

/** Everything the top bar and title block need to know about the crawl on screen, from the live progress or the record. */
export interface CrawlSummary {
  id: string;
  startUrl: string;
  mode: Crawl["mode"];
  status: CrawlStatus;
  /** Null for a crawl that is not running this session: the record keeps only the URL and issue totals. */
  counters: CrawlCounters | null;
  urls: number;
  issues: number;
  elapsedMs: number | null;
  perSecond: number | null;
}

/** Live progress wins over the record (it is newer). Null when neither is known yet. */
export function summarise(id: string | null, record: Crawl | null, progress: CrawlProgress | null): CrawlSummary | null {
  if (!id || (!record && !progress)) return null;
  const p = progress && progress.crawlId === id ? progress : null;
  if (p) {
    return {
      id, startUrl: record?.startUrl ?? "", mode: record?.mode ?? "raw", status: p.status, counters: p,
      urls: p.crawled, issues: p.issues, elapsedMs: p.elapsedMs, perSecond: isLive(p.status) ? p.perSecond : null,
    };
  }
  return record
    ? { id, startUrl: record.startUrl, mode: record.mode, status: record.status, counters: null, urls: record.urlCount, issues: record.issueCount, elapsedMs: null, perSecond: null }
    : null;
}

export interface Stat { key: string; label: string; value: string; tone?: "danger" }

/** The progress numbers, in order. Numbers a crawl did not report are left out rather than shown as zero. */
export function statsFor(s: CrawlSummary): Stat[] {
  const out: Stat[] = [{ key: "crawled", label: "Crawled", value: formatCount(s.urls) }];
  if (s.counters) {
    out.push({ key: "queued", label: "Queued", value: formatCount(s.counters.queued) });
    out.push({ key: "errors", label: "Errors", value: formatCount(s.counters.errors), tone: s.counters.errors > 0 ? "danger" : undefined });
  }
  out.push({ key: "issues", label: "Issues", value: formatCount(s.issues) });
  if (s.perSecond !== null) out.push({ key: "rate", label: "Per second", value: s.perSecond.toFixed(1) });
  if (s.elapsedMs !== null) out.push({ key: "elapsed", label: "Elapsed", value: formatTime(s.elapsedMs / 1000) });
  return out;
}
