import { describe, expect, it } from "vitest";
import { queryLinks, queryUrl, typeClause } from "../../electron/features/crawl/crawlDetail";
import { addLink, sampleCrawlDb } from "./queryDb";

const db = sampleCrawlDb();
const L = { offset: 0, limit: 100 };

describe("queryUrl", () => {
  it("returns null for an unknown id", () => {
    expect(queryUrl(db, 999)).toBeNull();
  });

  it("decodes a page, its headers and its issues", () => {
    const d = queryUrl(db, 1)!;
    expect(d).toMatchObject({
      id: 1, url: "https://example.com/", host: "example.com", internal: true, state: 2, depth: 0, foundFrom: null,
      foundFromUrl: null, status: 200, statusText: "OK", kind: "html", title: "Home", titleLen: 4, indexable: true,
      indexReason: "ok", inlinks: 2, rendered: false, error: null, redirectChain: [],
      headers: [["content-type", "text/html"], ["server", "toad"]],
      issues: ["broken_internal_link"],
    });
    expect(queryUrl(db, 2)!.foundFromUrl).toBe("https://example.com/");
  });

  it("tolerates bad header JSON and missing rows", () => {
    expect(queryUrl(db, 2)!.headers).toEqual([]);
    expect(queryUrl(db, 3)!.headers).toEqual([]);
  });

  it("decodes errors, nulls and external urls", () => {
    expect(queryUrl(db, 15)).toMatchObject({ status: null, error: "dns", kind: null, indexable: null });
    expect(queryUrl(db, 21)).toMatchObject({ internal: false });
    expect(queryUrl(db, 14)).toMatchObject({ state: 3, indexable: false, indexReason: "blocked_robots" });
  });

  it("follows a redirect chain", () => {
    expect(queryUrl(db, 6)!.redirectChain).toEqual([
      { url: "https://example.com/r1", status: 301 }, { url: "https://example.com/r2", status: 301 },
      { url: "https://example.com/final", status: 200 },
    ]);
    expect(queryUrl(db, 8)!.redirectChain).toEqual([]);
  });

  it("stops at a loop", () => {
    expect(queryUrl(db, 9)!.redirectChain).toEqual([
      { url: "https://example.com/loopA", status: 301 }, { url: "https://example.com/loopB", status: 301 },
    ]);
  });

  it("stops at 20 entries and shows an unresolved target", () => {
    const long = sampleCrawlDb();
    for (let i = 100; i < 130; i++) {
      long.prepare("INSERT INTO urls (id, url, host, internal, state, status, redirect_to) VALUES (?, ?, 'x', 1, 2, 301, ?)")
        .run(i, `https://example.com/h${i}`, i + 1);
    }
    expect(queryUrl(long, 100)!.redirectChain).toHaveLength(20);
    long.prepare("UPDATE urls SET redirect_url = 'https://far.example/', redirect_to = NULL WHERE id = 24").run();
    expect(queryUrl(long, 24)!.redirectChain).toEqual([
      { url: "https://example.com/queued", status: null }, { url: "https://far.example/", status: null },
    ]);
  });
});

describe("queryLinks", () => {
  it("lists outgoing links by position, per kind", () => {
    const out = queryLinks(db, { urlId: 1, dir: "out", kind: "link", ...L });
    expect(out.total).toBe(4);
    expect(out.rows.map((r) => [r.urlId, r.type, r.pos])).toEqual([[2, "a", 0], [3, "a", 1], [5, "a", 2], [21, "a", 5]]);
    expect(out.rows[1]).toMatchObject({ anchor: "Copy", nofollow: true, internal: true, status: 200, url: "https://example.com/about-copy" });
    expect(out.rows[3]).toMatchObject({ internal: false, status: 200 });
    expect(queryLinks(db, { urlId: 1, dir: "out", kind: "image", ...L }).rows.map((r) => [r.urlId, r.alt])).toEqual([[12, null]]);
    expect(queryLinks(db, { urlId: 1, dir: "out", kind: "resource", ...L }).rows.map((r) => [r.urlId, r.type])).toEqual([[11, "css"]]);
  });

  it("lists incoming links by source address", () => {
    const into = queryLinks(db, { urlId: 2, dir: "in", kind: "link", ...L });
    expect(into.rows.map((r) => r.url)).toEqual(["https://example.com/", "https://example.com/about-copy"]);
    const imgs = queryLinks(db, { urlId: 12, dir: "in", kind: "image", ...L });
    expect(imgs.rows.map((r) => [r.urlId, r.alt])).toEqual([[1, null], [2, "A picture"]]);
    expect(queryLinks(db, { urlId: 12, dir: "in", kind: "resource", ...L })).toEqual({ total: 0, rows: [] });
  });

  it("lists hyperlinks only, so rows, totals and the urls counters agree", () => {
    const d2 = sampleCrawlDb();
    addLink(d2, 2, 2, 2, 7);                     // a self canonical
    addLink(d2, 2, 3, 6, 8);                     // a redirect link
    addLink(d2, 2, 1, 7, 9);                     // a meta refresh
    addLink(d2, 3, 2, 0, 3, { nofollow: 1 });    // a nofollow hyperlink is still a hyperlink
    const out = queryLinks(d2, { urlId: 2, dir: "out", kind: "link", ...L });
    expect(out.rows.map((r) => r.type)).toEqual(["a"]);
    expect(out.total).toBe(1);
    const into = queryLinks(d2, { urlId: 2, dir: "in", kind: "link", ...L });
    expect(into.rows.every((r) => r.type === "a")).toBe(true);
    expect(into.total).toBe(3);
    expect(into.rows.some((r) => r.nofollow)).toBe(true);
    expect(queryLinks(d2, { urlId: 1, dir: "in", kind: "link", ...L }).rows.map((r) => r.type)).toEqual(["a"]);   // not the refresh from 2
  });

  it("uses the links indexes", () => {
    const plan = (sql: string) => (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join(" | ");
    expect(plan(`SELECT 1 FROM links l WHERE l.from_id = 1 AND ${typeClause("link")} ORDER BY l.pos`)).toMatch(/links_from/);
    expect(plan(`SELECT 1 FROM links l WHERE l.to_id = 1 AND ${typeClause("link")}`)).toMatch(/links_to/);
  });

  it("pages, caps the limit at 500 and refuses bad kinds", () => {
    const page = queryLinks(db, { urlId: 1, dir: "out", kind: "link", offset: 3, limit: 1 });
    expect(page.total).toBe(4);
    expect(page.rows.map((r) => r.urlId)).toEqual([21]);
    expect(queryLinks(db, { urlId: 1, dir: "out", kind: "link", offset: 0, limit: 99999 }).rows).toHaveLength(4);
    expect(() => queryLinks(db, { urlId: 1, dir: "out", kind: "x" as "link", ...L })).toThrow();
    expect(() => queryLinks(db, { urlId: 1, dir: "up" as "in", kind: "link", ...L })).toThrow();
  });
});

describe("hostile stored values", () => {
  it("clips every text field of a URL to 4000 characters", () => {
    const d2 = sampleCrawlDb();
    const long = "z".repeat(100_000);
    d2.prepare("UPDATE urls SET title = ?, meta_desc = ?, h1 = ?, h2 = ?, meta_robots = ?, x_robots = ?, lang = ?, status_text = ?, content_type = ? WHERE id = 1")
      .run(long, long, long, long, long, long, long, long, long);
    const d = queryUrl(d2, 1)!;
    for (const k of ["title", "metaDesc", "h1", "h2", "metaRobots", "xRobots", "lang", "statusText", "contentType"] as const) {
      expect((d[k] as string).length, k).toBe(4000);
    }
    expect(d.titleLen).toBe(4);
  });
  it("clips link anchors and alt text", () => {
    const d2 = sampleCrawlDb();
    d2.prepare("UPDATE links SET anchor = ?, alt = ?").run("a".repeat(100_000), "b".repeat(100_000));
    const page = queryLinks(d2, { urlId: 1, dir: "out", kind: "link", ...L });
    expect(page.rows.length).toBeGreaterThan(0);
    for (const r of page.rows) {
      expect((r.anchor ?? "").length).toBeLessThanOrEqual(4000);
      expect((r.alt ?? "").length).toBeLessThanOrEqual(4000);
    }
    expect(page.rows.some((r) => (r.anchor ?? "").length === 4000)).toBe(true);
  });
});
