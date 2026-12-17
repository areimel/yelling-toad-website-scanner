import { describe, expect, it } from "vitest";
import { defaultCrawlSettings } from "../../shared/crawl/crawlSettings";
import { NO_OUTPUTS, type OutputSpec } from "../../shared/crawl/outputs";
import {
  FORMAT_BOXES, OUTPUT_BOXES, setAll, setBox, setFormat, settingsToSpec, specToSettings,
} from "../../renderer/components/crawl/outputRowModel";

const roundTrip = (spec: OutputSpec) => settingsToSpec({ ...defaultCrawlSettings(), ...specToSettings(spec) });

describe("output row model", () => {
  it("labels the boxes", () => {
    expect(OUTPUT_BOXES.map((b) => b.label)).toEqual(["Markdown report", "PDF report", "Sitemap"]);
    expect(FORMAT_BOXES.map((b) => b.label)).toEqual(["XML", "Markdown", "CSV", "JSON"]);
  });
  it("round-trips through settings", () => {
    const specs: OutputSpec[] = [
      NO_OUTPUTS,
      { reportMd: true, reportPdf: true, sitemap: null },
      { reportMd: false, reportPdf: true, sitemap: { formats: ["xml", "csv"], all: true } },
    ];
    for (const s of specs) expect(roundTrip(s)).toEqual(s);
  });
  it("ticks Sitemap on with xml and md", () => {
    expect(setBox(NO_OUTPUTS, "sitemap", true).sitemap).toEqual({ formats: ["xml", "md"], all: false });
    expect(setBox(setBox(NO_OUTPUTS, "sitemap", true), "sitemap", false).sitemap).toBeNull();
  });
  it("unticking the last format turns the sitemap off", () => {
    let s = setBox(NO_OUTPUTS, "sitemap", true);
    s = setFormat(s, "xml", false);
    expect(s.sitemap?.formats).toEqual(["md"]);
    expect(setFormat(s, "md", false).sitemap).toBeNull();
    expect(roundTrip(setFormat(s, "md", false)).sitemap).toBeNull();
  });
  it("keeps formats in catalogue order and sets the all option", () => {
    let s = setBox(NO_OUTPUTS, "sitemap", true);
    s = setFormat(s, "json", true);
    s = setFormat(s, "csv", true);
    expect(s.sitemap?.formats).toEqual(["xml", "md", "csv", "json"]);
    expect(setAll(s, true).sitemap?.all).toBe(true);
    expect(setAll(NO_OUTPUTS, true)).toEqual(NO_OUTPUTS);
  });
});
