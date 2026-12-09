// `rows <id> [--view] [--filter] [--search] [--sort] [--dir] [--offset] [--limit]`: one page of a view's rows.
//
// The query is queryRows (crawlQuery.ts) over a read-only connection; sort and direction default to the view's
// default sort (rowsView.ts). A filter or sort that is not of the view is USAGE (exit 2) with a hint listing the valid
// ones. A crawl still being written is read as it is: results are partial (a note on stderr, `partial: true` in JSON).
// JSON result: { crawlId, view, filter, search, sort, dir, offset, limit, total, columns: [{id, label, type}],
// rows: [{id (the url id), <column id>: raw value (number, string or null)}], partial? }.
// Human: a table of the columns' labels, each cell drawn by formatCell and fitted to the terminal width (stdout's
// columns, else 100; renderTable turns every control character of crawled text into a space), then
// `Rows 1-50 of 2,130` and the command for the next page.
import { queryRows } from "../../electron/features/crawl/crawlQuery";
import { COLUMNS } from "../../shared/crawl/columns";
import { formatCell, originOf } from "../../shared/crawl/cellFormat";
import { viewById } from "../../shared/crawl/views";
import { formatCount } from "../../shared/format";
import type { ParsedCommand } from "../args";
import { withCrawl } from "../crawlAccess";
import type { Context } from "../context";
import { plural } from "../output/plural";
import { DEFAULT_WIDTH, renderTable } from "../output/table";
import { PARTIAL_NOTE, columnsThatFit, isPartial, resolveViewQuery, rowsCommand, withViewHint } from "../rowsView";


export async function rows(ctx: Context, args: ParsedCommand<"rows">): Promise<number> {
  const { offset, limit } = args.flags;
  const q = resolveViewQuery(args.flags);
  return withCrawl(ctx, args.positionals.id, ({ record, db }) => {
    const page = withViewHint(q.view, () => queryRows(db, { ...q, offset, limit }, 0));
    const partial = isPartial(ctx, record);
    if (partial) ctx.out.info(PARTIAL_NOTE);
    const ids = viewById(q.view).columns;
    const json = {
      crawlId: record.id, view: q.view, filter: q.filter, search: q.search, sort: q.sort, dir: q.dir, offset, limit, total: page.total,
      columns: ids.map((id) => ({ id, label: COLUMNS[id].label, type: COLUMNS[id].type })),
      rows: page.rows.map((cells, r) => {
        const obj: Record<string, unknown> = { id: page.ids[r] };
        ids.forEach((id, c) => { obj[id] = cells[c]; });
        return obj;
      }),
      ...(partial ? { partial: true } : {}),
    };
    ctx.out.result(json, () => {
      if (page.total === 0) { ctx.out.info("No rows match."); return ""; }
      if (page.rows.length === 0) { ctx.out.info(`No rows at offset ${formatCount(offset)}; this view has ${plural(page.total, "row")}.`); return ""; }
      const origin = originOf(record.startUrl);
      const width = ctx.io.stdout.columns ?? DEFAULT_WIDTH;
      const text = page.rows.map((cells) => cells.map((v, c) => formatCell(COLUMNS[ids[c]!].type, v, origin, ids[c]).text));
      const labels = ids.map((id) => COLUMNS[id].label);
      const shown = columnsThatFit(labels, text, width);
      const table = renderTable(
        labels.slice(0, shown), text.map((r) => r.slice(0, shown)),
        { ansi: ctx.out.ansi, maxWidth: width, align: ids.slice(0, shown).map((id) => COLUMNS[id].align) },
      );
      const last = offset + page.rows.length;
      const lines = [table, ""];
      if (shown < ids.length) lines.push(ctx.out.ansi.dim(`Showing ${shown} of ${ids.length} columns that fit; --json has all of them.`));
      lines.push(ctx.out.ansi.dim(`Rows ${formatCount(offset + 1)}-${formatCount(last)} of ${formatCount(page.total)}`));
      if (last < page.total) {
        const more = ` --limit ${limit} --offset ${offset + limit}`;
        lines.push(ctx.out.ansi.dim(`Next page: ${rowsCommand(record.id, q, more)}`));
      }
      return lines.join("\n");
    });
    return 0;
  });
}
