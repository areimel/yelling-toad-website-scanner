// What an output job decides, as pure functions (the electron side is outputJobs.ts; the CLI uses these too):
// which entries to write before a build, how a build and a PDF merge into the manifest, what to rebuild at startup and
// what the "ready" notification says. Never imports electron.
import { MAX_ERROR_CHARS, upsertEntry, type OutputEntry, type OutputManifest, type OutputState } from "../../../shared/crawl/outputManifest";
import { OUTPUT_KINDS, hasOutputs, parseSitemapFormats, type OutputKind, type OutputSpec } from "../../../shared/crawl/outputs";
import type { CrawlStatus } from "../../../shared/crawl/status";
import type { CrawlConfig } from "../../../shared/crawl/types";

export type PdfResult = { ok: true } | { ok: false; error: string };

const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim().slice(0, MAX_ERROR_CHARS);

/** The spec to build when a crawl ends: only a done or stopped crawl whose config asks for something. */
export function planAfterCrawl(end: { status: CrawlStatus | null }, config: CrawlConfig | null): OutputSpec | null {
  if ((end.status !== "done" && end.status !== "stopped") || config === null || !hasOutputs(config.outputs)) return null;
  return config.outputs;
}

/** What is written before the build starts: one pending entry per kind in the spec, no files yet. */
export function pendingEntries(spec: OutputSpec, now: number, crawlStatus: CrawlStatus): OutputEntry[] {
  const base = { files: [], state: "pending" as OutputState, errors: [], createdAt: now, crawlStatus, urlCount: 0 };
  const out: OutputEntry[] = [];
  if (spec.reportMd || spec.reportPdf) {
    out.push({ ...base, id: "report", kind: "report", formats: [...(spec.reportMd ? ["md"] : []), ...(spec.reportPdf ? ["pdf"] : [])], options: { all: false } });
  }
  if (spec.sitemap !== null) out.push({ ...base, id: "sitemap", kind: "sitemap", formats: [...spec.sitemap.formats], options: { all: spec.sitemap.all } });
  return out;
}

/** The spec that would give these entries again (a pending entry is rebuilt from what it says it was making). */
export function specOfEntries(entries: OutputEntry[]): OutputSpec {
  const report = entries.find((e) => e.kind === "report");
  const sitemap = entries.find((e) => e.kind === "sitemap");
  const formats = sitemap === undefined ? [] : parseSitemapFormats(sitemap.formats.join(","));
  return {
    reportMd: report?.formats.includes("md") === true,
    reportPdf: report?.formats.includes("pdf") === true,
    sitemap: sitemap !== undefined && formats.length > 0 ? { formats, all: sitemap.options.all } : null,
  };
}

/** The same entries, failed with one line each (a build that threw, ran too long or could not start). */
export function failEntries(entries: OutputEntry[], message: string): OutputEntry[] {
  return entries.map((e) => ({ ...e, state: "failed", files: [], errors: [oneLine(message)] }));
}

const settle = (e: OutputEntry): OutputEntry => ({ ...e, state: e.errors.length === 0 ? "ready" : e.files.length > 0 ? "partial" : "failed" });

/**
 * The built entries replace the manifest's by id. `pdf` is the print's outcome, or null when no PDF was asked for:
 * the report entry the builder returns lists report.pdf and is pending until then. A failed PDF drops the file from the
 * list and adds "pdf: <error>", so a good Markdown report beside it makes the entry partial, and a PDF-only one failed.
 */
export function mergeBuilt(m: OutputManifest, built: OutputEntry[], pdf: PdfResult | null): OutputManifest {
  let out = m;
  for (const b of built) {
    let e = b;
    if (b.kind === "report" && pdf !== null) {
      e = pdf.ok ? { ...b } : { ...b, files: b.files.filter((f) => f !== "report.pdf"), errors: [...b.errors, oneLine(`pdf: ${pdf.error}`)] };
      e = settle(e);
    }
    out = upsertEntry(out, e);
  }
  return out;
}

/** Crawls with a pending entry (a build the app quit in) whose crawl file still exists, with what to rebuild. */
export function pendingToResume(manifests: OutputManifest[], crawlFileExists: (crawlId: string) => boolean): { crawlId: string; kinds: OutputKind[]; spec: OutputSpec }[] {
  const out: { crawlId: string; kinds: OutputKind[]; spec: OutputSpec }[] = [];
  for (const m of manifests) {
    const pending = m.entries.filter((e) => e.state === "pending");
    if (pending.length === 0 || !crawlFileExists(m.crawlId)) continue;
    out.push({ crawlId: m.crawlId, kinds: OUTPUT_KINDS.filter((k) => pending.some((e) => e.kind === k)), spec: specOfEntries(pending) });
  }
  return out;
}

/** The second notification: which of the entries turned ready (a partial one counts). */
export function readyNotice(name: string, entries: OutputEntry[]): { title: string; body: string } {
  const kinds = OUTPUT_KINDS.filter((k) => entries.some((e) => e.kind === k && (e.state === "ready" || e.state === "partial")));
  return { title: "Outputs ready", body: `${name}: ${kinds.join(" and ")}` };
}
