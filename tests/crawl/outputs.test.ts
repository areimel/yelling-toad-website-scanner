import { describe, expect, it } from "vitest";
import { cleanSitemapFormats, hasOutputs, healOutputSpec, isOutputSpec, NO_OUTPUTS, parseSitemapFormats } from "../../shared/crawl/outputs";

describe("output spec", () => {
  it("parses formats in catalogue order, known and unique", () => {
    expect(parseSitemapFormats("JSON, xml,xml  csv, pdf")).toEqual(["xml", "csv", "json"]);
    expect(cleanSitemapFormats("json,md")).toBe("md, json");
  });
  it("heals anything invalid to nothing", () => {
    expect(healOutputSpec({ reportMd: true, sitemap: { formats: ["nope"], all: true } }))
      .toEqual({ reportMd: true, reportPdf: false, sitemap: null });
    expect(healOutputSpec("x")).toEqual(NO_OUTPUTS);
    expect(healOutputSpec({ reportPdf: true, sitemap: { formats: ["json", "xml"], all: true } }).sitemap)
      .toEqual({ formats: ["xml", "json"], all: true });
  });
  it("knows what is on", () => {
    expect(hasOutputs(NO_OUTPUTS)).toBe(false);
    expect(hasOutputs({ ...NO_OUTPUTS, reportPdf: true })).toBe(true);
    expect(isOutputSpec({})).toBe(false);
    expect(isOutputSpec(NO_OUTPUTS)).toBe(true);
  });
});
