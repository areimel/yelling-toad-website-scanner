import { describe, expect, it } from "vitest";
import { META_KEYS } from "../../electron/engine/schema";
import { readCrawlFacts, readReportModel, selectSitemapPages } from "../../electron/features/outputs/outputModel";
import { TEST_CONFIG } from "../engine/engineHelpers";
import { addIssue, addUrl, emptyCrawlDb } from "../crawl/queryDb";

function redirectDb() {
  const db = emptyCrawlDb();
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run(META_KEYS.startUrl, "http://example.com/");
  meta.run(META_KEYS.mode, "raw");
  meta.run(META_KEYS.status, "done");
  meta.run(META_KEYS.config, JSON.stringify(TEST_CONFIG));
  const page = { indexable: 1, index_reason: "ok" };
  addUrl(db, 1, "http://example.com/", { status: 301, kind: null, redirect_to: 2 });
  addUrl(db, 2, "https://www.example.com/", { ...page, title: "Home" });
  addUrl(db, 3, "https://www.example.com/a", { ...page, title: "A" });
  addUrl(db, 4, "https://www.example.com/gone", { status: 404, indexable: 0, index_reason: "client_error" });
  addUrl(db, 5, "https://www.example.com/noindex", { indexable: 0, index_reason: "noindex" });
  addUrl(db, 6, "https://www.example.com/canon", { indexable: 0, index_reason: "canonicalised" });
  addUrl(db, 7, "http://example.com/x", { ...page });
  addUrl(db, 8, "https://www.example.com/s.css", { kind: "css" });
  return db;
}

describe("outputs model", () => {
  it("takes the site origin from where the start URL ends", () => {
    const db = redirectDb();
    expect(readCrawlFacts(db, "c1").siteOrigin).toBe("https://www.example.com");
  });

  it("lists only indexable pages of the site's origin for XML", () => {
    const db = redirectDb();
    const facts = readCrawlFacts(db, "c1");
    const urls = [...selectSitemapPages(db, facts, { all: false, xmlOnly: true })].map((p) => p.url);
    expect(urls).toEqual(["https://www.example.com/", "https://www.example.com/a"]);
    const all = [...selectSitemapPages(db, facts, { all: true, xmlOnly: false })];
    expect(all.map((p) => p.url)).toContain("http://example.com/x");
    expect(all.find((p) => p.status === 404)?.indexReason).toBe("client_error");
    expect(all.some((p) => p.url.endsWith(".css"))).toBe(false);
  });

  it("reads Last-Modified as a date, or null", () => {
    const db = redirectDb();
    db.prepare("INSERT INTO responses (url_id, headers) VALUES (2, ?), (3, ?)")
      .run('[["Content-Type","text/html"],["Last-Modified","Mon, 02 Nov 2026 10:00:00 GMT"]]', '[["last-modified","garbage"]]');
    db.prepare("INSERT INTO responses (url_id, headers) VALUES (5, ?)").run("not json");
    const pages = [...selectSitemapPages(db, readCrawlFacts(db, "c1"), { all: true, xmlOnly: true })];
    expect(pages.find((p) => p.id === 2)?.lastModified).toBe("2026-11-02");
    expect(pages.find((p) => p.id === 3)?.lastModified).toBeNull();
    expect(pages.find((p) => p.id === 5)?.lastModified).toBeNull();
  });

  it("builds a report model with capped examples and top pages", () => {
    const db = redirectDb();
    for (let i = 0; i < 30; i++) {
      addUrl(db, 100 + i, `https://www.example.com/p${i}`, { indexable: 1, index_reason: "ok" });
      addIssue(db, "title_missing", 100 + i);
      addIssue(db, "desc_missing", 100 + i);
    }
    const m = readReportModel(db, readCrawlFacts(db, "c1"), 0, ["sitemap.xml"]);
    const issue = m.issues.find((i) => i.id === "title_missing");
    expect(issue?.count).toBe(30);
    expect(issue?.examples.length).toBe(5);
    expect(m.topPages.length).toBe(10);
    expect(m.otherOriginPages).toBe(1);
    expect(m.statusClasses.find((c) => c.cls === "4xx")?.count).toBe(1);
  });
});
