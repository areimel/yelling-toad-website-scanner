import { describe, expect, it } from "vitest";
import { defaultCrawlSettings } from "../../shared/crawl/crawlSettings";
import { clampCrawl, crawlSettingsChanged, parseCrawlNumber, parseUserAgent, rangeHint } from "../../renderer/settings/crawlSectionModel";

describe("crawl section model", () => {
  it("clamps and rounds into the allowed range", () => {
    expect(clampCrawl("crawlConcurrency", 0)).toBe(1);
    expect(clampCrawl("crawlConcurrency", 99)).toBe(20);
    expect(clampCrawl("crawlDelayMs", 12.6)).toBe(13);
  });
  it("parses typed numbers and rejects anything else", () => {
    expect(parseCrawlNumber("crawlTimeoutMs", " 500 ")).toBe(1000);
    expect(parseCrawlNumber("crawlMaxDepth", "0")).toBe(0);
    for (const bad of ["", "  ", "abc", "1e3", "5 px"]) expect(parseCrawlNumber("crawlDelayMs", bad)).toBeNull();
  });
  it("describes the range", () => {
    expect(rangeHint("crawlConcurrency")).toBe("From 1 to 20.");
    expect(rangeHint("crawlMaxUrls", true)).toBe("0 means no limit, otherwise up to 10,000,000.");
  });
  it("keeps the saved user agent when the field is empty and cuts long ones", () => {
    expect(parseUserAgent("   ")).toBeNull();
    expect(parseUserAgent(` ${"a".repeat(300)} `)?.length).toBe(200);
  });
  it("notices a change from the defaults", () => {
    expect(crawlSettingsChanged(defaultCrawlSettings())).toBe(false);
    expect(crawlSettingsChanged({ ...defaultCrawlSettings(), crawlSubdomains: true })).toBe(true);
  });
});
