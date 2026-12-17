// The CLI's side of making outputs for a finished crawl (sitemaps and reports), shared by `crawl`/`resume` (when the
// crawl ends) and `outputs --make`. The steps are the app's (electron/features/outputs/): write `pending` entries,
// build every file but the PDF, print the PDF through the render host, merge the result into manifest.json. A PDF that
// cannot be made (no Electron) leaves the other outputs in place and is reported as a warning, not thrown.
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { OutputEntry } from "../shared/crawl/outputManifest";
import type { OutputSpec } from "../shared/crawl/outputs";
import type { CrawlStatus } from "../shared/crawl/status";
import { buildOutputs } from "../electron/features/outputs/buildOutputs";
import { readManifest, writeManifest } from "../electron/features/outputs/manifestStore";
import { sweepTempFiles, writeBinaryAtomic } from "../electron/features/outputs/outputFiles";
import { failEntries, mergeBuilt, pendingEntries, type PdfResult } from "../electron/features/outputs/outputJobsCore";
import { upsertEntry } from "../shared/crawl/outputManifest";
import type { ReportFonts } from "../electron/features/outputs/reportHtml";
import type { Context } from "./context";
import { outputsDirOf } from "./dataDir";
import { CliError, ERROR_CODES } from "./errors";
import { safeText } from "./output/safeText";
import type { RenderHost } from "./renderClient";

/** The render host for printing, started on first use. A host the crawl already started is reused and left to its owner. */
export interface HostLease { get(): Promise<RenderHost>; close(): Promise<void> }

export function hostLease(existing: RenderHost | null, start: () => Promise<RenderHost>): HostLease {
  let host = existing;
  let own = false;
  return {
    async get() {
      if (host === null) { host = await start(); own = true; }
      return host;
    },
    async close() {
      if (own && host !== null) await host.close();
      host = existing;
      own = false;
    },
  };
}

export interface OutputsDeps {
  host: HostLease;
  build?: typeof buildOutputs;
  /** The report's fonts, asked only when a PDF is wanted. Default: the bundled ones (loaded lazily so unit tests never import a .woff2). */
  fonts?: () => Promise<ReportFonts | undefined>;
}

export interface OutputsOutcome { dir: string; entries: OutputEntry[]; pdfError: string | null }

const defaultFonts = async (): Promise<ReportFonts> => (await import("../electron/features/outputs/reportFonts")).REPORT_FONTS;

const oneLine = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").trim();

/**
 * Makes the outputs `spec` asks for from the crawl's read connection and records them in the crawl's manifest. Throws
 * OUTPUTS_FAILED when the build itself fails (the entries are then recorded `failed`); a PDF that fails is in `pdfError`.
 */
export async function makeOutputs(
  ctx: Context, db: DatabaseSync, crawlId: string, crawlStatus: CrawlStatus, spec: OutputSpec, deps: OutputsDeps,
): Promise<OutputsOutcome> {
  const dir = outputsDirOf(ctx.dataDir, crawlId);
  const now = ctx.now();
  const pending = pendingEntries(spec, now, crawlStatus);
  await writeManifest(dir, pending.reduce(upsertEntry, readManifest(dir, crawlId)));
  await sweepTempFiles(dir);
  let built;
  try {
    const fonts = spec.reportPdf ? await (deps.fonts ?? defaultFonts)() : undefined;
    built = await (deps.build ?? buildOutputs)({ db, crawlId, spec, dir, now, ...(fonts !== undefined ? { fonts } : {}) });
  } catch (e) {
    const message = oneLine(e);
    await writeManifest(dir, failEntries(pending, message).reduce(upsertEntry, readManifest(dir, crawlId)));
    throw new CliError("OUTPUTS_FAILED", `Could not make the outputs: ${safeText(message)}`);
  }
  let pdf: PdfResult | null = null;
  let pdfError: string | null = null;
  if (built.reportHtml !== null) {
    try {
      const host = await deps.host.get();
      await writeBinaryAtomic(join(dir, "report.pdf"), await host.print(built.reportHtml));
      pdf = { ok: true };
    } catch (e) {
      pdfError = oneLine(e);
      pdf = { ok: false, error: pdfError };
      ctx.out.warn(`The PDF report was not made: ${safeText(pdfError)}. ${ERROR_CODES.PDF_UNAVAILABLE.hint}`);
    }
  }
  const merged = mergeBuilt(readManifest(dir, crawlId), built.entries, pdf);
  await writeManifest(dir, merged);
  return { dir, entries: merged.entries.filter((e) => built.entries.some((b) => b.id === e.id)), pdfError };
}

const KIND_LABEL = { report: "Report", sitemap: "Sitemap" } as const;

/** `Report ready: report.md, report.pdf` (plus the first error of a partial or failed entry). Text for people. */
export function entryLine(e: OutputEntry): string {
  const files = e.files.length > 0 ? `: ${e.files.join(", ")}` : "";
  const why = e.errors.length > 0 ? ` (${safeText(e.errors.join("; "))})` : "";
  return `${KIND_LABEL[e.kind]} ${e.state}${files}${why}`;
}

/** The NDJSON event (JSON mode) for what a run made. */
export const outputsEvent = (crawlId: string, o: OutputsOutcome): Record<string, unknown> => ({ event: "outputs", crawlId, dir: o.dir, entries: o.entries });

/** One line per entry plus the folder, text mode only; `toStderr` sends them to stderr (stdout carries an export). */
export function outputLines(ctx: Context, o: OutputsOutcome, toStderr = false): void {
  if (ctx.mode.json) return;
  const say = toStderr ? (s: string) => ctx.out.info(s) : (s: string) => ctx.out.text(s);
  for (const e of o.entries) say(entryLine(e));
  say((toStderr ? ctx.out.ansiErr : ctx.out.ansi).dim(`Outputs are in ${o.dir}`));
}
