import { describe, expect, it } from "vitest";
import { readCrawlFacts, readReportModel } from "../../electron/features/outputs/outputModel";
import { FONT_BUDGET_CHARS, writeReportHtml } from "../../electron/features/outputs/reportHtml";
import { META_KEYS } from "../../electron/engine/schema";
import { TEST_CONFIG } from "../engine/engineHelpers";
import { addIssue, addUrl, emptyCrawlDb } from "../crawl/queryDb";

function model(title = "Home") {
  const db = emptyCrawlDb();
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run(META_KEYS.startUrl, "https://example.com/");
  meta.run(META_KEYS.config, JSON.stringify(TEST_CONFIG));
  addUrl(db, 1, "https://example.com/", { indexable: 1, index_reason: "ok", title });
  addUrl(db, 2, "https://example.com/<script>alert(1)</script>?a=1&b=2", { status: 404, indexable: 0 });
  addIssue(db, "status_4xx", 2);
  addIssue(db, "title_missing", 1);
  return readReportModel(db, readCrawlFacts(db, "c"), 0, ["sitemap.xml"]);
}

describe("writeReportHtml", () => {
  it("has the CSP, the sections and no script", () => {
    const html = writeReportHtml(model());
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">`);
    for (const h of ["Summary", "Issues", "Pages with the most issues", "Sitemap"]) expect(html).toContain(`>${h}</h2>`);
    expect(html).not.toContain("<script");
  });
  it("escapes hostile crawled text", () => {
    const html = writeReportHtml(model("</style><script>alert(1)</script>"));
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("a=1&amp;b=2");
  });
  it("embeds fonts when small and omits them over the budget", () => {
    const small = writeReportHtml(model(), { regular: "AAAA", condensed: "BBBB" });
    expect(small).toContain("data:font/woff2;base64,AAAA");
    const big = writeReportHtml(model(), { regular: "A".repeat(FONT_BUDGET_CHARS + 1) });
    expect(big).not.toContain("base64,");
    expect(writeReportHtml(model()).length).toBeLessThan(1_600_000);
  });
});
