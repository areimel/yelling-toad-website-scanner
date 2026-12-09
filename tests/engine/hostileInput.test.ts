// Hostile input: adversarial strings of 1,000,000 characters must be handled in linear time and clipped.
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { extractPage, extractPageEx, MAX_LINKS_PER_PAGE } from "../../electron/engine/htmlExtract";
import { WordCounter, firstSrcsetUrl, parseRefresh, relTokens } from "../../electron/engine/htmlText";
import { STORE_TEXT_MAX, urlValues } from "../../electron/engine/crawlStoreSql";
import { normalizeUrl } from "../../electron/engine/urlNorm";
import { ALLOW_ALL, MAX_RULES, isAllowed, parseRobots } from "../../electron/engine/robots";
import { createCrawlStore } from "../../electron/engine/crawlStore";
import { CRAWL_MIGRATIONS } from "../../electron/engine/schema";
import { migrate } from "../../electron/store/sql/dbCore";
import { parseStartUrl } from "../../shared/crawl/startUrl";
import { healCrawlSettingsPatch } from "../../shared/crawl/crawlSettings";
import type { UrlFacts } from "../../shared/crawl/types";

const MILLION = 1_000_000;
const FAST_MS = 500;
function timed<T>(fn: () => T): { out: T; ms: number } {
  const t0 = performance.now();
  const out = fn();
  return { out, ms: performance.now() - t0 };
}
const PAGE = "https://example.com/dir/page.html";

describe("urlNorm", () => {
  it("rejects a value over 4096 characters before doing any work", () => {
    const { out, ms } = timed(() => normalizeUrl("a" + " ".repeat(MILLION) + "b", PAGE));
    expect(out).toBeNull();
    expect(ms).toBeLessThan(FAST_MS);
  });
  it("still trims and strips controls", () => {
    expect(normalizeUrl("  \t/x\n y ", PAGE)).toBe("https://example.com/x%20y");
    expect(normalizeUrl("a" + " ".repeat(300) + "b", PAGE)).not.toBeNull();
  });
  it("is fast on the longest accepted value of spaces and tabs", () => {
    const { ms } = timed(() => { for (let i = 0; i < 200; i++) normalizeUrl(" ".repeat(4000) + "x" + "\t".repeat(90), PAGE); });
    expect(ms).toBeLessThan(FAST_MS);
  });
  it("extracting an anchor whose href is a million spaces is fast", () => {
    const { ms } = timed(() => extractPage(`<a href="a${" ".repeat(MILLION)}b">x</a>`, PAGE, normalizeUrl));
    expect(ms).toBeLessThan(FAST_MS);
  });
});

describe("htmlText", () => {
  it("srcset with a million trailing commas is linear", () => {
    const { out, ms } = timed(() => firstSrcsetUrl("a.png" + ",".repeat(MILLION) + " 1x"));
    expect(out).toBe("a.png");
    expect(ms).toBeLessThan(FAST_MS);
    expect(firstSrcsetUrl("  a.png 1x, b.png 2x")).toBe("a.png");
    expect(firstSrcsetUrl(",,,")).toBeNull();
  });
  it("srcset of only whitespace is linear", () => {
    expect(timed(() => firstSrcsetUrl(" ".repeat(MILLION))).ms).toBeLessThan(FAST_MS);
  });
  it("meta refresh with a million spaces is linear", () => {
    expect(timed(() => parseRefresh("5" + " ".repeat(MILLION) + "x")).ms).toBeLessThan(FAST_MS);
    expect(timed(() => parseRefresh(" ".repeat(MILLION) + "x")).ms).toBeLessThan(FAST_MS);
    expect(timed(() => parseRefresh("5;" + " ".repeat(MILLION))).ms).toBeLessThan(FAST_MS);
  });
  it("rel with a million tokens is clipped", () => {
    const { out, ms } = timed(() => relTokens("a ".repeat(MILLION)));
    expect(out).toEqual(["a"]);
    expect(ms).toBeLessThan(FAST_MS);
  });
  it("a word split into a million pieces is counted once, in linear time", () => {
    const { out, ms } = timed(() => extractPage("<p>caf" + "&eacute;".repeat(MILLION) + "</p>", PAGE, normalizeUrl));
    expect(out.wordCount).toBe(1);
    expect(ms).toBeLessThan(2000);
  });
  it("WordCounter still joins pieces across entities and apostrophes", () => {
    const w = new WordCounter();
    for (const p of ["it", "'", "s", " fine ", "well", "-", "known", "x", "'", " y"]) w.add(p);
    w.boundary();
    expect(w.count).toBe(4);   // it's, fine, well-known, x' ... "x'" then " y" -> x, y
  });
});

describe("other audited inputs", () => {
  it("parseStartUrl and the user agent cleaner are linear on a million characters", () => {
    expect(timed(() => parseStartUrl("a".repeat(MILLION))).ms).toBeLessThan(FAST_MS);
    expect(timed(() => parseStartUrl("javascript" + ":".repeat(MILLION))).ms).toBeLessThan(FAST_MS);
    expect(timed(() => healCrawlSettingsPatch({ crawlUserAgent: "\u0001".repeat(MILLION) })).ms).toBeLessThan(FAST_MS);
  });
  it("robots.txt of a million characters in one line and in many lines parses fast", () => {
    expect(timed(() => parseRobots("user-agent: *\ndisallow: " + "*a".repeat(MILLION / 2))).ms).toBeLessThan(FAST_MS);
    expect(timed(() => parseRobots("user-agent: *\r" + "disallow: /a\r\n".repeat(60000))).ms).toBeLessThan(1500);
    expect(timed(() => isAllowed(parseRobots("user-agent: *\ndisallow: /*a*a*a*a*b"), "https://x.test/" + "a".repeat(100000))).ms).toBeLessThan(FAST_MS);
  });
});

describe("links per page", () => {
  it("keeps 20,000 links and reports the rest as dropped", () => {
    const html = "<body>" + Array.from({ length: 50_000 }, (_, i) => `<a href=/${i}>x</a>`).join("") + "</body>";
    const { out, ms } = timed(() => extractPageEx(html, PAGE, normalizeUrl));
    expect(out.facts.links).toHaveLength(MAX_LINKS_PER_PAGE);
    expect(out.droppedLinks).toBe(30_000);
    expect(out.facts.links[0].href).toBe("https://example.com/0");
    expect(ms).toBeLessThan(5000);
  });
  it("reports nothing dropped on a normal page, and extractPage still returns the facts", () => {
    expect(extractPageEx("<a href=/a>x</a>", PAGE, normalizeUrl).droppedLinks).toBe(0);
    expect(extractPage("<a href=/a>x</a>", PAGE, normalizeUrl).links).toHaveLength(1);
  });
});

describe("text clipping", () => {
  const big = "x".repeat(5_000_000);
  it("clips description, lang, robots tokens, alt and keeps few entries", () => {
    const tokens = Array.from({ length: 100 }, (_, i) => "t" + i + "y".repeat(80)).join(",");
    const html = `<html lang="${"e".repeat(500)}"><head><meta name=description content="${big}"><meta name=robots content="${tokens}">`
      + `</head><body><img src=/a.png alt="${big}"><a href=/b>${big}</a></body></html>`;
    const f = extractPage(html, PAGE, normalizeUrl);
    expect(f.descriptions[0].length).toBeLessThanOrEqual(10_000);
    expect(f.lang!.length).toBe(35);
    expect(f.metaRobots).toHaveLength(20);
    expect(Math.max(...f.metaRobots.map((t) => t.length))).toBeLessThanOrEqual(50);
    expect(f.links.find((l) => l.type === "img")!.alt!.length).toBe(500);
    expect(f.links.find((l) => l.type === "a")!.text.length).toBeLessThanOrEqual(200);
  });
  it("drops a href longer than 4096 characters", () => {
    expect(extractPage(`<a href="/${"a".repeat(5000)}">x</a><a href=/ok>y</a>`, PAGE, normalizeUrl).links.map((l) => l.href)).toEqual(["https://example.com/ok"]);
  });
  it("caps repeated headings, titles and descriptions", () => {
    const f = extractPage("<head>" + "<title>t</title>".repeat(500) + '<meta name=description content=d>'.repeat(500) + "</head><h1>a</h1>".repeat(500), PAGE, normalizeUrl);
    expect(f.titles).toHaveLength(100);
    expect(f.descriptions).toHaveLength(100);
    expect(f.h1).toHaveLength(100);
  });

  const facts = (over: Partial<UrlFacts>): UrlFacts => ({
    url: "https://a.test/x", internal: true, depth: 1, blocked: false, status: 200, statusText: "s".repeat(500), contentType: "c".repeat(900), kind: "html",
    size: 1, responseMs: 1, redirectUrl: null, truncated: false, error: null, xRobots: [], isPage: true, titles: ["t"], descriptions: ["d"], h1: ["h"],
    h2: ["h"], canonicals: [], metaRobots: [], lang: null, wordCount: 1, metaRefresh: null, mixedContent: false, rendered: false, renderError: null,
    indexable: true, indexReason: "ok", isHttp: false, urlLength: 5, hasUppercase: false, hasUnderscore: false, hasParams: false, ...over,
  });
  it("urlValues clips what it stores but keeps the original lengths", () => {
    const v = urlValues(1, facts({ descriptions: ["d".repeat(9000)], titles: ["T".repeat(1999)], h1: ["h".repeat(2500)] }), 2, null, 1);
    // order: state status status_text error content_type kind size response_ms redirect_url redirect_to title title_len title_count meta_desc desc_len ...
    expect((v[2] as string).length).toBe(100);
    expect((v[4] as string).length).toBe(200);
    expect((v[13] as string).length).toBe(STORE_TEXT_MAX);
    expect(v[14]).toBe(9000);
    expect(v[17]).toBe(2500);
    expect(v[11]).toBe(1999);
  });
  it("the store writes the clipped text and the real length to the database", () => {
    const db = new DatabaseSync(":memory:");
    migrate(db, CRAWL_MIGRATIONS);
    const s = createCrawlStore(db, { now: () => 1 });
    s.begin();
    const { id } = s.enqueue("https://a.test/x", { internal: true, depth: 0, foundFrom: null });
    s.takeQueued(1);
    s.saveUrl(id, facts({ descriptions: ["d".repeat(9000)] }), { headers: [], issues: [], redirectTo: null, state: 2 });
    s.commit();
    const r = db.prepare("SELECT length(meta_desc) AS n, desc_len FROM urls WHERE id = ?").get(id) as { n: number; desc_len: number };
    expect(r).toEqual({ n: STORE_TEXT_MAX, desc_len: 9000 });
  });
});

describe("robots rules", () => {
  it("keeps at most 20,000 rules", () => {
    const text = "user-agent: *\n" + Array.from({ length: MAX_RULES + 500 }, (_, i) => `disallow: /p${i}/`).join("\n");
    const rules = parseRobots(text);
    expect(isAllowed(rules, "https://x.test/p0/a")).toBe(false);
    expect(isAllowed(rules, `https://x.test/p${MAX_RULES - 1}/a`)).toBe(false);
    expect(isAllowed(rules, `https://x.test/p${MAX_RULES}/a`)).toBe(true);
  });
  it("many groups cost nothing per URL", () => {
    const text = Array.from({ length: 10_000 }, (_, i) => `user-agent: bot${i}\ndisallow: /`).join("\n") + "\nuser-agent: *\ndisallow: /no\n";
    const rules = parseRobots(text);
    isAllowed(rules, "https://x.test/");   // builds the per-agent list once
    const { ms } = timed(() => { for (let i = 0; i < 20_000; i++) isAllowed(rules, "https://x.test/ok" + i); });
    expect(ms).toBeLessThan(FAST_MS);
    expect(isAllowed(rules, "https://x.test/no")).toBe(false);
    expect(isAllowed(ALLOW_ALL, "https://x.test/no")).toBe(true);
  });
});
