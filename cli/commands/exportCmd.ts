// `export <id> [--view] [--filter] [--search] [--format csv|json|jsonl] [-o file|-]`: every matching row of a view.
//
// BRIEF (replace the stub; keep this header up to date):
// - Args: ParsedCommand<"export">: `args.positionals.id`; flags `view` (default "internal"), `filter` (default "all"),
//   `search` (string | undefined), `format` ("csv" | "json" | "jsonl", default "csv"), `output` (default "-" = stdout).
//   Sort is the view's default sort (viewById(view).defaultSort, shared/crawl/views.ts), as the app's CSV export.
// - Open with `withCrawl(ctx, args.positionals.id, ({ record, db }) => ...)` (cli/crawlAccess.ts). Rows come from
//   `iterateRows(db, { view, filter, search: search ?? "", sort, dir })` (electron/features/crawl/crawlQuery.ts):
//   `{ header: string[] (column labels), rows: Iterable<Cell[]> }`, streamed, never all in memory.
// - Put this export logic in a function `exportRows(ctx, db, q, format, output): Promise<{ rows: number; file: string |
//   null }>` exported from this file, because `crawl --export` reuses it after a crawl ends (do not duplicate it).
// - csv: to a file `writeCsvFile(target, header, rows)` (electron/features/crawl/csvWrite.ts: temp file then rename;
//   it throws a plain "Could not save the CSV file..." message, which becomes INTERNAL: wrap it as
//   CliError("INTERNAL", message, "Check that the folder exists and is writable.")); to stdout
//   `writeCsv((chunk) => ctx.out.raw(chunk), header, rows)` (same module; ctx.out.raw awaits drain). Cells starting
//   with = + - @ tab CR are already neutralised by csvCell (csvCore.ts).
// - json: one JSON array of objects keyed by column id (viewById(view).columns, plus "urlId" is not available from
//   iterateRows: do not add it); written in chunks as it streams (`[`, rows joined by `,\n`, `]`), never one big string.
//   jsonl: one object per line. For files use the same atomic pattern as writeCsvFile (temp file with `wx`, then
//   rename; remove the temp file on failure): add a generic `writeTextFile(target, chunks: AsyncIterable<string> |
//   Iterable<string>)` beside writeCsvFile in csvWrite.ts only if the orchestrator agrees; otherwise keep the helper in
//   cli/output/ and reuse it for csv too.
// - Output path: resolve relative paths against ctx.io.cwd. The parent folder must exist (no mkdir -p).
// - Writing to stdout ("-") in json mode is the data itself: do NOT also print a JSON result document on stdout. In
//   that case print nothing else on stdout; ctx.out.info the count on stderr.
// - JSON result when writing to a file: `{ "crawlId", "view", "filter", "format", "file": <absolute path>, "rows": n }`.
//   Human result when writing to a file: `Exported <formatCount(n)> rows to <path>`.
// - Returns 0.
// - Tests: tests/cli/export.test.ts: csv to file (BOM, header, row count), json and jsonl parse, stdout capture,
//   filter not of the view (exit 2), a folder that does not exist (exit 1, no temp file left behind).
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function exportCmd(_ctx: Context, _args: ParsedCommand<"export">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
