import {
  outputSpecOf, SITEMAP_FORMATS, SITEMAP_FORMAT_LABELS, type OutputKey, type OutputSpec, type SitemapFormat,
} from "../../../shared/crawl/outputs";
import type { CrawlSettings } from "../../../shared/crawl/crawlSettings";

export type OutputBoxId = "reportMd" | "reportPdf" | "sitemap";
export interface OutputBox { id: OutputBoxId; label: string; hint: string }

export const OUTPUT_BOXES: readonly OutputBox[] = [
  { id: "reportMd", label: "Markdown report", hint: "Write a Markdown report when the crawl ends." },
  { id: "reportPdf", label: "PDF report", hint: "Write a PDF report when the crawl ends." },
  { id: "sitemap", label: "Sitemap", hint: "Write a sitemap when the crawl ends." },
];

export interface FormatBox { id: SitemapFormat; label: string }
export const FORMAT_BOXES: readonly FormatBox[] = SITEMAP_FORMATS.map((id) => ({ id, label: SITEMAP_FORMAT_LABELS[id] }));

export const OUTPUT_HINTS = {
  formats: "Sitemap formats",
  all: "Include non-indexable pages",
  allHint: "Adds every crawled page to the Markdown, CSV and JSON files. sitemap.xml always lists only indexable pages.",
} as const;

/** What ticking Sitemap starts with. */
export const DEFAULT_SITEMAP_FORMATS: readonly SitemapFormat[] = ["xml", "md"];

export const settingsToSpec: (s: Pick<CrawlSettings, OutputKey>) => OutputSpec = outputSpecOf;

/** The settings patch for a spec. A spec with no sitemap leaves the saved formats alone, so ticking it again keeps them. */
export function specToSettings(spec: OutputSpec): Partial<Pick<CrawlSettings, OutputKey>> {
  const patch: Partial<Pick<CrawlSettings, OutputKey>> = {
    outputReportMd: spec.reportMd, outputReportPdf: spec.reportPdf, outputSitemap: spec.sitemap !== null,
  };
  if (spec.sitemap) {
    patch.outputSitemapFormats = spec.sitemap.formats.join(", ");
    patch.outputSitemapAll = spec.sitemap.all;
  }
  return patch;
}

export function isBoxOn(spec: OutputSpec, id: OutputBoxId): boolean {
  return id === "sitemap" ? spec.sitemap !== null : spec[id];
}

export function setBox(spec: OutputSpec, id: OutputBoxId, on: boolean): OutputSpec {
  if (id !== "sitemap") return { ...spec, [id]: on };
  if (!on) return { ...spec, sitemap: null };
  return { ...spec, sitemap: spec.sitemap ?? { formats: [...DEFAULT_SITEMAP_FORMATS], all: false } };
}

/** Unticking the last format turns the sitemap off. */
export function setFormat(spec: OutputSpec, format: SitemapFormat, on: boolean): OutputSpec {
  if (!spec.sitemap) return spec;
  const formats = SITEMAP_FORMATS.filter((f) => (f === format ? on : spec.sitemap!.formats.includes(f)));
  return { ...spec, sitemap: formats.length === 0 ? null : { ...spec.sitemap, formats } };
}

export function setAll(spec: OutputSpec, all: boolean): OutputSpec {
  return spec.sitemap ? { ...spec, sitemap: { ...spec.sitemap, all } } : spec;
}
