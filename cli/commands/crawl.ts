// `crawl <url> [--mode] [--name] [config flags] [--export <file> [--view] [--format]] [--fail-on <severity>]`.
//
// BRIEF (replace the stub; keep this header up to date). The lifecycle lives in cli/crawlRunner.ts (shared with
// `resume`); this file is the command: arguments in, record created, runner started, result out.
// - Args: ParsedCommand<"crawl">: `args.positionals.url`; flags `mode` ("raw" | "rendered", default "raw"), `name`
//   (string | undefined), the CONFIG_FLAGS (`concurrency`, `delay`, `max-urls`, `max-depth`, `timeout`, `render-wait`
//   numbers or undefined; `user-agent` string or undefined; `no-robots`, `no-external`, `follow-nofollow`,
//   `subdomains` booleans), `export` (string | undefined), `view` (default "internal"), `format` (default "csv"),
//   `fail-on` ("error" | "warning" | "notice" | undefined). `args.given` lists the flags on the command line.
// - Address: parseStartUrl(args.positionals.url) (shared/crawl/startUrl.ts); `{ok:false, error}` ->
//   CliError("USAGE", error).
// - Settings: `effectiveCrawlSettings(readCrawlSettings(ctx.dataDir), args.flags, args.given).config`
//   (cli/crawlSettingsFlags.ts + cli/settingsFile.ts; warn with ctx.out.warn when the read has a `warning`). This is
//   the one mapping of flags to settings: never map them again here.
// - `--export -` in json mode would mix the export with the NDJSON events on stdout: refuse with USAGE
//   ("--export - cannot be used with JSON output; give a file"). `--view`/`--format` without `--export`: USAGE.
// - Locks (electron/features/crawl/dataLock.ts, new in this step): app.lock live -> APP_RUNNING; crawl.lock live ->
//   ALREADY_RUNNING. Take crawl.lock ({pid, owner: "cli", crawlId}) before creating the record; release it in a
//   finally on every path (including signals). Before starting, fix stale records left `running`/`analysing` by a
//   CLI killed hard: reconcilePlan(records, fileNames) (electron/features/crawl/crawlManagerCore.ts) and update those
//   records to `interrupted`, as crawlReconcile.ts does for the app; only when no live crawl.lock exists.
// - Record: ctx.records.create({ name: args.flags.name?.trim() || hostName(url) (crawlManagerCore.ts), startUrl: url,
//   mode, status: "running", urlCount: 0, issueCount: 0, startedAt: ctx.now(), finishedAt: null }); crawl file at
//   join(crawlsDirOf(ctx.dataDir), crawlFileName(id)) (cli/dataDir.ts creates the folder 0700). If the worker never
//   posts `ready`, delete the files and the record (as crawlManager.startCrawl does) and throw INTERNAL.
// - Running: cli/crawlRunner.ts over electron/features/crawl/crawlSession.ts (the worker lifecycle moved out of
//   crawlManager.ts: spawn new Worker(workerBundlePath(__dirname)) with the StartMessage, ready timeout, isWorkerMessage
//   check, rate samples, kill timers, exitStatus). The runner updates the record on each status change with
//   recordPatch(status, counters, now) (crawlManagerCore.ts) through ctx.records.update, and reports progress:
//   - human: createProgressBar (cli/output/progressBar.ts) on ctx.io.stderr when ctx.mode.progress; otherwise
//     ctx.out.info a line at each status change. First line: `<host>  <mode>  crawl <id16>`.
//   - json: ctx.out.event lines, at most one `progress` a second: {"event":"started", crawlId, url, mode, file, config},
//     {"event":"progress", ...progressEvent(p)} (cli/output/progressModel.ts), {"event":"status", status},
//     {"event":"log", level, msg} (only with --verbose), and last {"event":"finished", status, crawlId, file,
//     durationMs, totals: OverviewTotals, issues: {error, warning, notice}}. The totals come from queryOverview over a
//     read-only connection (withCrawl in cli/crawlAccess.ts) after the worker exits.
//   - rendered mode: cli/renderClient.ts answers the worker's `render` requests (later step); until it exists,
//     `--mode rendered` throws CliError("RENDER_UNAVAILABLE", "Rendered mode is not available in the CLI yet").
// - Signals: first SIGINT/SIGTERM sends pause (the crawl ends `paused`); a second one kills the worker (`interrupted`).
//   Either way the exit code is 130 (ERROR_CODES.INTERRUPTED) with ctx.out.info("Paused. Resume with: yelling-toad
//   resume <id8>"). Remove the signal handlers when done.
// - End: status `failed` -> throw CliError("CRAWL_FAILED", <the worker's error or "The crawl failed">). `done` or
//   `stopped`: if `--export` was given, call exportRows from cli/commands/exportCmd.ts (shared with `export`; do not
//   duplicate it) with { view, filter: "all", search: "" }, format and the path. Then if `--fail-on` is given and
//   any issue of that severity or worse exists (error > warning > notice; counts by severity from queryOverview),
//   return ERROR_CODES.FAIL_ON.exit (6) after printing the result; else 0.
// - Human result (stdout, after the bar is cleared): `Done in <durationLabel(ms)>: <n> URLs, <n> errors, <n> warnings,
//   <n> notices` and a dim `Next: yelling-toad issues <id8>   |   yelling-toad export <id8> -o site.csv`. JSON mode
//   prints no separate result document: the `finished` event is the result.
// - Tests: unit-test the pure parts (argument checks, the fail-on decision, event shapes) in tests/cli/crawl.test.ts;
//   the end-to-end run is tests/cli/cliProcess.test.ts (later step) against scripts/lib/fixtureSite.mjs.
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function crawl(_ctx: Context, _args: ParsedCommand<"crawl">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
