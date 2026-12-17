import { describe, expect, it } from "vitest";
import { readCrawlFacts, readReportModel } from "../../electron/features/outputs/outputModel";
import { writeReportMd } from "../../electron/features/outputs/reportMd";
import { META_KEYS } from "../../electron/engine/schema";
import { TEST_CONFIG } from "../engine/engineHelpers";
import { addIssue, addUrl, emptyCrawlDb } from "../crawl/queryDb";

function model(files: string[]) {
  const db = emptyCrawlDb();
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run(META_KEYS.startUrl, "https://example.com/");
  meta.run(META_KEYS.config, JSON.stringify(TEST_CONFIG));
  addUrl(db, 1, "https://example.com/", { indexable: 1, index_reason: "ok", title: "Home" });
  addUrl(db, 2, "https://example.com/*bad*\n# x", { status: 404, indexable: 0 });
  addIssue(db, "status_4xx", 2);
  addIssue(db, "title_missing", 1);
  return readReportModel(db, readCrawlFacts(db, "c"), 0, files);
}

describe("writeReportMd", () => {
  it("has the headings and severity counts", () => {
    const md = writeReportMd(model(["sitemap.xml"]));
    expect(md).toContain("# Crawl report: example.com");
    for (const h of ["## Summary", "## Issues", "## Pages with the most issues", "## Sitemap"]) expect(md).toContain(h);
    expect(md).toContain("Errors (2)");
  });

  it("omits the sitemap section without files and escapes hostile text", () => {
    const md = writeReportMd(model([]));
    expect(md).not.toContain("## Sitemap");
    expect(md).toContain("\\*bad\\*");
    expect(md).not.toMatch(/\n# x/);
  });
});
