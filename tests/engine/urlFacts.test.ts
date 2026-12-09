import { describe, expect, it } from "vitest";
import type { FetchResult, PageFacts } from "../../shared/crawl/facts";
import { buildUrlFacts, type UrlFactsInput } from "../../electron/engine/urlFacts";

const shape = { isHttp: false, urlLength: 20, hasUppercase: false, hasUnderscore: false, hasParams: false };
const fetchOk: FetchResult = {
  url: "https://a.test/p", ok: true, status: 200, statusText: "OK", headers: [["x-robots-tag", "nofollow"]],
  contentType: "text/html", kind: "html", size: 500, responseMs: 40, redirectUrl: null, body: "<html>", truncated: false,
  error: null, errorDetail: null,
};
const page: PageFacts = {
  titles: ["T"], descriptions: ["D"], h1: ["H"], h2: [], canonicals: [], metaRobots: ["index"], lang: "en", wordCount: 300,
  links: [], metaRefresh: null, baseHref: null,
};
const link = (type: "a" | "img" | "css" | "js" | "iframe", href: string) => ({ href, rel: [], nofollow: false, text: "", type, alt: null });
const input = (o: Partial<UrlFactsInput> = {}): UrlFactsInput => ({
  url: "https://a.test/p", internal: true, depth: 2, blocked: false, fetch: fetchOk, page, rendered: false, renderError: null, shape, ...o,
});

describe("buildUrlFacts", () => {
  it("flattens a page", () => {
    const f = buildUrlFacts(input());
    expect(f).toMatchObject({
      isPage: true, status: 200, kind: "html", depth: 2, titles: ["T"], wordCount: 300, lang: "en",
      xRobots: ["nofollow"], indexable: true, indexReason: "ok", mixedContent: false, urlLength: 20,
    });
  });
  it("a blocked URL has no fetch", () => {
    const f = buildUrlFacts(input({ blocked: true, fetch: null, page: null }));
    expect(f).toMatchObject({ isPage: false, status: null, blocked: true, indexReason: "blocked_robots", kind: "other" });
    expect(f.titles).toEqual([]);
  });
  it("guesses the kind of a blocked URL from its extension", () => {
    expect(buildUrlFacts(input({ url: "https://a.test/x.png", blocked: true, fetch: null, page: null })).kind).toBe("image");
  });
  it.each([
    ["404 html", { ...fetchOk, status: 404 }, false],
    ["3xx", { ...fetchOk, status: 301 }, false],
    ["no body", { ...fetchOk, body: null }, false],
    ["pdf", { ...fetchOk, kind: "pdf" as const }, false],
    ["error", { ...fetchOk, status: null, error: "dns" as const }, false],
  ])("is not a page: %s", (_n, fetch, isPage) => {
    const f = buildUrlFacts(input({ fetch }));
    expect(f.isPage).toBe(isPage);
    expect(f.titles).toEqual([]);
    expect(f.wordCount).toBe(0);
  });
  it("is not a page when page facts are missing", () => {
    expect(buildUrlFacts(input({ page: null })).isPage).toBe(false);
  });
  it("detects mixed content only on https pages and only for resource links", () => {
    const withHttp = { ...page, links: [link("a", "http://x.test/"), link("img", "http://x.test/i.png")] };
    expect(buildUrlFacts(input({ page: withHttp })).mixedContent).toBe(true);
    expect(buildUrlFacts(input({ page: { ...page, links: [link("a", "http://x.test/")] } })).mixedContent).toBe(false);
    expect(buildUrlFacts(input({ page: { ...page, links: [link("js", "https://x.test/a.js")] } })).mixedContent).toBe(false);
    expect(buildUrlFacts(input({ url: "http://a.test/p", page: withHttp })).mixedContent).toBe(false);
  });
  it("feeds meta robots and canonicals into indexability", () => {
    expect(buildUrlFacts(input({ page: { ...page, metaRobots: ["noindex"] } })).indexReason).toBe("noindex");
    expect(buildUrlFacts(input({ page: { ...page, canonicals: ["https://a.test/q"] } })).indexReason).toBe("canonicalised");
    const x = { ...fetchOk, headers: [["x-robots-tag", "noindex"]] as [string, string][] };
    expect(buildUrlFacts(input({ fetch: x })).indexReason).toBe("noindex");
  });
  it("passes render state through", () => {
    expect(buildUrlFacts(input({ rendered: true, renderError: "timeout" }))).toMatchObject({ rendered: true, renderError: "timeout" });
  });
});
