// What a crawl makes when it ends: sitemaps and a report. The spec is part of the crawl's config snapshot.
import type { CrawlSettings } from "./crawlSettings";

export const SITEMAP_FORMATS = ["xml", "md", "csv", "json"] as const;
export type SitemapFormat = (typeof SITEMAP_FORMATS)[number];
export const REPORT_FORMATS = ["md", "pdf"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];
export const OUTPUT_KINDS = ["report", "sitemap"] as const;
export type OutputKind = (typeof OUTPUT_KINDS)[number];

export const SITEMAP_FORMAT_LABELS: Record<SitemapFormat, string> = { xml: "XML", md: "Markdown", csv: "CSV", json: "JSON" };

export interface OutputSpec {
  reportMd: boolean;
  reportPdf: boolean;
  sitemap: { formats: SitemapFormat[]; all: boolean } | null;
}

export const NO_OUTPUTS: OutputSpec = { reportMd: false, reportPdf: false, sitemap: null };

export type OutputKey = "outputReportMd" | "outputReportPdf" | "outputSitemap" | "outputSitemapAll" | "outputSitemapFormats";

export function hasOutputs(s: OutputSpec): boolean {
  return s.reportMd || s.reportPdf || s.sitemap !== null;
}

/** Comma or space separated ids; known ones only, in catalogue order, once each. */
export function parseSitemapFormats(text: string): SitemapFormat[] {
  const given = new Set(text.toLowerCase().split(/[\s,]+/).filter((t) => t !== ""));
  return SITEMAP_FORMATS.filter((f) => given.has(f));
}

export function cleanSitemapFormats(text: string): string {
  return parseSitemapFormats(text).join(", ");
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function isSitemap(x: unknown): x is { formats: SitemapFormat[]; all: boolean } {
  return isObj(x) && typeof x.all === "boolean" && Array.isArray(x.formats)
    && x.formats.every((f) => (SITEMAP_FORMATS as readonly unknown[]).includes(f));
}

export function isOutputSpec(x: unknown): x is OutputSpec {
  return isObj(x) && typeof x.reportMd === "boolean" && typeof x.reportPdf === "boolean"
    && (x.sitemap === null || isSitemap(x.sitemap));
}

/** Anything invalid is "make nothing"; a sitemap with no valid format is dropped. */
export function healOutputSpec(x: unknown): OutputSpec {
  if (!isObj(x)) return { ...NO_OUTPUTS };
  let sitemap: OutputSpec["sitemap"] = null;
  if (isObj(x.sitemap) && Array.isArray(x.sitemap.formats)) {
    const formats = SITEMAP_FORMATS.filter((f) => (x.sitemap as { formats: unknown[] }).formats.includes(f));
    if (formats.length > 0) sitemap = { formats, all: (x.sitemap as { all: unknown }).all === true };
  }
  return { reportMd: x.reportMd === true, reportPdf: x.reportPdf === true, sitemap };
}

export function outputSpecOf(s: Pick<CrawlSettings, OutputKey>): OutputSpec {
  const formats = parseSitemapFormats(s.outputSitemapFormats);
  return {
    reportMd: s.outputReportMd,
    reportPdf: s.outputReportPdf,
    sitemap: s.outputSitemap && formats.length > 0 ? { formats, all: s.outputSitemapAll } : null,
  };
}
