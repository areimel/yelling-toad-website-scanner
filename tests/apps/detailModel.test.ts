import { describe, expect, it } from "vitest";
import { INDEX_REASONS } from "../../shared/crawl/facts";
import type { LinkRow, UrlDetail } from "../../shared/crawl/types";
import {
  EMPTY, INDEX_REASON_TEXT, LINKS_QUERY, chainRows, detailTabs, headerRows, indexableText, issueBadges, linkCells, linkColumns, linkText,
  statusCell, statusText, statusTone, summarySections, withCount, withLength,
} from "../../renderer/apps/crawler/detailModel";

function detail(over: Partial<UrlDetail> = {}): UrlDetail {
  return {
    id: 1, url: "https://example.com/", host: "example.com", internal: true, state: 2, depth: 0, foundFrom: null, foundFromUrl: null,
    status: 200, statusText: "OK", error: null, contentType: "text/html", kind: "html", size: 2048, responseMs: 120, redirectUrl: null, redirectTo: null,
    title: "Home", titleLen: 4, titleCount: 1, metaDesc: null, descLen: null, descCount: 0, h1: "Welcome", h1Len: 7, h1Count: 2, h2: null, h2Count: 0,
    canonical: null, canonicalCount: 0, metaRobots: null, xRobots: null, indexable: true, indexReason: "ok", wordCount: 1200, lang: "en",
    inlinks: 3, outlinks: 9, extOutlinks: 1, rendered: false, crawledAt: 1, headers: [], issues: [], redirectChain: [], ...over,
  };
}

describe("tabs", () => {
  it("carries link counts once loaded", () => {
    expect(detailTabs(null).map((t) => t.count)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    const t = detailTabs({ inlinks: 3, outlinks: 9 });
    expect(t.map((x) => x.id)).toEqual(["details", "inlinks", "outlinks", "images", "headers"]);
    expect(t[1].count).toBe(3);
    expect(t[2].count).toBe(9);
  });
});

describe("wording", () => {
  it("has a phrase for every index reason", () => {
    for (const r of INDEX_REASONS) expect(INDEX_REASON_TEXT[r].length).toBeGreaterThan(5);
  });
  it("explains indexability", () => {
    expect(indexableText({ indexable: false, indexReason: "noindex" })).toBe("No: A noindex directive tells search engines to skip it");
    expect(indexableText({ indexable: null, indexReason: null })).toBe(EMPTY);
  });
  it("formats status with text, error kind or a dash", () => {
    expect(statusText({ status: 404, statusText: "Not Found", error: null, state: 2 })).toBe("404 Not Found");
    expect(statusText({ status: null, statusText: null, error: "dns", state: 2 })).toBe("Address not found");
    expect(statusText({ status: null, statusText: null, error: null, state: 3 })).toBe("Not requested");
    expect(statusText({ status: null, statusText: null, error: null, state: 0 })).toBe(EMPTY);
  });
  it("formats lengths and counts", () => {
    expect(withLength("Hi", 2)).toBe("Hi (2 characters)");
    expect(withLength(null, null)).toBe(EMPTY);
    expect(withCount("Title", 1)).toBe("Title");
    expect(withCount("Title", 3)).toBe("Title (3 on the page)");
  });
});

describe("statusTone", () => {
  it("maps ranges", () => {
    expect(statusTone(200)).toBe("ok");
    expect(statusTone(301)).toBe("redirect");
    expect(statusTone(404)).toBe("error");
    expect(statusTone(503)).toBe("error");
    expect(statusTone(0)).toBe("error");
    expect(statusTone(null)).toBe("none");
    expect(statusTone("x")).toBe("none");
  });
  it("shows a dash for no status", () => {
    expect(statusCell(null)).toBe(EMPTY);
    expect(statusCell(0)).toBe(EMPTY);
    expect(statusCell(200)).toBe("200");
  });
});

describe("summarySections", () => {
  const s = summarySections(detail({ redirectUrl: null, foundFromUrl: "https://example.com/a" }));
  it("groups response, indexability and content", () => {
    expect(s.map((x) => x.id)).toEqual(["response", "indexability", "content"]);
  });
  it("fills empty values with a dash and keeps real ones", () => {
    const flat = Object.fromEntries(s.flatMap((x) => x.rows.map((r) => [r.label, r.value])));
    expect(flat["Redirects to"]).toBe(EMPTY);
    expect(flat["Meta description"]).toBe(EMPTY);
    expect(flat["Found from"]).toBe("https://example.com/a");
    expect(flat["H1"]).toBe("Welcome (2 on the page)");
    expect(flat["Word count"]).toBe("1,200");
    expect(flat["Size"]).toBe("2.0 KB");
    expect(flat["Depth"]).toBe("0");
  });
});

describe("issues and chain", () => {
  it("maps issue ids to labels and severities", () => {
    const b = issueBadges({ issues: ["status_4xx", "title_long"] });
    expect(b.map((x) => x.severity)).toEqual(["error", "notice"]);
    expect(b[0].help.length).toBeGreaterThan(5);
  });
  it("numbers the chain", () => {
    expect(chainRows([{ url: "a", status: 301 }, { url: "b", status: null }])).toEqual([{ n: 1, url: "a", status: "301" }, { n: 2, url: "b", status: EMPTY }]);
  });
});

describe("links", () => {
  const row: LinkRow = { urlId: 7, url: "https://example.com/x", status: 200, internal: true, type: "a", anchor: "Read", alt: null, nofollow: true, pos: 0 };
  it("maps the three uses to the query", () => {
    expect(LINKS_QUERY.images).toEqual({ dir: "out", kind: "image" });
    expect(LINKS_QUERY.inlinks.dir).toBe("in");
    expect(linkColumns("images")[2].label).toBe("Alt text");
    expect(linkColumns("inlinks")[2].label).toBe("Anchor text");
  });
  it("builds cells in column order", () => {
    expect(linkCells(row)).toEqual(["https://example.com/x", 200, "Read", "Link", "No"]);
    expect(linkCells(row)).toHaveLength(linkColumns("outlinks").length);
  });
  it("reads alt for images", () => {
    expect(linkText({ type: "img", anchor: null, alt: "Logo" })).toBe("Logo");
    expect(linkText({ type: "img", anchor: null, alt: null })).toBe("No alt text");
    expect(linkText({ type: "img", anchor: null, alt: "" })).toBe("Empty alt text");
    expect(linkText({ type: "a", anchor: "", alt: null })).toBeNull();
  });
});

describe("headerRows", () => {
  it("keeps order and drops bad entries", () => {
    expect(headerRows([["a", "1"], ["b", 2], "x", ["c", "3"]])).toEqual([{ name: "a", value: "1" }, { name: "c", value: "3" }]);
    expect(headerRows(null)).toEqual([]);
  });
});
