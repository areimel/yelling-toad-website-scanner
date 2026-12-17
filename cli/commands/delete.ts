// `delete <id> [--yes]`: deletes a crawl's three files and its record. A write command: refused while the app holds
// app.lock (APP_RUNNING) and while ANY crawl.lock is live (ALREADY_RUNNING): the rewrite of crawls.json here could
// interleave with that crawl's record patches. Both are checked again after the confirmation prompt. Without --yes it asks on the
// terminal; with no terminal (or in json mode) it refuses with USAGE so an agent never waits on a prompt.
//
// JSON: `{ "deleted": { id, name, startUrl } }`.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { crawlFileSet } from "../../electron/features/crawl/crawlFilesCore";
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { outputsDirOf } from "../dataDir";
import { findCrawl } from "../crawlAccess";
import { CliError, toCliError } from "../errors";
import { safeText } from "../output/safeText";
import { assertNoApp, assertNoCrawl, takeCrawlLock } from "../writeGuard";
import { shortId } from "../crawlIds";

export async function deleteCmd(ctx: Context, args: ParsedCommand<"delete">): Promise<number> {
  /** Refuses while the app is open or any crawl runs; with `crawlId` it also takes crawl.lock so nothing starts meanwhile. */
  const guard = (crawlId?: string): { release(): void } => {
    assertNoApp(ctx);
    try {
      assertNoCrawl(ctx);
      return crawlId === undefined ? { release: () => undefined } : takeCrawlLock(ctx, crawlId);
    } catch (e) {
      if (!(e instanceof CliError) || e.code !== "ALREADY_RUNNING") throw e;
      throw new CliError("ALREADY_RUNNING", "A crawl is running. Delete after it has ended.", "Wait for the crawl to end, or pause it (Ctrl+C in its terminal, or Pause in the app), then delete.");
    }
  };
  guard();
  const record = findCrawl(ctx, args.positionals.id);
  const label = `"${safeText(record.name)}" (${shortId(record.id)})`;

  if (!args.flags.yes) {
    if (ctx.io.stdin.isTTY !== true || ctx.mode.json) {
      throw new CliError("USAGE", "delete needs --yes when it cannot ask", "Add --yes to delete without asking.");
    }
    const answer = (await ctx.io.prompt(`Delete ${label} and its data? [y/N] `)).trim().toLowerCase();
    if (answer !== "y" && answer !== "yes") {
      ctx.out.info("Nothing deleted.");
      return 0;
    }
  }

  const lock = guard(record.id);   // checked again: a crawl or the app may have started while the prompt waited; held while deleting
  try {
    for (const f of crawlFileSet(join(ctx.dataDir, "crawls"), record.id)) rmSync(f, { force: true });
    rmSync(outputsDirOf(ctx.dataDir, record.id), { recursive: true, force: true });
    try {
      ctx.records.remove(record.id);
    } catch (e) {
      if (toCliError(e).code !== "NOT_FOUND") throw e;   // already gone: fine
    }
  } finally {
    lock.release();
  }
  ctx.out.result({ deleted: { id: record.id, name: record.name, startUrl: record.startUrl } }, () => `Deleted ${label}.`);
  return 0;
}
