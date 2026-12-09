// `resume <id>`: carries on a paused or interrupted crawl with the settings it started with.
//
// BRIEF (replace the stub; keep this header up to date). Shares cli/crawlRunner.ts with `crawl` (see crawl.ts's brief
// for the runner, the events, the progress bar, the signals and the end); only what differs is listed here.
// - Args: ParsedCommand<"resume">: `args.positionals.id` (full id, prefix >= 4, or `latest`). It takes no config
//   flags: args.ts already refuses them with "resume does not take --x: a resumed crawl keeps the settings it started
//   with" (USAGE). It takes no --export / --fail-on either (design: `resume <id>` only).
// - Locks as `crawl`: APP_RUNNING / ALREADY_RUNNING through electron/features/crawl/dataLock.ts, crawl.lock held for
//   the run. Fix stale `running` records first (reconcilePlan, as crawl.ts's brief says), so a crawl whose CLI was
//   killed hard reads `interrupted` and can be resumed.
// - Resolve with findCrawl(ctx, id) (cli/crawlAccess.ts). Check with resumeError(record.status,
//   existsSync(crawlPathOf(ctx.dataDir, record.id))) from electron/features/crawl/crawlManagerCore.ts; a message ->
//   throw it as an Error (toCliError maps "Only a paused or interrupted crawl can be resumed." to NOT_RESUMABLE, exit
//   2, and the missing-data message to DATA_MISSING, exit 5).
// - Start the runner with `resume: true`: the worker reads start URL, mode and config from the crawl file's meta; the
//   config sent is ignored (send toCrawlConfig(defaultCrawlSettings()) from shared/crawl/crawlSettings.ts). Use the
//   resume ready timeout (readyTimeoutMs(true), crawlManagerCore.ts). If `ready` does not come, put the record's old
//   status back (do not delete anything) and throw INTERNAL.
// - Record: update status to "running" before the run (finishedAt stays null), then recordPatch on each status change.
// - Mode: the record's mode; a rendered crawl needs cli/renderClient.ts (RENDER_UNAVAILABLE until it exists).
// - Output and exit codes exactly as `crawl` (started event carries `"resumed": true`; 130 when paused again by a
//   signal; CRAWL_FAILED when it fails).
// - Tests: tests/cli/resume.test.ts for the refusals (not resumable exit 2, missing file exit 5, config flag exit 2);
//   the full pause-and-resume run is in tests/cli/cliProcess.test.ts (later step).
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function resume(_ctx: Context, _args: ParsedCommand<"resume">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
