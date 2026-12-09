// `issues <id> [--severity error|warning|notice]`: the issues a crawl found, with counts, in catalogue order.
//
// Counts come from queryOverview(db).issues (only count > 0); definitions from ISSUE_BY_ID. `--severity` filters the
// list, not the totals. Post-crawl checks (duplicates, broken links, redirect chains) exist only once analysis has
// run, so `analysed` is true only for a done or stopped crawl; a crawl still being written is also `partial`.
// JSON result: { crawlId, status, analysed, totals: {error, warning, notice}, issues: [{id, label, severity, group,
// view, count, help}], partial? }.
// Human: per severity a heading with its issue and URL counts, then a table (Issue, URLs, with the issue id to pass to
// `rows --filter`), a summary line, and the `rows` command for the first few issues. Always returns 0.
import { queryOverview } from "../../electron/features/crawl/crawlQuery";
import { ISSUE_BY_ID, SEVERITIES } from "../../shared/crawl/issues";
import { formatCount } from "../../shared/format";
import type { ParsedCommand } from "../args";
import { withCrawl } from "../crawlAccess";
import type { Context } from "../context";
import { renderTable } from "../output/table";
import { PARTIAL_NOTE, isPartial, rowsCommand } from "../rowsView";

const HINTS = 3;
const DEFAULT_WIDTH = 100;

export async function issues(ctx: Context, args: ParsedCommand<"issues">): Promise<number> {
  return withCrawl(ctx, args.positionals.id, ({ record, db }) => {
    const overview = queryOverview(db);
    const partial = isPartial(ctx, record);
    if (partial) ctx.out.info(PARTIAL_NOTE);
    const analysed = record.status === "done" || record.status === "stopped";
    const { severity } = args.flags;
    const list = overview.issues
      .map(({ id, count }) => ({ id, label: ISSUE_BY_ID[id].label, severity: ISSUE_BY_ID[id].severity, group: ISSUE_BY_ID[id].group, view: ISSUE_BY_ID[id].view, count, help: ISSUE_BY_ID[id].help }))
      .filter((i) => severity === undefined || i.severity === severity);
    const t = overview.totals;
    const totals = { error: t.errors, warning: t.warnings, notice: t.notices };
    const json = { crawlId: record.id, status: record.status, analysed, totals, issues: list, ...(partial ? { partial: true } : {}) };
    ctx.out.result(json, () => {
      const a = ctx.out.ansi;
      if (!analysed) ctx.out.info("Post-crawl checks (duplicates, broken links, redirect chains) appear once the crawl finishes.");
      if (list.length === 0) return "No issues found.";
      const color = { error: a.red, warning: a.yellow, notice: a.dim } as const;
      const blocks: string[] = [];
      for (const s of SEVERITIES) {
        const group = list.filter((i) => i.severity === s.id);
        if (group.length === 0) continue;
        const heading = color[s.id](a.bold(`${s.label} (${group.length} ${group.length === 1 ? "issue" : "issues"}, ${formatCount(totals[s.id])} URLs)`));
        const table = renderTable(["Issue", "URLs", "Id"], group.map((i) => [i.label, formatCount(i.count), i.id]), { ansi: a, maxWidth: ctx.io.stdout.columns ?? DEFAULT_WIDTH, align: ["start", "end", "start"] });
        blocks.push(`${heading}\n${table}`);
      }
      const hints = list.slice(0, HINTS).map((i) => a.dim(`  ${rowsCommand(record.id, { view: i.view, filter: i.id })}`));
      return [
        blocks.join("\n\n"), "",
        `${formatCount(totals.error)} errors, ${formatCount(totals.warning)} warnings, ${formatCount(totals.notice)} notices`, "",
        a.dim("See the URLs:"), ...hints,
      ].join("\n");
    });
    return 0;
  });
}
