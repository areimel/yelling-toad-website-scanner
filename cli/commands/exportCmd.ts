// `export <id> [--view] [--filter] [--search] [--format csv|json|jsonl] [-o file|-]`: every matching row of a view.
//
// Rows are streamed from iterateRows (never all in memory) in the view's default sort. csv goes through writeCsv
// (csvCore's formula guard applies to CSV only); json is one array of objects keyed by column id; jsonl is one object
// per line. `-o -` (the default) writes to stdout through ctx.out.raw and prints nothing else there (the count goes
// to stderr); a file is written to `<file>.<hex>.tmp` (exclusive create) and renamed over the target, for every
// format, and the temp file is removed on failure. csvWrite's writeFileAtomic does that for all three formats, so
// writeCsvFile is not used: it is csv-only and hides the reason a write failed. There is no --force: an explicitly
// named file is overwritten. A relative path is taken from ctx.io.cwd; the folder must exist.
//
// `exportRows` is also what `crawl --export` runs after a crawl ends.
// JSON result (a file): { crawlId, view, filter, format, file (absolute), rows, partial? }.
import { resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { iterateRows } from "../../electron/features/crawl/crawlQuery";
import { CHUNK_ROWS, writeCsv, writeFileAtomic, type CsvSink } from "../../electron/features/crawl/csvWrite";
import { plural } from "../output/plural";
import type { ColumnId } from "../../shared/crawl/columns";
import type { Cell } from "../../shared/crawl/types";
import { viewById } from "../../shared/crawl/views";
import type { ParsedCommand } from "../args";
import { withCrawl } from "../crawlAccess";
import type { Context } from "../context";
import { CliError } from "../errors";
import { PARTIAL_NOTE, isPartial, resolveViewQuery, withViewHint, type ViewQuery } from "../rowsView";

export type ExportFormat = "csv" | "json" | "jsonl";
export type { ViewQuery as ExportRowsQuery } from "../rowsView";

/** The rows as JSON text in chunks of 2000 rows: one array (`[`, rows joined by `,\n`, `]`), or one object per line. */
async function writeJson(write: CsvSink, ids: readonly ColumnId[], rows: Iterable<Cell[]>, lines: boolean): Promise<number> {
  let count = 0;
  let buf = lines ? "" : "[";
  let inBuf = 0;
  for (const row of rows) {
    const obj: Record<string, Cell> = {};
    ids.forEach((id, i) => { obj[id] = row[i] ?? null; });
    buf += lines ? `${JSON.stringify(obj)}\n` : `${count === 0 ? "\n" : ",\n"}${JSON.stringify(obj)}`;
    count++;
    if (++inBuf >= CHUNK_ROWS) {
      await write(buf);
      buf = "";
      inBuf = 0;
    }
  }
  await write(lines ? buf : `${buf}${count === 0 ? "" : "\n"}]\n`);
  return count;
}

/** What an aborted export throws (the signal passed to exportRows fired). */
export class ExportAborted extends Error {
  constructor() {
    super("Interrupted");
    this.name = "ExportAborted";
  }
}

/** `rows`, checking `signal` before each row; a fired signal throws ExportAborted (writeFileAtomic then removes its temp file). */
function* abortable<T>(rows: Iterable<T>, signal: AbortSignal | undefined): Generator<T> {
  if (signal === undefined) {
    yield* rows;
    return;
  }
  if (signal.aborted) throw new ExportAborted();
  for (const row of rows) {
    if (signal.aborted) throw new ExportAborted();
    yield row;
  }
}

/** A file system failure (ENOENT, EACCES, ...) as a CliError naming the file; anything else (a query error) as is. */
function fileError(e: unknown, target: string): unknown {
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code !== "string" || !/^E[A-Z]+$/.test(code)) return e;
  return new CliError("WRITE_FAILED", `Could not write ${target}: ${e instanceof Error ? e.message.replace(/^E\w+: /, "").replace(/, \w+ '.*$/, "") : code}`);
}

/**
 * Writes every row of the query to `output` (`-` is stdout, else a path from ctx.io.cwd) in `format`. Returns the
 * number of data rows and the absolute path (null for stdout). Throws USAGE (with the valid filters and sorts) for a
 * filter or sort that is not of the view, WRITE_FAILED when the file cannot be written, and ExportAborted once `signal`
 * fires (checked before each row; a file's temp copy is removed, stdout keeps what was written).
 */
export async function exportRows(
  ctx: Context, db: DatabaseSync, q: ViewQuery, format: ExportFormat, output: string, signal?: AbortSignal,
): Promise<{ rows: number; file: string | null }> {
  const { header, rows: all } = withViewHint(q.view, () => iterateRows(db, q));
  const rows = abortable(all, signal);
  const ids = viewById(q.view).columns;
  const body = (sink: CsvSink): Promise<number> =>
    format === "csv" ? writeCsv(sink, header, rows) : writeJson(sink, ids, rows, format === "jsonl");
  if (output === "-") return { rows: await body((chunk) => ctx.out.raw(chunk)), file: null };
  const file = resolve(ctx.io.cwd, output);
  return { rows: await writeFileAtomic(file, body).catch((e: unknown) => { throw fileError(e, file); }), file };
}

export async function exportCmd(ctx: Context, args: ParsedCommand<"export">): Promise<number> {
  const f = args.flags;
  const q = resolveViewQuery({ ...f, sort: undefined, dir: undefined });
  return withCrawl(ctx, args.positionals.id, async ({ record, db }) => {
    const partial = isPartial(ctx, record);
    if (partial) ctx.out.info(PARTIAL_NOTE);
    const r = await exportRows(ctx, db, q, f.format, f.output);
    const count = plural(r.rows, "row");
    if (r.file === null) {
      ctx.out.info(`Exported ${count} to stdout`);
      return 0;
    }
    const json = { crawlId: record.id, view: q.view, filter: q.filter, format: f.format, file: r.file, rows: r.rows, ...(partial ? { partial: true } : {}) };
    ctx.out.result(json, () => `Exported ${count} to ${r.file}`);
    return 0;
  });
}
