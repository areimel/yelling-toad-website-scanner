import { describe, expect, it } from "vitest";
import { writeSitemapXml } from "../../electron/features/outputs/sitemapXml";
import { buildTree } from "../../electron/features/outputs/sitemapTree";
import { sitemapCsvLines, writeSitemapJson, writeSitemapMd } from "../../electron/features/outputs/sitemapText";
import type { CrawlFacts, SitemapPage } from "../../electron/features/outputs/outputModel";
import { TEST_CONFIG } from "../engine/engineHelpers";

const O = "https://example.com";
function page(path: string, o: Partial<SitemapPage> = {}): SitemapPage {
  return { id: 1, url: O + path, origin: O, path, depth: path.split("/").filter(Boolean).length, title: null, status: 200, indexable: true,
    indexReason: "ok", inlinks: 0, lastModified: null, ...o };
}
const facts: CrawlFacts = { crawlId: "c", startUrl: O + "/", siteOrigin: O, mode: "raw", status: "done", startedAt: 0, finishedAt: 1, config: TEST_CONFIG };

describe("sitemap writers", () => {
  it("splits by URL count with an index", () => {
    const files = writeSitemapXml([1, 2, 3, 4, 5].map((i) => page(`/p${i}`)), O, { maxUrls: 2, maxBytes: 1e9 });
    expect(files.map((f) => f.name)).toEqual(["sitemap-1.xml", "sitemap-2.xml", "sitemap-3.xml", "sitemap.xml"]);
    expect(files[3]?.text).toContain(`<loc>${O}/sitemap-2.xml</loc>`);
  });

  it("splits by size", () => {
    const files = writeSitemapXml([page("/a"), page("/b"), page("/c")], O, { maxUrls: 100, maxBytes: 200 });
    expect(files.length).toBeGreaterThan(2);
  });

  it("escapes URLs and writes lastmod only when set", () => {
    const [f] = writeSitemapXml([page("/a?x=1&y=2", { lastModified: "2026-11-02" }), page("/b")], O);
    expect(f?.text).toContain("/a?x=1&amp;y=2");
    expect(f?.text).not.toContain("x=1&y");
    expect(f?.text.match(/<lastmod>/g)?.length).toBe(1);
  });

  it("writes a valid empty urlset", () => {
    const files = writeSitemapXml([], O);
    expect(files).toHaveLength(1);
    expect(files[0]?.text).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(files[0]?.text).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect(files[0]?.text).toMatch(/<\/urlset>/);
    expect(files[0]?.text).not.toContain("<url>");
  });

  it("builds a tree with folder nodes", () => {
    const tree = buildTree([page("/"), page("/blog/"), page("/blog/a"), page("/docs/x/y")]);
    expect(tree).toHaveLength(1);
    expect(tree[0]?.count).toBe(4);
    const docs = tree[0]?.children.find((c) => c.segment === "docs");
    expect(docs?.url).toBeNull();
    expect(docs?.count).toBe(1);
    expect(tree[0]?.url).toBe(O + "/");
  });

  it("escapes hostile text in Markdown, CSV and JSON", () => {
    const hostile = page("/h", { title: "*bold* | [x](y)\n# head\r\n]]><script>&", url: O + "/h(1)" });
    const md = writeSitemapMd(buildTree([hostile]), facts, 0);
    expect(md).toContain("\\*bold\\* \\| \\[x\\]");
    expect(md).not.toMatch(/\n# head/);
    expect(md).not.toContain("<script>");
    expect(md).toContain("%28");
    const csv = [...sitemapCsvLines([page("/c", { title: "=HYPERLINK(\"x\")" })])].join("");
    expect(csv.startsWith("\ufeffurl,path,depth,title")).toBe(true);
    expect(csv).toContain("\"'=HYPERLINK");
    const json = JSON.parse(writeSitemapJson([hostile], facts, 0)) as { pages: { title: string }[]; crawlId: string };
    expect(json.pages[0]?.title).toContain("<script>");
    expect(json.crawlId).toBe("c");
  });

  it("writes an empty tree with a note", () => {
    expect(writeSitemapMd([], facts, 0)).toContain("No pages");
    expect([...sitemapCsvLines([])]).toHaveLength(1);
  });
});
