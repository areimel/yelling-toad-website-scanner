import { describe, expect, it } from "vitest";
import { ALLOW_ALL, crawlDelayMs, isAllowed, parseRobots, sitemaps } from "../../electron/engine/robots";

const U = (path: string) => "https://example.com" + path;

/** Rows: [robots text, path, expected allowed]. */
function table(text: string, rows: [string, boolean][], agent?: string) {
  const rules = parseRobots(text);
  for (const [path, ok] of rows) expect(isAllowed(rules, U(path), agent), `${path}`).toBe(ok);
}

describe("pattern matching (Google examples)", () => {
  it("/ blocks everything", () => table("User-agent: *\nDisallow: /", [["/", false], ["/a/b", false]]));
  it("/fish matches by prefix", () =>
    table("User-agent: *\nDisallow: /fish", [
      ["/fish", false], ["/fish.html", false], ["/fish/salmon.html", false], ["/fishheads", false],
      ["/fishheads/yummy.html", false], ["/fish.php?id=anything", false],
      ["/Fish.asp", true], ["/catfish", true], ["/?id=fish", true], ["/desert/fish", true],
    ]));
  it("/fish* is the same as /fish", () =>
    table("User-agent: *\nDisallow: /fish*", [
      ["/fish", false], ["/fish.html", false], ["/fishheads", false], ["/Fish.asp", true], ["/catfish", true],
    ]));
  it("/fish/ matches the folder only", () =>
    table("User-agent: *\nDisallow: /fish/", [
      ["/fish/", false], ["/fish/?id=anything", false], ["/fish/salmon.htm", false],
      ["/fish", true], ["/fish.html", true], ["/Fish/Salmon.asp", true],
    ]));
  it("/*.php matches anywhere", () =>
    table("User-agent: *\nDisallow: /*.php", [
      ["/index.php", false], ["/filename.php", false], ["/folder/filename.php", false],
      ["/folder/filename.php?parameters", false], ["/folder/any.php.file.html", false],
      ["/filename.php/", false], ["/", true], ["/windows.PHP", true],
    ]));
  it("/*.php$ anchors the end", () =>
    table("User-agent: *\nDisallow: /*.php$", [
      ["/filename.php", false], ["/folder/filename.php", false],
      ["/filename.php?parameters", true], ["/filename.php/", true], ["/filename.php5", true],
      ["/windows.PHP", true],
    ]));
  it("/fish*.php matches in order", () =>
    table("User-agent: *\nDisallow: /fish*.php", [
      ["/fish.php", false], ["/fishheads/catfish.php?parameters", false], ["/Fish.PHP", true],
    ]));
  it("matches the query string", () =>
    table("User-agent: *\nDisallow: /*?sessionid=", [["/a?sessionid=1", false], ["/a?x=1&sessionid=1", true], ["/a", true]]));
  it("treats regex characters literally", () =>
    table("User-agent: *\nDisallow: /a.b(c)+", [["/a.b(c)+", false], ["/aXb(c)+", true], ["/a.bcc", true]]));
  it("an end anchor in the middle is literal", () =>
    table("User-agent: *\nDisallow: /a$b", [["/a$b", false], ["/ab", true]]));
});

describe("precedence", () => {
  it("the longest pattern wins", () =>
    table("User-agent: *\nAllow: /folder/\nDisallow: /folder", [["/folder/page", true], ["/folder", false]]));
  it("the longer allow beats a shorter disallow", () =>
    table("User-agent: *\nDisallow: /\nAllow: /public/", [["/public/x", true], ["/private", false]]));
  it("the longer disallow beats a shorter allow", () =>
    table("User-agent: *\nAllow: /p\nDisallow: /page", [["/page", false], ["/pa", true]]));
  it("allow wins a tie", () => {
    table("User-agent: *\nDisallow: /page\nAllow: /page", [["/page", true]]);
    table("User-agent: *\nAllow: /page\nDisallow: /page", [["/page", true]]);
  });
  it("wildcards count by pattern length", () =>
    table("User-agent: *\nAllow: /*.html$\nDisallow: /secret/area/", [["/secret/area/a.html", false], ["/secret/a.html", true]]));
  it("an empty Disallow allows everything", () =>
    table("User-agent: *\nDisallow:", [["/", true], ["/a/b", true]]));
  it("an empty Allow adds nothing", () =>
    table("User-agent: *\nAllow:\nDisallow: /x", [["/x", false], ["/y", true]]));
  it("/robots.txt is always allowed", () =>
    table("User-agent: *\nDisallow: /", [["/robots.txt", true], ["/robots.txt?x=1", false]]));
  it("percent-encoding hex digits compare case-insensitively", () => {
    table("User-agent: *\nDisallow: /a%2fb", [["/a%2Fb", false], ["/a%2fb", false]]);
    table("User-agent: *\nDisallow: /a%2Fb", [["/a%2fb", false]]);
  });
  it("matches non-ASCII patterns against the encoded URL", () =>
    table("User-agent: *\nDisallow: /café", [["/caf%C3%A9", false], ["/cafe", true]]));
  it("allows when there are no groups", () => {
    expect(isAllowed(ALLOW_ALL, U("/anything"))).toBe(true);
    expect(isAllowed(parseRobots(""), U("/anything"))).toBe(true);
    expect(isAllowed(parseRobots("Sitemap: https://example.com/s.xml"), U("/x"))).toBe(true);
  });
  it("allows an unparseable URL", () => expect(isAllowed(parseRobots("User-agent: *\nDisallow: /"), "nonsense")).toBe(true));
});

describe("groups", () => {
  const text = [
    "User-agent: *", "Disallow: /", "",
    "User-agent: YellingToad", "Disallow: /private/",
  ].join("\n");
  it("a specific group replaces * entirely", () =>
    table(text, [["/", true], ["/page", true], ["/private/x", false]]));
  it("falls back to * for other agents", () => table(text, [["/page", false]], "otherbot"));
  it("matches the token case-insensitively", () => {
    table("User-agent: YELLINGTOAD\nDisallow: /x", [["/x", false]]);
    table("User-agent: yellingtoad\nDisallow: /x", [["/x", false]], "YellingToad");
  });
  it("consecutive user-agent lines share a group", () =>
    table("User-agent: a\nUser-agent: yellingtoad\nUser-agent: b\nDisallow: /x\n\nUser-agent: *\nDisallow: /y", [["/x", false], ["/y", true]]));
  it("a user-agent line after rules starts a new group", () =>
    table("User-agent: a\nDisallow: /a\nUser-agent: *\nDisallow: /star", [["/a", true], ["/star", false]]));
  it("blank lines and comments between user-agent lines keep the group", () =>
    table("User-agent: a\n# note\n\nUser-agent: yellingtoad\nDisallow: /x", [["/x", false]]));
  it("merges several groups naming the same agent", () =>
    table("User-agent: yellingtoad\nDisallow: /a\n\nUser-agent: yellingtoad\nDisallow: /b", [["/a", false], ["/b", false], ["/c", true]]));
  it("ignores rules before any user-agent line", () => table("Disallow: /x\nUser-agent: *\nDisallow: /y", [["/x", true], ["/y", false]]));
  it("a specific group with no rules allows everything", () =>
    table("User-agent: yellingtoad\nDisallow:\n\nUser-agent: *\nDisallow: /", [["/anything", true]]));
  it("does not match a partial token", () => table("User-agent: yellingtoadx\nDisallow: /", [["/x", true]]));
});

describe("syntax", () => {
  it("handles CRLF and CR line endings", () => {
    table("User-agent: *\r\nDisallow: /a\r\nDisallow: /b\r\n", [["/a", false], ["/b", false], ["/c", true]]);
    table("User-agent: *\rDisallow: /a\r", [["/a", false]]);
  });
  it("strips a BOM", () => table("﻿User-agent: *\nDisallow: /a", [["/a", false]]));
  it("strips comments and whitespace", () =>
    table("  User-agent :  *  # all\n  Disallow :  /a   # hidden\n# Disallow: /b", [["/a", false], ["/b", true]]));
  it("directive names are case-insensitive", () => table("USER-AGENT: *\nDISALLOW: /a\nallow: /a/ok", [["/a", false], ["/a/ok", true]]));
  it("ignores unknown directives and lines without a colon", () =>
    table("User-agent: *\nHost: example.com\nnonsense\nNoindex: /x\nDisallow: /a", [["/a", false], ["/x", true]]));
  it("a value may contain colons", () => table("User-agent: *\nDisallow: /a:b", [["/a:b", false]]));
  it("truncates input over 500 KB", () => {
    const filler = "# " + "x".repeat(98) + "\n";
    const text = "User-agent: *\nDisallow: /early\n" + filler.repeat(6000) + "Disallow: /late\n";
    table(text, [["/early", false], ["/late", true]]);
  });
});

describe("crawlDelayMs", () => {
  it.each([
    ["User-agent: *\nCrawl-delay: 5", 5000],
    ["User-agent: *\nCrawl-delay: 0.5", 500],
    ["User-agent: *\nCrawl-delay: 1.25", 1250],
    ["User-agent: *\nCrawl-delay: 0", 0],
    ["User-agent: *\nCrawl-delay: 120", 10000],
    ["User-agent: *\nCrawl-delay: abc", null],
    ["User-agent: *\nCrawl-delay: -3", null],
    ["User-agent: *\nCrawl-delay:", null],
    ["User-agent: *\r\nCrawl-delay: 2\r\n", 2000],
    ["User-agent: *\nDisallow: /", null],
    ["Crawl-delay: 5", null],
  ])("%j -> %s", (text, expected) => expect(crawlDelayMs(parseRobots(text))).toBe(expected));
  it("uses the specific group, not *", () => {
    const rules = parseRobots("User-agent: *\nCrawl-delay: 9\n\nUser-agent: yellingtoad\nCrawl-delay: 2");
    expect(crawlDelayMs(rules)).toBe(2000);
    expect(crawlDelayMs(rules, "other")).toBe(9000);
  });
  it("is null for ALLOW_ALL", () => expect(crawlDelayMs(ALLOW_ALL)).toBeNull());
});

describe("sitemaps", () => {
  it("lists every Sitemap line regardless of group, in order", () => {
    const rules = parseRobots("Sitemap: https://example.com/a.xml\nUser-agent: *\nDisallow:\nSITEMAP: https://example.com/b.xml # c\nSitemap:");
    expect(sitemaps(rules)).toEqual(["https://example.com/a.xml", "https://example.com/b.xml"]);
  });
  it("is empty for ALLOW_ALL", () => expect(sitemaps(ALLOW_ALL)).toEqual([]));
});

describe("hostile patterns", () => {
  it("matches a pattern with many wildcards in linear time", () => {
    const rules = parseRobots("User-agent: *\nDisallow: /" + "*a".repeat(40) + "$\nDisallow: /x*y*z$\nAllow: /x**y");
    const started = Date.now();
    expect(isAllowed(rules, "http://h/" + "a".repeat(5000) + "b")).toBe(true);
    expect(Date.now() - started).toBeLessThan(200);
    expect(isAllowed(rules, "http://h/x1y2z")).toBe(false);
    expect(isAllowed(rules, "http://h/x1y2z3")).toBe(true);
    expect(isAllowed(rules, "http://h/xz")).toBe(true);
  });
});
