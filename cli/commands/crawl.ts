// `crawl <url> [--mode] [--name] [config flags] [--export <file> [--view] [--format]] [--fail-on <severity>]`.
//
// This file is the command: arguments in, record created, runner started, result out. The lifecycle (worker, render
// host, progress, signals, the record's status, the end) is cli/crawlRunner.ts, shared with `resume`.
// - Address: parseStartUrl; settings: flags over settings.json over defaults (effectiveCrawlSettings), the one mapping.
// - Refused with USAGE: `--export -` in json mode (stdout is the event stream), --view/--format without --export.
// - Guards (cli/writeGuard.ts): APP_RUNNING, ALREADY_RUNNING, stale `running` records fixed to `interrupted`. Lock first:
//   the crawl id is picked, crawl.lock is taken with it (the exclusive create decides a race between two processes), and
//   only then is crawls.json touched (stale records fixed, the record created `running` with that id). The lock is
//   released in a finally. A crawl that never starts leaves no record and no file.
// - Exit codes: 0; 6 with --fail-on when issues of that severity or worse exist; 130 paused by a signal; CRAWL_FAILED (1).
// - Events (json): started, progress (at most 1/s), status, log (--verbose), finished; see cli/crawlRunnerCore.ts.
import { safeText } from "../output/safeText";
import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { crawlFileSet } from "../../electron/features/crawl/crawlFilesCore";
import { hostName } from "../../electron/features/crawl/crawlManagerCore";
import { parseStartUrl } from "../../shared/crawl/startUrl";
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { crawlsDirOf, crawlPathOf } from "../dataDir";
import { runCrawl } from "../crawlRunner";
import { clampWarnings, effectiveCrawlSettings } from "../crawlSettingsFlags";
import { BIN } from "../bin";
import { CliError } from "../errors";
import { resolveViewQuery } from "../rowsView";
import { readCrawlSettings } from "../settingsFile";
import { assertNoApp, assertNoCrawl, fixStaleRecords, takeCrawlLock } from "../writeGuard";
import { exportRows } from "./exportCmd";

/** The USAGE refusals that need no data folder; null when the flags are consistent. */
export function exportFlagError(a: { export: string | undefined; given: ReadonlySet<string>; json: boolean }): string | null {
  if (a.export === undefined) {
    return a.given.has("view") || a.given.has("format") ? "--view and --format only apply with --export" : null;
  }
  if (a.export === "-" && a.json) return "--export - cannot be used with JSON output (JSON turns on by itself when output is piped); give a file, or add --no-json";
  return null;
}

export async function crawl(ctx: Context, args: ParsedCommand<"crawl">): Promise<number> {
  const f = args.flags;
  const flagError = exportFlagError({ export: f.export, given: args.given, json: ctx.mode.json });
  if (flagError !== null) throw new CliError("USAGE", flagError);
  // After a `--` terminator a flag-like word arrives as a positional; parseStartUrl would make `--help` into https://--help.
  if (args.positionals.url.startsWith("-")) {
    throw new CliError("USAGE", `'${args.positionals.url}' is not a web address (it starts with '-')`, `Run \`${BIN} help crawl\` for the usage.`);
  }
  const parsed = parseStartUrl(args.positionals.url);
  if (!parsed.ok) throw new CliError("USAGE", parsed.error);
  const settings = readCrawlSettings(ctx.dataDir);
  if (settings.warning) ctx.out.warn(safeText(settings.warning));
  for (const w of clampWarnings(f, args.given)) ctx.out.warn(w);
  const config = effectiveCrawlSettings(settings, f, args.given).config;

  assertNoApp(ctx);
  assertNoCrawl(ctx);
  const id = randomBytes(8).toString("hex");      // the store's id scheme (collectionCore.ts)
  const lock = takeCrawlLock(ctx, id);
  try {
    fixStaleRecords(ctx, id);
    crawlsDirOf(ctx.dataDir);
    const record = ctx.records.create({
      name: f.name?.trim() || hostName(parsed.url), startUrl: parsed.url, mode: f.mode, status: "running",
      urlCount: 0, issueCount: 0, startedAt: ctx.now(), finishedAt: null,
    }, { id });
    const file = crawlPathOf(ctx.dataDir, record.id);
    const removeAll = (): void => {
      for (const p of crawlFileSet(crawlsDirOf(ctx.dataDir), record.id)) rmSync(p, { force: true });
      try { ctx.records.remove(record.id); } catch { /* already gone */ }
    };
    const target = f.export;
    return await runCrawl(ctx, {
      record, file, resume: false, config, failOn: f["fail-on"],
      after: target === undefined ? undefined : async (db, signal) => {
        const q = resolveViewQuery({ view: f.view, filter: "all", search: undefined, sort: undefined, dir: undefined });
        const r = await exportRows(ctx, db, q, f.format, target, signal);
        return { file: r.file, rows: r.rows };
      },
      resultOnStderr: target === "-",
      onNotStarted: removeAll,
    });
  } finally {
    lock.release();
  }
}
