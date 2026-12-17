import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { readCrawlFacts, selectSitemapPages } from "../../electron/features/outputs/outputModel";
import { writeSitemapXml } from "../../electron/features/outputs/sitemapXml";
import { crawl, newSite } from "../engine/crawlRun";

describe("outputs from a real crawl", () => {
  it("lists the indexable pages and nothing else", async () => {
    const site = await newSite();
    const { path } = await crawl(site);
    const db = new DatabaseSync(path, { readOnly: true });
    const facts = readCrawlFacts(db, "0123456789abcdef");
    const pages = [...selectSitemapPages(db, facts, { all: false, xmlOnly: true })];
    db.close();
    const xml = writeSitemapXml(pages, facts.siteOrigin)[0]?.text ?? "";
    const has = (p: string) => xml.includes(`<loc>${site.url}${p}</loc>`);
    expect(has("/")).toBe(true);
    expect(has("/about")).toBe(true);
    for (const p of ["/noindex", "/gone", "/canon-other", "/r301", "/private/x"]) expect(has(p)).toBe(false);
  });
});
