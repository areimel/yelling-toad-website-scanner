// `list`: the saved crawls, newest first.
//
// BRIEF (replace the stub; keep this header up to date):
// - Args: ParsedCommand<"list"> has no positionals and no flags. Global flags are on ctx.flags / ctx.mode.
// - Read the records with `ctx.records.list()` (cli/records.ts: re-reads crawls.json; throws DATA_DAMAGED / DATA_NEWER,
//   let it propagate). Never write records here, and never create the data folder (a fresh folder lists nothing).
// - Sort by `startedAt` descending, then `id` for ties.
// - For each record, `file`: whether its crawl file exists (existsSync(crawlPathOf(ctx.dataDir, id)) from cli/dataDir.ts).
// - JSON result (ctx.out.result): `{ "crawls": [ { id, name, startUrl, mode, status, urlCount, issueCount, startedAt,
//   finishedAt, file } ] }`; times as ms since the epoch exactly as stored; `[]` when there are none.
// - Human result: renderTable (cli/output/table.ts) with headers Id (first 8 characters), Name, Status
//   (crawlStatusLabel from shared/crawl/labels.ts; colour it from crawlStatusTone: success green, danger red, muted dim,
//   accent cyan, through ctx.out.ansi), Mode, URLs and Issues (formatCount from shared/format.ts, align "end"),
//   Started (local `yyyy-mm-dd hh:mm`), Duration (durationLabel(finishedAt - startedAt) from shared/format.ts, or "—"
//   while unfinished); `maxWidth: ctx.io.stdout.columns`. A record with `file: false` gets "(data missing)" after its
//   status. No crawls: ctx.out.info("No crawls yet. Start one with `yelling-toad crawl <url>`.") and an empty result.
// - Returns 0.
// - Tests: tests/cli/list.test.ts with a temp data folder seeded through createRecords (cli/records.ts).
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function list(_ctx: Context, _args: ParsedCommand<"list">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
