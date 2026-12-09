// `resume <id>`: carries on a paused or interrupted crawl with the settings it started with.
//
// Shares cli/crawlRunner.ts with `crawl` (events, progress, signals, exit codes; the `started` event carries
// `"resumed": true`). It takes no config flags (args.ts refuses them), no --export and no --fail-on.
// - Guards as `crawl` (writeGuard.ts), lock first: crawl.lock is taken for the crawl's id before crawls.json is touched;
//   then stale `running` records are fixed so a crawl whose CLI was killed hard reads `interrupted` and can be resumed.
//   Refused with NOT_RESUMABLE / DATA_MISSING via resumeError.
// - The config is the one saved in the crawl file's meta (cli/crawlMeta.ts; DATA_DAMAGED when it is missing or invalid):
//   the `started` event reports it and the render host of a rendered crawl starts with its concurrency and user agent.
//   The worker reads the same meta itself. The record's mode decides whether the render host starts. The record goes back to `running` for the run; if the worker never starts,
//   the record's old status is restored (nothing is deleted).
import { existsSync } from "node:fs";
import { resumeError } from "../../electron/features/crawl/crawlManagerCore";
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { findCrawl } from "../crawlAccess";
import { readSavedConfig } from "../crawlMeta";
import { runCrawl } from "../crawlRunner";
import { crawlPathOf } from "../dataDir";
import { assertNoApp, assertNoCrawl, fixStaleRecords, takeCrawlLock } from "../writeGuard";

export async function resume(ctx: Context, args: ParsedCommand<"resume">): Promise<number> {
  assertNoApp(ctx);
  assertNoCrawl(ctx);
  const id = findCrawl(ctx, args.positionals.id).id;       // a read; the record is read again under the lock
  const lock = takeCrawlLock(ctx, id);
  try {
    fixStaleRecords(ctx, id);
    const found = findCrawl(ctx, id);
    const file = crawlPathOf(ctx.dataDir, found.id);
    const problem = resumeError(found.status, existsSync(file));
    if (problem !== null) throw new Error(problem);
    const config = readSavedConfig(file);
    const before = found.status;
    ctx.records.update(found.id, { status: "running", finishedAt: null }, { keepUpdatedAt: true });
    return await runCrawl(ctx, {
      record: found, file, resume: true, config,
      onNotStarted: () => { try { ctx.records.update(found.id, { status: before }, { keepUpdatedAt: true }); } catch { /* record gone */ } },
    });
  } finally {
    lock.release();
  }
}
