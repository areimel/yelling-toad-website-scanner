// `outputs <id> [--make [--report-md] [--report-pdf] [--sitemap] [--sitemap-formats <list>] [--sitemap-all]]`.
//
// Without --make it lists what the crawl's outputs folder holds (its manifest.json); read only, so it works while the app is
// open. With --make it builds sitemaps and reports from the crawl file (the same builder as the app and as `crawl`'s output
// flags; cli/outputsRun.ts). The choices come from the flags over settings.json over the defaults, so `--make` alone uses the
// app's Output settings. A write command: refused with APP_RUNNING while the app is open, ALREADY_RUNNING while a crawl runs;
// it holds crawl.lock for the crawl while it builds. Only a done or stopped crawl can make outputs (NOT_FINISHED).
// A PDF that cannot be made (no Electron) is a warning and exit 1 (PDF_UNAVAILABLE); the other outputs are still made.
//
// JSON: list `{ crawlId, dir, entries }`; --make one line `{ "event": "outputs", crawlId, dir, entries }`.
import { readManifest } from "../../electron/features/outputs/manifestStore";
import { hasOutputs, outputSpecOf } from "../../shared/crawl/outputs";
import { formatCount } from "../../shared/format";
import type { ParsedCommand } from "../args";
import { BIN } from "../bin";
import type { Context } from "../context";
import { findCrawl, withCrawl } from "../crawlAccess";
import { shortId } from "../crawlIds";
import { effectiveCrawlSettings, clampWarnings } from "../crawlSettingsFlags";
import { outputsDirOf } from "../dataDir";
import { CliError, ERROR_CODES } from "../errors";
import { safeText } from "../output/safeText";
import { renderTable } from "../output/table";
import { outputLines, outputsEvent, hostLease, makeOutputs } from "../outputsRun";
import { NO_SANDBOX_ENV } from "../renderClient";
import { defaultStartHost, type RunDeps } from "../crawlRunner";
import { readCrawlSettings } from "../settingsFile";
import { assertNoApp, fixStaleRecords, takeCrawlLock } from "../writeGuard";

const OUTPUT_FLAG_NAMES = ["report-md", "report-pdf", "sitemap", "sitemap-formats", "sitemap-all"] as const;

/** Test seam: the builder, fonts and print host. */
export type OutputsCmdDeps = NonNullable<RunDeps["outputs"]> & { startHost?: Parameters<typeof hostLease>[1] };

export async function outputsCmd(ctx: Context, args: ParsedCommand<"outputs">, deps: OutputsCmdDeps = {}): Promise<number> {
  if (!args.flags.make) {
    const stray = OUTPUT_FLAG_NAMES.find((n) => args.given.has(n));
    if (stray !== undefined) throw new CliError("USAGE", `--${stray} needs --make`, `Run \`${BIN} outputs <id> --make --${stray}\`, or \`${BIN} outputs <id>\` to list.`);
    return list(ctx, args.positionals.id);
  }
  return make(ctx, args, deps);
}

function list(ctx: Context, idInput: string): number {
  const record = findCrawl(ctx, idInput);
  const dir = outputsDirOf(ctx.dataDir, record.id);
  const { entries } = readManifest(dir, record.id);
  ctx.out.result({ crawlId: record.id, dir, entries }, () => {
    if (entries.length === 0) return `No outputs for ${safeText(record.name)}. Make some with: ${BIN} outputs ${shortId(record.id)} --make --sitemap --report-md`;
    const a = ctx.out.ansi;
    const rows = entries.map((e) => [e.kind, e.formats.join(", "), e.state, e.files.join(", "), formatCount(e.urlCount), ...(e.errors.length > 0 ? [e.errors.join("; ")] : [""])]);
    return `${renderTable(["Output", "Formats", "State", "Files", "URLs", "Errors"], rows, { ansi: a, align: ["start", "start", "start", "start", "end", "start"] })}\n${a.dim(`In ${dir}`)}`;
  });
  return 0;
}

async function make(ctx: Context, args: ParsedCommand<"outputs">, deps: OutputsCmdDeps): Promise<number> {
  const settings = readCrawlSettings(ctx.dataDir);
  if (settings.warning) ctx.out.warn(safeText(settings.warning));
  for (const w of clampWarnings(args.flags, args.given)) ctx.out.warn(w);
  const effective = effectiveCrawlSettings(settings, args.flags, args.given);
  const spec = outputSpecOf(effective.settings);
  if (!hasOutputs(spec)) {
    throw new CliError("USAGE", "Nothing to make: no output is chosen", `Add --report-md, --report-pdf or --sitemap, or turn outputs on in the app's settings.`);
  }
  assertNoApp(ctx);
  const id = findCrawl(ctx, args.positionals.id).id;
  const lock = takeCrawlLock(ctx, id);
  try {
    fixStaleRecords(ctx, id);
    const record = findCrawl(ctx, id);
    if (record.status !== "done" && record.status !== "stopped") throw new CliError("NOT_FINISHED", "Only a finished crawl can make outputs.");
    const startHost = deps.startHost ?? (() => {
      if (ctx.io.env[NO_SANDBOX_ENV] === "1") ctx.out.warn(`Rendering without the Chromium sandbox (${NO_SANDBOX_ENV}=1). Only crawl sites you trust this way.`);
      return defaultStartHost(ctx)({ env: { ...ctx.io.env }, concurrency: 1, userAgent: effective.config.userAgent, onLog: () => undefined });
    });
    const lease = hostLease(null, startHost);
    try {
      const outcome = await withCrawl(ctx, record.id, ({ db }) =>
        makeOutputs(ctx, db, record.id, record.status === "stopped" ? "stopped" : "done", spec, { host: lease, ...deps }));
      ctx.out.event(outputsEvent(record.id, outcome));
      outputLines(ctx, outcome);
      return outcome.pdfError === null ? 0 : ERROR_CODES.PDF_UNAVAILABLE.exit;
    } finally {
      await lease.close();
    }
  } finally {
    lock.release();
  }
}
