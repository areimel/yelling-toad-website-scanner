// `show <id>`: one crawl: its record, what its file says, totals, view counts and issue counts by severity.
//
// BRIEF (replace the stub; keep this header up to date):
// - Args: ParsedCommand<"show">: `args.positionals.id` (full id, unique prefix of >= 4 characters, or `latest`).
// - Open with `withCrawl(ctx, args.positionals.id, ({ record, path, db }) => ...)` (cli/crawlAccess.ts): it resolves the
//   id (NOT_FOUND / AMBIGUOUS_ID) and opens the file read-only with openCrawlReader (missing / damaged / newer become
//   DATA_MISSING / DATA_DAMAGED / DATA_NEWER through toCliError). Read only.
// - Meta: `SELECT key, value FROM meta`, keys from META_KEYS in electron/engine/schema.ts (values are text: parse
//   numbers; `config` is JSON, keep it only if isCrawlConfig from shared/crawl/protocol.ts accepts it, else null).
//   The file's meta is the truth; the record is a cache (its status may lag, e.g. a crawl killed hard).
// - Counts: `queryOverview(db)` from electron/features/crawl/crawlQuery.ts (totals, per-view counts, issues).
// - JSON result: `{ "crawl": <record as stored>, "file": path, "meta": { startUrl, mode, status, startedAt, finishedAt,
//   elapsedMs, config }, "totals": OverviewTotals, "views": { <viewId>: count }, "issues": { "error": n, "warning": n,
//   "notice": n, "distinct": <number of issue ids with count > 0> } }`. Missing meta values are null.
// - Human result: renderKeyValues (cli/output/table.ts): Name, Id, Address, Mode, Status (crawlStatusLabel from
//   shared/crawl/labels.ts), Started (local date and time), Duration (durationLabel(elapsedMs), shared/format.ts),
//   URLs crawled / discovered, Internal, External, Errors / Warnings / Notices (formatCount, shared/format.ts; errors in
//   red, warnings in yellow via ctx.out.ansi), Settings (one line: concurrency, delay, max URLs, max depth, robots);
//   then a table of views (VIEWS from shared/crawl/views.ts order: label and count); then a dim line
//   `Next: yelling-toad issues <id8>   |   yelling-toad export <id8> -o site.csv` (id8 = first 8 characters).
//   If the status is resumable (RESUMABLE, shared/crawl/status.ts) add `yelling-toad resume <id8>`.
// - Returns 0.
// - Tests: tests/cli/show.test.ts; build a crawl file in a temp data folder with the real schema (migrate +
//   CRAWL_MIGRATIONS, see tests/crawl/queryDb.ts sampleCrawlDb for rows) and a record through createRecords.
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function show(_ctx: Context, _args: ParsedCommand<"show">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
