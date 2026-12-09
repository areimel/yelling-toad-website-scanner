// `rows <id> [--view] [--filter] [--search] [--sort] [--dir] [--offset] [--limit]`: one page of a view's rows.
//
// BRIEF (replace the stub; keep this header up to date):
// - Args: ParsedCommand<"rows">: `args.positionals.id`; flags `view` (ViewId, default "internal"), `filter` (FilterId,
//   default "all"), `search` (string | undefined), `sort` (ColumnId | undefined), `dir` ("asc" | "desc" | undefined),
//   `offset` (0..1e9, default 0), `limit` (1..500, default 50). The table already checked choices and ranges.
// - Defaults that depend on the view: sort = viewById(view).defaultSort.column and dir = its .dir when --sort is not
//   given; with --sort and no --dir, dir = "asc" (shared/crawl/views.ts).
// - A filter or sort that is valid but not of the view throws "Invalid filter for this view" / "Invalid sort for this
//   view" from crawlQuery; let it propagate (toCliError makes it USAGE with a hint to `schema`).
// - Open with `withCrawl(ctx, args.positionals.id, ({ db }) => ...)` (cli/crawlAccess.ts). Query with
//   `queryRows(db, { view, filter, search: search ?? "", sort, dir, offset, limit }, 0)` from
//   electron/features/crawl/crawlQuery.ts (cells come back in viewById(view).columns order, text clipped to 4000).
// - JSON result: `{ "crawlId", "view", "filter", "search", "sort", "dir", "offset", "limit", "total",
//   "columns": [ { id, label, type } ], "rows": [ { "urlId": n, "<columnId>": value, ... } ] }` (values raw as
//   queried: numbers, strings, null; labels and types from COLUMNS in shared/crawl/columns.ts).
// - Human result: renderTable (cli/output/table.ts) with the column labels as headers and `align` from
//   COLUMNS[c].align; each cell through formatCell (renderer/apps/crawler/cellFormat.ts today: the orchestrator moves
//   it to shared/ so the CLI can import it; never copy it) with the crawl's origin (originOf(record.startUrl)), so
//   internal addresses show as paths; status cells coloured by tone (error red, redirect cyan). `maxWidth:
//   ctx.io.stdout.columns`. Then a dim line `Rows <offset+1>-<offset+n> of <total>` and, when more remain,
//   `Next page: yelling-toad rows <id8> ... --offset <offset+limit>`. No rows: ctx.out.info("No rows match.").
// - Crawled text is hostile: in human mode pass every cell through safeText (cli/output/safeText.ts) so a page title
//   cannot move the cursor or recolour the terminal. JSON.stringify already escapes them in json mode.
// - Returns 0.
// - Tests: tests/cli/rows.test.ts over a temp crawl file (tests/crawl/queryDb.ts sampleCrawlDb's rows): defaults,
//   filter by issue, search, paging, a filter not of the view (exit 2), a control character in a title.
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function rows(_ctx: Context, _args: ParsedCommand<"rows">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
