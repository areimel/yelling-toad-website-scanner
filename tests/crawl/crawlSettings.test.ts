import { describe, expect, it } from "vitest";
import {
  CRAWL_LIMITS, CRAWL_SETTING_KEYS, DEFAULT_USER_AGENT, defaultCrawlSettings, healCrawlSettingsPatch, toCrawlConfig,
} from "../../shared/crawl/crawlSettings";
import { isCrawlConfig } from "../../shared/crawl/protocol";

describe("crawl settings", () => {
  it("defaults cover every key and sit inside the limits", () => {
    const d = defaultCrawlSettings();
    expect(Object.keys(d).sort()).toEqual([...CRAWL_SETTING_KEYS].sort());
    for (const [key, { min, max }] of Object.entries(CRAWL_LIMITS)) {
      const value = d[key as keyof typeof CRAWL_LIMITS];
      expect(value, key).toBeGreaterThanOrEqual(min);
      expect(value, key).toBeLessThanOrEqual(max);
    }
    expect(d.crawlUserAgent).toBe(DEFAULT_USER_AGENT);
    expect(healCrawlSettingsPatch({ ...d })).toEqual(d);
  });

  it("clamps and rounds numbers", () => {
    expect(healCrawlSettingsPatch({ crawlConcurrency: 99, crawlDelayMs: -5, crawlTimeoutMs: 10, crawlMaxDepth: 2.6 }))
      .toEqual({ crawlConcurrency: 20, crawlDelayMs: 0, crawlTimeoutMs: 1000, crawlMaxDepth: 3 });
  });

  it("omits wrong types and unknown keys", () => {
    expect(healCrawlSettingsPatch({
      crawlConcurrency: "5", crawlDelayMs: Number.NaN, crawlMaxUrls: Infinity, crawlRespectRobots: "yes",
      crawlUserAgent: 7, other: 1, crawlSubdomains: null,
    })).toEqual({});
  });

  it("keeps booleans", () => {
    expect(healCrawlSettingsPatch({ crawlRespectRobots: false, crawlFollowNofollow: true }))
      .toEqual({ crawlRespectRobots: false, crawlFollowNofollow: true });
  });

  it("cleans the user agent", () => {
    expect(healCrawlSettingsPatch({ crawlUserAgent: "  Bot/1.0\r\nX-Evil: 1\u0000 " })).toEqual({ crawlUserAgent: "Bot/1.0X-Evil: 1" });
    expect(healCrawlSettingsPatch({ crawlUserAgent: "a".repeat(300) }).crawlUserAgent).toHaveLength(200);
    expect(healCrawlSettingsPatch({ crawlUserAgent: " \t " })).toEqual({});
  });

  it("keeps the fetch switches and canonicalises the extensions", () => {
    expect(healCrawlSettingsPatch({ crawlPdfs: true, crawlFonts: false, crawlExtensions: " ZIP, .docx" }))
      .toEqual({ crawlPdfs: true, crawlFonts: false, crawlExtensions: "zip, docx" });
    expect(healCrawlSettingsPatch({ crawlExtensions: "" })).toEqual({ crawlExtensions: "" });
    expect(healCrawlSettingsPatch({ crawlExtensions: 5, crawlImages: "yes" })).toEqual({});
    const c = toCrawlConfig({ ...defaultCrawlSettings(), crawlImages: true, crawlExtensions: "zip, docx" });
    expect(c.fetchTypes).toEqual({ pdf: false, image: true, css: false, js: false, video: false, font: false, extensions: ["zip", "docx"] });
  });

  it("maps to a CrawlConfig", () => {
    const c = toCrawlConfig(defaultCrawlSettings());
    expect(c).toEqual({
      concurrency: 5, delayMs: 0, respectRobots: true, userAgent: DEFAULT_USER_AGENT, maxUrls: 0, maxDepth: 0,
      checkExternal: true, followNofollow: false, subdomains: false, timeoutMs: 20000, renderWaitMs: 2000,
      fetchTypes: { pdf: false, image: false, css: false, js: false, video: false, font: false, extensions: [] },
      outputs: { reportMd: false, reportPdf: false, sitemap: null },
    });
    expect(isCrawlConfig(c)).toBe(true);
  });

  it("output keys default off, heal their formats and map to the config", () => {
    const d = defaultCrawlSettings();
    expect(d).toMatchObject({ outputSitemapFormats: "xml, md", outputReportMd: false, outputReportPdf: false, outputSitemap: false, outputSitemapAll: false });
    expect(healCrawlSettingsPatch({ outputSitemapFormats: "csv,CSV,zip" }).outputSitemapFormats).toBe("csv");
    expect(toCrawlConfig({ ...d, outputSitemap: true }).outputs.sitemap).toEqual({ formats: ["xml", "md"], all: false });
    expect(toCrawlConfig(d).outputs.sitemap).toBeNull();
    expect(toCrawlConfig({ ...d, outputSitemap: true, outputSitemapFormats: "" }).outputs.sitemap).toBeNull();
  });
});
