// `delete <id> [--yes]`: deletes a crawl's file and its record.
//
// BRIEF (replace the stub; keep this header up to date):
// - Args: ParsedCommand<"delete">: `args.positionals.id` (full id, prefix >= 4, or `latest`), `args.flags.yes` (boolean).
// - A write command (COMMAND_TABLE.delete.writes): refuse with CliError APP_RUNNING when the app holds a live
//   `app.lock`, and with ALREADY_RUNNING when a live `crawl.lock` names this crawl. Use the lock helpers in
//   electron/features/crawl/dataLock.ts (written in the "run, pause and resume" step; if it does not exist yet, ask the
//   orchestrator rather than writing your own).
// - Resolve with `findCrawl(ctx, args.positionals.id)` (cli/crawlAccess.ts); do not open the crawl file.
// - Confirmation: without `--yes`, if `ctx.io.stdin.isTTY` and not json mode, ask
//   `await ctx.io.prompt(`Delete "<name>" (<id8>) and its data? [y/N] `)`; only "y"/"yes" (case ignored) goes on,
//   anything else prints ctx.out.info("Nothing deleted.") and returns 0. Without `--yes` and without a terminal (or in
//   json mode): throw CliError("USAGE", "delete needs --yes when it cannot ask", "Add --yes to delete without asking.").
// - Delete as crawlManager.deleteCrawl does: the files first (crawlFileSet(join(ctx.dataDir, "crawls"), id) from
//   electron/features/crawl/crawlFilesCore.ts, each rmSync(f, { force: true })), then the record
//   (ctx.records.remove(id); a record already gone is fine: catch NOT_FOUND only).
// - JSON result: `{ "deleted": { id, name, startUrl } }`. Human: `Deleted "<name>" (<id8>).`
// - Returns 0.
// - Tests: tests/cli/delete.test.ts: --yes deletes file set and record; no --yes and no TTY is USAGE (exit 2);
//   a prompt answer of "n" deletes nothing (inject io.prompt); an unknown id is NOT_FOUND (exit 3).
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function deleteCmd(_ctx: Context, _args: ParsedCommand<"delete">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
