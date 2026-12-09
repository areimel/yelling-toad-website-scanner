// `resume <id>`: carries on a paused or interrupted crawl with the settings it started with.
//
// Shares cli/crawlRunner.ts with `crawl` (events, progress, signals, exit codes; the `started` event carries
// `"resumed": true`). It takes no config flags (args.ts refuses them), no --export and no --fail-on.
// - Guards as `crawl` (writeGuard.ts); stale `running` records are fixed first so a crawl whose CLI was killed hard
//   reads `interrupted` and can be resumed. Refused with NOT_RESUMABLE / DATA_MISSING via resumeError.
// - The worker reads start URL, mode and config from the crawl file's meta; the config sent is ignored. The record's mode
//   decides whether the render host starts. The record goes back to `running` for the run; if the worker never starts,
//   the record's old status is restored (nothing is deleted).
import { existsSync } from "node:fs";
import { resumeError } from "../../electron/features/crawl/crawlManagerCore";
import { defaultCrawlSettings, toCrawlConfig } from "../../shared/crawl/crawlSettings";
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { findCrawl } from "../crawlAccess";
import { runCrawl } from "../crawlRunner";
import { crawlPathOf } from "../dataDir";
import { assertNoApp, assertNoCrawl, fixStaleRecords, takeCrawlLock } from "../writeGuard";

export async function resume(ctx: Context, args: ParsedCommand<"resume">): Promise<number> {
  assertNoApp(ctx);
  assertNoCrawl(ctx);
  fixStaleRecords(ctx);
  const found = findCrawl(ctx, args.positionals.id);
  const file = crawlPathOf(ctx.dataDir, found.id);
  const problem = resumeError(found.status, existsSync(file));
  if (problem !== null) throw new Error(problem);
  const before = found.status;
  const lock = takeCrawlLock(ctx, found.id);
  try {
    ctx.records.update(found.id, { status: "running", finishedAt: null }, { keepUpdatedAt: true });
    return await runCrawl(ctx, {
      record: found, file, resume: true, config: toCrawlConfig(defaultCrawlSettings()),
      onNotStarted: () => { try { ctx.records.update(found.id, { status: before }, { keepUpdatedAt: true }); } catch { /* record gone */ } },
    });
  } finally {
    lock.release();
  }
}
