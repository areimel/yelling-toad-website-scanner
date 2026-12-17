import { describe, expect, it } from "vitest";
import { META_KEYS } from "../../electron/engine/schema";
import { readReport, readSavedConfig, readSitemapOrigins, readSitemapRows, readTreeChildren } from "../../electron/features/outputs/outputRead";
import { NO_OUTPUTS } from "../../shared/crawl/outputs";
import { TEST_CONFIG } from "../engine/engineHelpers";
import { addIssue, addUrl, emptyCrawlDb } from "../crawl/queryDb";

const X = "https://example.com";
const page = { indexable: 1, index_reason: "ok" };

function siteDb() {
  const db = emptyCrawlDb();
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run(META_KEYS.startUrl, `${X}/`);
  meta.run(META_KEYS.mode, "raw");
  meta.run(META_KEYS.status, "done");
  meta.run(META_KEYS.config, JSON.stringify({ ...TEST_CONFIG, outputs: { reportMd: true, reportPdf: false, sitemap: null } }));
  addUrl(db, 1, `${X}/`, { ...page, title: "Home" });
  addUrl(db, 2, `${X}/blog/`, { ...page, title: "Blog" });
  addUrl(db, 3, `${X}/blog/hello`, { ...page, title: "Hello <b>world</b>" });
  addUrl(db, 4, `${X}/blog/hello/deep`, { ...page, title: "Deep" });
  addUrl(db, 5, `${X}/docs/intro`, { ...page, title: "Intro" });
  addUrl(db, 6, `${X}/noindex`, { indexable: 0, index_reason: "noindex", title: "Hidden" });
  addUrl(db, 7, `${X}/gone`, { status: 404, indexable: 0, index_reason: "client_error" });
  addUrl(db, 8, `${X}/style.css`, { kind: "css" });
  addUrl(db, 9, "https://other.org/x", { internal: 0, ...page });
  addUrl(db, 10, "http://localhost:3000/p", { ...page, title: "Local" });
  addUrl(db, 11, `${X}/q?a=1/2`, { ...page, title: "Query" });
  addUrl(db, 12, `${X}/50%_off`, { ...page, title: "Sale" });
  addUrl(db, 13, `${X}/500`, { ...page, title: "Five hundred" });
  addIssue(db, "title_missing", 3);
  return db;
}

describe("outputRead", () => {
  it("reads the saved config, or null", () => {
    expect(readSavedConfig(siteDb())?.outputs.reportMd).toBe(true);
    const db = emptyCrawlDb();
    expect(readSavedConfig(db)).toBeNull();
    db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)").run(META_KEYS.config, "{not json");
    expect(readSavedConfig(db)).toBeNull();
    expect(readSavedConfig(emptyCrawlDb())).toBeNull();
    expect(NO_OUTPUTS.reportMd).toBe(false);
  });

  it("reads the report model", () => {
    const m = readReport(siteDb(), "0123456789abcdef", 77, ["sitemap.xml"]);
    expect(m.generatedAt).toBe(77);
    expect(m.sitemapFiles).toEqual(["sitemap.xml"]);
    expect(m.facts.siteOrigin).toBe(X);
  });

  it("lists the sites with their home page", () => {
    expect(readSitemapOrigins(siteDb(), false)).toEqual([
      { origin: X, count: 8, url: `${X}/`, title: "Home" },
      { origin: "http://localhost:3000", count: 1, url: null, title: null },
    ]);
    expect(readSitemapOrigins(siteDb(), true).find((o) => o.origin === X)?.count).toBe(10);   // the noindex page and the 404 join
  });

  it("reads the children of the root, with counts and own pages", () => {
    const { nodes, more } = readTreeChildren(siteDb(), { all: false, origin: X, path: "/" });
    expect(more).toBe(0);
    const by = Object.fromEntries(nodes.map((n) => [n.segment, n]));
    expect(by.blog).toMatchObject({ path: "/blog", url: `${X}/blog/`, title: "Blog", count: 3, hasChildren: true });
    expect(by.docs).toMatchObject({ path: "/docs", url: null, title: null, count: 1, hasChildren: true });
    expect(by["q?a=1/2"]).toMatchObject({ count: 1, hasChildren: false });   // a query stays in its segment
    expect(by.noindex).toBeUndefined();                                       // not in the search-engine set
    expect(by["style.css"]).toBeUndefined();
    expect(readTreeChildren(siteDb(), { all: true, origin: X, path: "/" }).nodes.map((n) => n.segment)).toContain("noindex");
  });

  it("reads the children of a nested node, with or without a trailing slash", () => {
    const db = siteDb();
    const a = readTreeChildren(db, { all: false, origin: X, path: "/blog" });
    expect(a.nodes).toEqual([{ segment: "hello", path: "/blog/hello", url: `${X}/blog/hello`, title: "Hello <b>world</b>", count: 2, hasChildren: true }]);
    expect(readTreeChildren(db, { all: false, origin: X, path: "/blog/" })).toEqual(a);
    expect(readTreeChildren(db, { all: false, origin: X, path: "/blog/hello" }).nodes.map((n) => n.segment)).toEqual(["deep"]);
    expect(readTreeChildren(db, { all: false, origin: X, path: "/blog/hello/deep" })).toEqual({ nodes: [], more: 0 });
    expect(readTreeChildren(db, { all: false, origin: "https://nope.test", path: "/" })).toEqual({ nodes: [], more: 0 });
  });

  it("does not leak into a sibling that shares a prefix", () => {
    const db = emptyCrawlDb();
    addUrl(db, 1, `${X}/blog/a`, page);
    addUrl(db, 2, `${X}/blogger/b`, page);
    expect(readTreeChildren(db, { all: false, origin: X, path: "/blog" }).nodes.map((n) => n.segment)).toEqual(["a"]);
  });

  it("returns 500 children and counts the rest", () => {
    const db = emptyCrawlDb();
    for (let i = 0; i < 600; i++) addUrl(db, i + 1, `${X}/many/p${String(i).padStart(3, "0")}`, page);
    const r = readTreeChildren(db, { all: false, origin: X, path: "/many" });
    expect(r.nodes).toHaveLength(500);
    expect(r.more).toBe(100);
    expect(r.nodes[0]?.segment).toBe("p000");
  });

  it("pages the rows and escapes the search", () => {
    const db = siteDb();
    const all = readSitemapRows(db, { all: false, offset: 0, limit: 500, search: "" });
    expect(all.total).toBe(9);
    expect(all.rows.map((r) => r.url)).toEqual([...all.rows.map((r) => r.url)].sort());
    const paged = readSitemapRows(db, { all: false, offset: 2, limit: 2, search: "" });
    expect(paged.total).toBe(9);
    expect(paged.rows.map((r) => r.url)).toEqual(all.rows.slice(2, 4).map((r) => r.url));
    // % and _ are literal: "50%_off" matches one page, not "500"
    expect(readSitemapRows(db, { all: false, offset: 0, limit: 50, search: "50%_off" }).rows.map((r) => r.url)).toEqual([`${X}/50%_off`]);
    expect(readSitemapRows(db, { all: false, offset: 0, limit: 50, search: "%" }).total).toBe(1);
    expect(readSitemapRows(db, { all: false, offset: 0, limit: 50, search: "_" }).total).toBe(1);
    expect(readSitemapRows(db, { all: false, offset: 0, limit: 50, search: "'; DROP TABLE urls; --" })).toEqual({ rows: [], total: 0 });
    expect(readSitemapRows(db, { all: false, offset: 0, limit: 50, search: "hello" }).rows[0]?.title).toBe("Hello <b>world</b>");   // title match
    expect(readSitemapRows(db, { all: true, offset: 0, limit: 50, search: "noindex" }).rows[0]).toMatchObject({ indexable: false, indexReason: "noindex" });
  });
});
