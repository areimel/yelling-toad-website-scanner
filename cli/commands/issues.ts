// `issues <id> [--severity error|warning|notice]`: the issues a crawl found, with counts, in catalogue order.
//
// BRIEF (replace the stub; keep this header up to date):
// - Args: ParsedCommand<"issues">: `args.positionals.id`; `args.flags.severity` ("error" | "warning" | "notice" |
//   undefined: all).
// - Open with `withCrawl(ctx, args.positionals.id, ({ record, db }) => ...)` (cli/crawlAccess.ts). Read only.
// - Counts: `queryOverview(db).issues` (electron/features/crawl/crawlQuery.ts): `{ id, count }[]`, only count > 0, in
//   catalogue order. Definitions from ISSUE_BY_ID (shared/crawl/issues.ts): severity, group, label, help, view.
//   Filter by severity when given. Do not query `issues` yourself.
// - JSON result: `{ "crawlId": id, "status": record.status, "totals": { "error": n, "warning": n, "notice": n },
//   "issues": [ { id, severity, group, label, count, view, help } ] }`; totals count issue rows per severity over all
//   issues (not only the filtered ones); `issues: []` when none.
// - Human result: renderTable (cli/output/table.ts) headers Severity, Issue, Count (align end); severity words from
//   SEVERITIES (shared/crawl/issues.ts) singular lowercase ("error"), coloured red / yellow / dim with ctx.out.ansi;
//   counts with formatCount (shared/format.ts); `maxWidth: ctx.io.stdout.columns`. Then one summary line
//   `<n> errors, <n> warnings, <n> notices` and a dim hint
//   `See the URLs: yelling-toad rows <id8> --view <view> --filter <issueId>` for the first issue listed.
//   If the record's status is not done/stopped (analysis has not run), add ctx.out.info: "Post-crawl checks (duplicates,
//   broken links, redirect chains) appear once the crawl finishes." None: "No issues found." (still exit 0).
// - Returns 0 (the exit-code threshold is crawl's --fail-on, not this command).
// - Tests: tests/cli/issues.test.ts over a temp crawl file built like tests/crawl/queryDb.ts sampleCrawlDb.
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function issues(_ctx: Context, _args: ParsedCommand<"issues">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
