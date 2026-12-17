// The crawl settings: scalar keys meant to sit beside the app settings (shared/settings.ts wires them in later).
// A crawl snapshots them into its meta.config as a CrawlConfig when it starts.
import { cleanExtensions, parseExtensions } from "./fetchTypes";
import { cleanSitemapFormats, outputSpecOf } from "./outputs";
import type { CrawlConfig } from "./types";

export interface CrawlSettings {
  crawlConcurrency: number;
  crawlDelayMs: number;
  crawlRespectRobots: boolean;
  crawlUserAgent: string;
  crawlMaxUrls: number;        // 0 = no limit
  crawlMaxDepth: number;       // 0 = no limit
  crawlCheckExternal: boolean;
  crawlFollowNofollow: boolean;
  crawlSubdomains: boolean;
  crawlTimeoutMs: number;
  crawlRenderWaitMs: number;
  crawlPdfs: boolean;
  crawlImages: boolean;
  crawlCss: boolean;
  crawlJs: boolean;
  crawlVideos: boolean;
  crawlFonts: boolean;
  crawlExtensions: string;     // "zip, docx": other file types to fetch, canonical form
  outputReportMd: boolean;     // outputs a crawl makes when it ends (shared/crawl/outputs.ts)
  outputReportPdf: boolean;
  outputSitemap: boolean;
  outputSitemapAll: boolean;   // list every internal page, not only the indexable ones
  outputSitemapFormats: string; // "xml, md": canonical form
}

export const CRAWL_SETTING_KEYS = [
  "crawlConcurrency", "crawlDelayMs", "crawlRespectRobots", "crawlUserAgent", "crawlMaxUrls", "crawlMaxDepth",
  "crawlCheckExternal", "crawlFollowNofollow", "crawlSubdomains", "crawlTimeoutMs", "crawlRenderWaitMs",
  "crawlPdfs", "crawlImages", "crawlCss", "crawlJs", "crawlVideos", "crawlFonts", "crawlExtensions",
  "outputReportMd", "outputReportPdf", "outputSitemap", "outputSitemapAll", "outputSitemapFormats",
] as const satisfies readonly (keyof CrawlSettings)[];

type NumericKey = { [K in keyof CrawlSettings]: CrawlSettings[K] extends number ? K : never }[keyof CrawlSettings];
type BooleanKey = { [K in keyof CrawlSettings]: CrawlSettings[K] extends boolean ? K : never }[keyof CrawlSettings];

/** Inclusive integer range per numeric key, for the heal and the settings form. */
export const CRAWL_LIMITS: Record<NumericKey, { min: number; max: number }> = {
  crawlConcurrency: { min: 1, max: 20 },
  crawlDelayMs: { min: 0, max: 10_000 },
  crawlMaxUrls: { min: 0, max: 10_000_000 },
  crawlMaxDepth: { min: 0, max: 1000 },
  crawlTimeoutMs: { min: 1000, max: 120_000 },
  crawlRenderWaitMs: { min: 0, max: 30_000 },
};

export const CRAWL_USER_AGENT_MAX = 200;
export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (compatible; YellingToad/1.0; +https://github.com/areimel/yelling-toad-website-scanner)";

const NUMERIC_KEYS = Object.keys(CRAWL_LIMITS) as NumericKey[];
const BOOLEAN_KEYS: readonly BooleanKey[] = [
  "crawlRespectRobots", "crawlCheckExternal", "crawlFollowNofollow", "crawlSubdomains",
  "crawlPdfs", "crawlImages", "crawlCss", "crawlJs", "crawlVideos", "crawlFonts",
  "outputReportMd", "outputReportPdf", "outputSitemap", "outputSitemapAll",
];

export function defaultCrawlSettings(): CrawlSettings {
  return {
    crawlConcurrency: 5,
    crawlDelayMs: 0,
    crawlRespectRobots: true,
    crawlUserAgent: DEFAULT_USER_AGENT,
    crawlMaxUrls: 0,
    crawlMaxDepth: 0,
    crawlCheckExternal: true,
    crawlFollowNofollow: false,
    crawlSubdomains: false,
    crawlTimeoutMs: 20_000,
    crawlRenderWaitMs: 2000,
    crawlPdfs: false,
    crawlImages: false,
    crawlCss: false,
    crawlJs: false,
    crawlVideos: false,
    crawlFonts: false,
    crawlExtensions: "",
    outputReportMd: false,
    outputReportPdf: false,
    outputSitemap: false,
    outputSitemapAll: false,
    outputSitemapFormats: "xml, md",
  };
}

/** Control characters (C0, DEL, C1) and the Unicode line and paragraph separators. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

/**
 * Keeps only valid keys. Numbers must be finite: they are rounded and clamped into CRAWL_LIMITS. Booleans must be
 * booleans. Extensions are any string, stored canonical (empty is kept, it clears the list). The user agent has control characters removed, is trimmed and cut to 200; empty after that is dropped.
 * Any other key or type is omitted.
 */
export function healCrawlSettingsPatch(raw: Record<string, unknown>): Partial<CrawlSettings> {
  const out: Partial<CrawlSettings> = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const key of NUMERIC_KEYS) {
    const x = raw[key];
    if (typeof x !== "number" || !Number.isFinite(x)) continue;
    const { min, max } = CRAWL_LIMITS[key];
    out[key] = Math.min(max, Math.max(min, Math.round(x)));
  }
  for (const key of BOOLEAN_KEYS) {
    const x = raw[key];
    if (typeof x === "boolean") out[key] = x;
  }
  const ua = raw.crawlUserAgent;
  if (typeof ua === "string") {
    const clean = ua.replace(CONTROL, "").trim().slice(0, CRAWL_USER_AGENT_MAX).trim();
    if (clean !== "") out.crawlUserAgent = clean;
  }
  const ext = raw.crawlExtensions;
  if (typeof ext === "string") out.crawlExtensions = cleanExtensions(ext);
  const fm = raw.outputSitemapFormats;
  if (typeof fm === "string") out.outputSitemapFormats = cleanSitemapFormats(fm);
  return out;
}

export function toCrawlConfig(s: CrawlSettings): CrawlConfig {
  return {
    concurrency: s.crawlConcurrency,
    delayMs: s.crawlDelayMs,
    respectRobots: s.crawlRespectRobots,
    userAgent: s.crawlUserAgent,
    maxUrls: s.crawlMaxUrls,
    maxDepth: s.crawlMaxDepth,
    checkExternal: s.crawlCheckExternal,
    followNofollow: s.crawlFollowNofollow,
    subdomains: s.crawlSubdomains,
    timeoutMs: s.crawlTimeoutMs,
    renderWaitMs: s.crawlRenderWaitMs,
    fetchTypes: {
      pdf: s.crawlPdfs, image: s.crawlImages, css: s.crawlCss, js: s.crawlJs, video: s.crawlVideos, font: s.crawlFonts,
      extensions: parseExtensions(s.crawlExtensions),
    },
    outputs: outputSpecOf(s),
  };
}
