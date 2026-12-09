// `delete <id> [--yes]`: deletes a crawl's three files and its record. A write command: refused while the app holds
// app.lock (APP_RUNNING) and for the crawl named in a live crawl.lock (ALREADY_RUNNING). Without --yes it asks on the
// terminal; with no terminal (or in json mode) it refuses with USAGE so an agent never waits on a prompt.
//
// JSON: `{ "deleted": { id, name, startUrl } }`.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { crawlFileSet } from "../../electron/features/crawl/crawlFilesCore";
import { CRAWL_LOCK, readLock } from "../../electron/features/crawl/dataLock";
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { findCrawl } from "../crawlAccess";
import { CliError, toCliError } from "../errors";
import { safeText } from "../output/safeText";
import { assertNoApp } from "../writeGuard";
import { shortId } from "./crawlView";

export async function deleteCmd(ctx: Context, args: ParsedCommand<"delete">): Promise<number> {
  assertNoApp(ctx);
  const record = findCrawl(ctx, args.positionals.id);
  if (readLock(ctx.dataDir, CRAWL_LOCK)?.crawlId === record.id) throw new CliError("ALREADY_RUNNING", "Stop the crawl before deleting it.");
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

  for (const f of crawlFileSet(join(ctx.dataDir, "crawls"), record.id)) rmSync(f, { force: true });
  try {
    ctx.records.remove(record.id);
  } catch (e) {
    if (toCliError(e).code !== "NOT_FOUND") throw e;   // already gone: fine
  }
  ctx.out.result({ deleted: { id: record.id, name: record.name, startUrl: record.startUrl } }, () => `Deleted ${label}.`);
  return 0;
}
