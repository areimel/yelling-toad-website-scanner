import { describe, expect, it } from "vitest";
import type { UrlFacts, RuleContext } from "../../shared/crawl/facts";
import { ISSUES, LIVE_ISSUE_IDS, THRESHOLDS, type LiveIssueId } from "../../shared/crawl/issues";
import { LIVE_RULES, liveIssues } from "../../electron/engine/issueRules";

const ctx: RuleContext = { startUrl: "https://a.test/", startIsHttps: true };
const good: UrlFacts = {
  url: "https://a.test/p", internal: true, depth: 1, blocked: false, status: 200, statusText: "OK", contentType: "text/html",
  kind: "html", size: 1000, responseMs: 100, redirectUrl: null, truncated: false, error: null, xRobots: [],
  isPage: true, titles: ["A title that is between thirty and sixty"], descriptions: ["d".repeat(100)], h1: ["Heading"], h2: [],
  canonicals: ["https://a.test/p"], metaRobots: [], lang: "en", wordCount: 500, metaRefresh: null, mixedContent: false,
  rendered: false, renderError: null, indexable: true, indexReason: "ok",
  isHttp: false, urlLength: 20, hasUppercase: false, hasUnderscore: false, hasParams: false,
};
const fire = (id: LiveIssueId, o: Partial<UrlFacts>, c: RuleContext = ctx) => LIVE_RULES[id]({ ...good, ...o }, c);
const s = (n: number) => "x".repeat(n);

describe("the good page", () => {
  it("raises nothing", () => expect(liveIssues(good, ctx)).toEqual([]));
});

describe("coverage", () => {
  it("has a rule for every live issue", () => {
    expect(Object.keys(LIVE_RULES).sort()).toEqual([...LIVE_ISSUE_IDS].sort());
  });
});

// [issue, facts that fire it, facts that do not]
const cases: [LiveIssueId, Partial<UrlFacts>, Partial<UrlFacts>][] = [
  ["status_4xx", { status: 404 }, { status: 200 }],
  ["status_5xx", { status: 503 }, { status: 404 }],
  ["no_response", { status: null, error: "dns" }, { status: 200 }],
  ["redirect_3xx", { status: 301 }, { status: 200 }],
  ["blocked_robots", { blocked: true, status: null }, {}],
  ["http_url", { isHttp: true }, { isHttp: false }],
  ["mixed_content", { mixedContent: true }, { mixedContent: false }],
  ["title_missing", { titles: [] }, { titles: ["t"] }],
  ["title_multiple", { titles: ["a", "b"] }, { titles: ["a", "a"] }],
  ["title_long", { titles: [s(THRESHOLDS.titleMax + 1)] }, { titles: [s(THRESHOLDS.titleMax)] }],
  ["title_short", { titles: [s(THRESHOLDS.titleMin - 1)] }, { titles: [s(THRESHOLDS.titleMin)] }],
  ["desc_missing", { descriptions: [] }, { descriptions: ["d"] }],
  ["desc_long", { descriptions: [s(THRESHOLDS.descMax + 1)] }, { descriptions: [s(THRESHOLDS.descMax)] }],
  ["desc_short", { descriptions: [s(THRESHOLDS.descMin - 1)] }, { descriptions: [s(THRESHOLDS.descMin)] }],
  ["h1_missing", { h1: [] }, { h1: ["h"] }],
  ["h1_multiple", { h1: ["a", "b"] }, { h1: ["a"] }],
  ["noindex", { metaRobots: ["noindex"] }, { metaRobots: ["nofollow"] }],
  ["nofollow_page", { metaRobots: ["nofollow"] }, { metaRobots: ["noindex"] }],
  ["canonicalised", { canonicals: ["https://a.test/other"] }, { canonicals: ["https://a.test/p"] }],
  ["canonical_missing", { canonicals: [] }, { canonicals: ["https://a.test/p"] }],
  ["canonical_multiple", { canonicals: ["https://a.test/p", "https://a.test/q"] }, { canonicals: ["https://a.test/p", "https://a.test/p"] }],
  ["thin_content", { wordCount: THRESHOLDS.thinWords - 1 }, { wordCount: THRESHOLDS.thinWords }],
  ["slow_response", { responseMs: THRESHOLDS.slowMs + 1 }, { responseMs: THRESHOLDS.slowMs }],
  ["page_too_large", { truncated: true }, { truncated: false }],
  ["render_failed", { rendered: true, renderError: "timeout" }, { rendered: true, renderError: null }],
  ["img_large", { kind: "image", isPage: false, size: THRESHOLDS.imageBytes + 1 }, { kind: "image", isPage: false, size: THRESHOLDS.imageBytes }],
  ["url_uppercase", { hasUppercase: true }, {}],
  ["url_underscore", { hasUnderscore: true }, {}],
  ["url_params", { hasParams: true }, {}],
  ["url_long", { urlLength: THRESHOLDS.urlMax + 1 }, { urlLength: THRESHOLDS.urlMax }],
];

describe("rules", () => {
  it("lists a case for every live issue", () => {
    expect(cases.map((c) => c[0]).sort()).toEqual([...LIVE_ISSUE_IDS].sort());
  });
  it.each(cases)("%s fires and does not fire", (id, yes, no) => {
    expect(fire(id, yes)).toBe(true);
    expect(fire(id, no)).toBe(false);
  });
});

describe("edge cases", () => {
  it("http_url needs an https start", () => {
    expect(fire("http_url", { isHttp: true }, { startUrl: "http://a.test/", startIsHttps: false })).toBe(false);
  });
  it("blocked is not no_response", () => {
    expect(fire("no_response", { blocked: true, status: null })).toBe(false);
  });
  it("an empty title counts as missing; short needs some text", () => {
    expect(fire("title_missing", { titles: ["  "] })).toBe(true);
    expect(fire("title_short", { titles: [""] })).toBe(false);
  });
  it("length judges the first title", () => {
    expect(fire("title_long", { titles: ["short", s(80)] })).toBe(false);
    expect(fire("title_long", { titles: [s(80), "short"] })).toBe(true);
  });
  it("none counts as noindex and nofollow", () => {
    expect(fire("noindex", { metaRobots: ["none"] })).toBe(true);
    expect(fire("nofollow_page", { xRobots: ["none"] })).toBe(true);
    expect(fire("noindex", { xRobots: ["noindex"] })).toBe(true);
  });
  it("thin_content needs an indexable page", () => {
    expect(fire("thin_content", { wordCount: 5, indexable: false, indexReason: "noindex" })).toBe(false);
  });
  it("page rules ignore non-pages", () => {
    const nonPage = { isPage: false, titles: [], descriptions: [], h1: [], canonicals: [], wordCount: 0, status: 404, indexable: false };
    for (const id of ["title_missing", "desc_missing", "h1_missing", "canonical_missing", "thin_content", "mixed_content"] as const) {
      expect(fire(id, { ...nonPage, mixedContent: true })).toBe(false);
    }
  });
  it("img_large ignores non-2xx images and unknown sizes", () => {
    expect(fire("img_large", { kind: "image", status: 404, size: 999_999 })).toBe(false);
    expect(fire("img_large", { kind: "image", size: null })).toBe(false);
    expect(fire("img_large", { kind: "pdf", size: 999_999 })).toBe(false);
  });
  it("slow_response ignores unknown timing", () => {
    expect(fire("slow_response", { responseMs: null })).toBe(false);
  });
});

describe("liveIssues scope", () => {
  const external: Partial<UrlFacts> = { internal: false, status: 404, hasUppercase: true };
  it("internal-scoped issues never fire for external URLs", () => {
    expect(liveIssues({ ...good, ...external }, ctx)).toEqual([]);
  });
  it("any-scoped issues fire for external images", () => {
    const img = { ...good, internal: false, kind: "image" as const, isPage: false, size: THRESHOLDS.imageBytes + 1 };
    expect(liveIssues(img, ctx)).toEqual(["img_large"]);
  });
  it("every issue that fires for an external URL has scope any", () => {
    const any = new Set(ISSUES.filter((i) => i.scope === "any").map((i) => i.id));
    const noisy: UrlFacts = { ...good, internal: false, status: 500, error: "dns", kind: "image", size: 10 ** 7, hasParams: true, isHttp: true, responseMs: 9999 };
    for (const id of liveIssues(noisy, ctx)) expect(any.has(id)).toBe(true);
  });
  it("returns issues in catalogue order", () => {
    const ids = liveIssues({ ...good, status: 404, hasParams: true, titles: [] }, ctx);
    expect(ids).toEqual(["status_4xx", "title_missing", "url_params"]);
  });
  it("a blocked URL only gets blocked_robots", () => {
    const blocked = { ...good, blocked: true, status: null, isPage: false, hasUppercase: true, indexable: false };
    expect(liveIssues(blocked, ctx)).toEqual(["blocked_robots"]);
    expect(liveIssues({ ...blocked, internal: false }, ctx)).toEqual([]);
  });
});
