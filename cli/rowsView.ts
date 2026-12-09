// What `rows`, `export` and `issues` share: turning the view flags into one query (with the view's default sort),
// hints for a filter or sort that is not of the view, whether a crawl is still being written, and the command line
// that lists the URLs of an issue.
import { readLock, CRAWL_LOCK } from "../electron/features/crawl/dataLock";
import { brand } from "../shared/brand";
import { COLUMNS } from "../shared/crawl/columns";
import type { Crawl } from "../shared/collections/crawls";
import type { ExportQuery } from "../shared/crawl/types";
import { filtersOfView, viewById, type ViewId } from "../shared/crawl/views";
import type { CommandFlags } from "./commandTable";
import type { Context } from "./context";
import { CliError, toCliError } from "./errors";

/** A view, a filter, a search and a sort: the query `rows` and `export` run (rows adds the page). */
export type ViewQuery = Omit<ExportQuery, "crawlId">;

type ViewFlags = Pick<CommandFlags<"rows">, "view" | "filter" | "search" | "sort" | "dir">;

/** The flags as a query. No `--sort`: the view's default sort and direction; `--sort` alone: ascending. */
export function resolveViewQuery(f: ViewFlags): ViewQuery {
  const def = viewById(f.view).defaultSort;
  const sort = f.sort ?? def.column;
  return { view: f.view, filter: f.filter, search: f.search ?? "", sort, dir: f.dir ?? (f.sort === undefined ? def.dir : "asc") };
}

/** The valid filters and sort columns of a view, for the hint of a USAGE error. */
export function viewHint(view: ViewId): string {
  const sorts = viewById(view).columns.map((c) => `${c} (${COLUMNS[c].label})`);
  return `Filters of the ${view} view: ${filtersOfView(view).join(", ")}. Sort columns: ${sorts.join(", ")}.`;
}

/** Runs `fn`; a "Invalid filter/sort for this view" from the query builder becomes a USAGE error listing what is valid. */
export function withViewHint<T>(view: ViewId, fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    const err = toCliError(e);
    throw err.code === "USAGE" && /for this view$/.test(err.message) ? new CliError("USAGE", err.message, viewHint(view)) : e;
  }
}

export const PARTIAL_NOTE = "This crawl is still running: the results are partial.";

/** True while the crawl is being written: its status says running or analysing, or a live crawl.lock names it. */
export function isPartial(ctx: Context, record: Crawl): boolean {
  if (record.status === "running" || record.status === "analysing") return true;
  return readLock(ctx.dataDir, CRAWL_LOCK)?.crawlId === record.id;
}

/** The first 8 characters of an id, as the commands print it (any unique prefix of 4 or more works as an argument). */
export const shortId = (id: string): string => id.slice(0, 8);

/** A word for a shell: bare when plain, else in single quotes. */
export const shellQuote = (s: string): string => (/^[\w./:@%+=,-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

/** `yelling-toad rows <id8> --view v --filter f`, with a search and sort when given: the URLs behind an issue or a page. */
export function rowsCommand(id: string, q: Partial<ViewQuery> & { view: ViewId }, extra = ""): string {
  const parts = [brand.packageName, "rows", shortId(id), "--view", q.view];
  if (q.filter && q.filter !== "all") parts.push("--filter", q.filter);
  if (q.search) parts.push("--search", shellQuote(q.search));
  if (q.sort) parts.push("--sort", q.sort, "--dir", q.dir ?? "asc");
  return `${parts.join(" ")}${extra}`;
}

/**
 * How many leading columns a table of `maxWidth` can show: columns are added while their widths (the longest of the
 * header and the cells, at most `cap`) and two-space gaps fit. At least one, so the address always shows.
 */
export function columnsThatFit(headers: readonly string[], cells: readonly (readonly string[])[], maxWidth: number, cap = 40): number {
  let used = 0;
  for (let c = 0; c < headers.length; c++) {
    const w = Math.min(cap, Math.max(...[headers[c]!, ...cells.map((r) => r[c] ?? "")].map((s) => [...s].length)));
    used += w + (c === 0 ? 0 : 2);
    if (used > maxWidth) return Math.max(1, c);
  }
  return headers.length;
}
