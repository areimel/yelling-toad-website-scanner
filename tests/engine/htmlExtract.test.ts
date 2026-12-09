import { describe, expect, it } from "vitest";
import { extractPage } from "../../electron/engine/htmlExtract";
import { parseRefresh } from "../../electron/engine/htmlText";

const PAGE = "https://example.com/dir/page.html";

// A stand-in for urlNorm.normalizeUrl: http(s) only, no fragment.
function resolve(raw: string, base: string): string | null {
  try {
    const u = new URL(raw, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

const run = (html: string) => extractPage(html, PAGE, resolve);

describe("titles, descriptions, lang", () => {
  it("collects every head title, collapsed, dropping empty ones", () => {
    const f = run("<html lang=' en-GB '><head><title>  Hello \n  world </title><title></title><title>Two</title></head></html>");
    expect(f.titles).toEqual(["Hello world", "Two"]);
    expect(f.lang).toBe("en-GB");
  });
  it("ignores titles in svg and in the body", () => {
    const f = run("<head><title>Real</title></head><body><svg><title>Icon</title></svg><title>Late</title></body>");
    expect(f.titles).toEqual(["Real"]);
  });
  it("decodes entities", () => {
    expect(run("<head><title>A &amp; B &lt;c&gt;</title></head>").titles).toEqual(["A & B <c>"]);
  });
  it("reads descriptions with any name case", () => {
    const f = run('<meta NAME="Description" content="  One\n two "><meta name="description" content=" "><meta name="description" content="Second">');
    expect(f.descriptions).toEqual(["One two", "Second"]);
  });
  it("gives null lang and empty lists for an empty document", () => {
    const f = run("");
    expect(f).toMatchObject({ titles: [], descriptions: [], h1: [], h2: [], links: [], lang: null, wordCount: 0, metaRefresh: null, baseHref: null });
  });
});

describe("meta robots and canonicals", () => {
  it("merges robots and yellingtoad tokens, lowercased and de-duplicated", () => {
    const f = run('<meta name="ROBOTS" content="NoIndex, Follow"><meta name="yellingtoad" content=" nofollow ,noindex,,"><meta name="googlebot" content="noarchive">');
    expect(f.metaRobots).toEqual(["noindex", "follow", "nofollow"]);
  });
  it("resolves canonicals, drops unresolvable ones and keeps distinct values", () => {
    const f = run(`<link rel="canonical" href="/a"><link rel="CANONICAL" href="https://example.com/a"><link rel="canonical" href="/b#x">
      <link rel="canonical" href="mailto:x@y.z"><link rel="alternate canonical" href="/c"><link rel="canonical">`);
    expect(f.canonicals).toEqual(["https://example.com/a", "https://example.com/b", "https://example.com/c"]);
  });
});

describe("headings", () => {
  it("collects h1 and h2 with nested inline text", () => {
    const f = run("<h1> Big <em>bold</em>\n title </h1><h2>One</h2><h2>Two <a href='/x'>link</a></h2><h3>skip</h3>");
    expect(f.h1).toEqual(["Big bold title"]);
    expect(f.h2).toEqual(["One", "Two link"]);
  });
  it("keeps a present-but-empty h1 as an empty entry", () => {
    expect(run("<h1></h1><h1>  </h1>").h1).toEqual(["", ""]);
    expect(run("<p>no heading</p>").h1).toEqual([]);
  });
  it("uses an image alt when a heading has no other text", () => {
    expect(run('<h1><img src="/logo.png" alt=" Acme  logo "></h1>').h1).toEqual(["Acme logo"]);
    expect(run('<h1>Text <img src="/logo.png" alt="Acme"></h1>').h1).toEqual(["Text"]);
  });
  it("ends an unclosed heading at the next heading and at the end of the document", () => {
    const f = run("<h1>First<h2>Second<h1>Third");
    expect(f.h1).toEqual(["First", "Third"]);
    expect(f.h2).toEqual(["Second"]);
  });
});

describe("links", () => {
  it("extracts anchors with text, rel tokens and nofollow, in document order, keeping duplicates", () => {
    const f = run(`<a href="/a">One</a><a HREF="/b" REL="NoFollow Sponsored UGC"> Two\n words </a><a href="/a">One</a>
      <area href="/map" alt="m"><a name="x">no href</a>`);
    const as = f.links.filter((l) => l.type === "a");
    expect(as.map((l) => l.href)).toEqual(["https://example.com/a", "https://example.com/b", "https://example.com/a", "https://example.com/map"]);
    expect(as[1]).toMatchObject({ text: "Two words", rel: ["nofollow", "sponsored", "ugc"], nofollow: true, alt: null });
    expect(as[0]).toMatchObject({ nofollow: false, rel: [] });
  });
  it("marks sponsored and ugc without nofollow as followed", () => {
    const l = run('<a href="/x" rel="sponsored ugc">x</a>').links[0];
    expect(l.rel).toEqual(["sponsored", "ugc"]);
    expect(l.nofollow).toBe(false);
  });
  it("drops mailto, tel, javascript and data links; strips fragments", () => {
    const f = run(`<a href="mailto:a@b.c">m</a><a href="tel:1">t</a><a href="javascript:void(0)">j</a><a href="data:text/plain,hi">d</a><a href="/p#frag">p</a>`);
    expect(f.links.map((l) => l.href)).toEqual(["https://example.com/p"]);
  });
  it("uses the alt of an image inside an anchor when it has no text", () => {
    const f = run('<a href="/home"><img src="/l.png" alt="Home logo"></a><a href="/t">Text <img src="/l2.png" alt="ignored"></a>');
    expect(f.links.filter((l) => l.type === "a").map((l) => l.text)).toEqual(["Home logo", "Text"]);
    expect(f.links.filter((l) => l.type === "img")).toHaveLength(2);
  });
  it("caps anchor text at 200 characters", () => {
    const f = run(`<a href="/x">${"word ".repeat(100)}</a>`);
    expect(f.links[0].text.length).toBeLessThanOrEqual(200);
    expect(f.links[0].text.startsWith("word word")).toBe(true);
  });
  it("handles nested anchors by closing the outer one", () => {
    const f = run('<a href="/outer">Outer <a href="/inner">Inner</a> tail</a>');
    expect(f.links.map((l) => [l.href, l.text])).toEqual([["https://example.com/outer", "Outer"], ["https://example.com/inner", "Inner"]]);
  });
  it("reads img alt: empty, missing, and srcset fallback; ignores data-src", () => {
    const f = run(`<img src="/a.png" alt=""><img src="/b.png"><img srcset="/c.png 1x, /c2.png 2x" alt="C">
      <img data-src="/lazy.png"><img src="/d.png" srcset="/e.png 2x"><img src=""><img src="data:image/png;base64,AAAA">`);
    expect(f.links.map((l) => [l.type, l.href, l.alt])).toEqual([
      ["img", "https://example.com/a.png", ""],
      ["img", "https://example.com/b.png", null],
      ["img", "https://example.com/c.png", "C"],
      ["img", "https://example.com/d.png", null],
    ]);
  });
  it("extracts css, js and iframe resources", () => {
    const f = run(`<link rel="stylesheet" href="s.css"><link rel="icon" href="/f.ico"><script src="/app.js"></script><script>var a = "<a href='/no'>";</script>
      <iframe src="https://other.test/embed"></iframe><iframe></iframe>`);
    expect(f.links.map((l) => [l.type, l.href])).toEqual([
      ["css", "https://example.com/dir/s.css"], ["js", "https://example.com/app.js"], ["iframe", "https://other.test/embed"],
    ]);
  });
});

describe("base href", () => {
  it("applies the first base to every relative url and reports it", () => {
    const f = run('<head><base href="/static/"><base href="/other/"><link rel="canonical" href="c"></head><a href="x.html">x</a><img src="i.png">');
    expect(f.baseHref).toBe("https://example.com/static/");
    expect(f.links.map((l) => l.href)).toEqual(["https://example.com/static/x.html", "https://example.com/static/i.png"]);
    expect(f.canonicals).toEqual(["https://example.com/static/c"]);
  });
  it("applies a base that comes after earlier links", () => {
    const f = run('<a href="x">x</a><base href="https://cdn.test/b/">');
    expect(f.links[0].href).toBe("https://cdn.test/b/x");
  });
  it("ignores an unusable or empty base", () => {
    const f = run('<base href="javascript:x"><a href="x">x</a>');
    expect(f.baseHref).toBeNull();
    expect(f.links[0].href).toBe("https://example.com/dir/x");
    expect(run('<base href=" "><a href="y">y</a>').links[0].href).toBe("https://example.com/dir/y");
  });
});

describe("meta refresh", () => {
  it("parses the common variants", () => {
    expect(run('<meta http-equiv="refresh" content="5; url=/x">').metaRefresh).toEqual({ seconds: 5, url: "https://example.com/x" });
    expect(run('<meta HTTP-EQUIV="Refresh" content="0;URL=\'x\'">').metaRefresh).toEqual({ seconds: 0, url: "https://example.com/dir/x" });
    expect(run('<meta http-equiv="refresh" content="30">').metaRefresh).toEqual({ seconds: 30, url: null });
    expect(run('<meta http-equiv="refresh" content="3;">').metaRefresh).toEqual({ seconds: 3, url: null });
    expect(run('<meta http-equiv="refresh" content="2, url=&quot;/q&quot;">').metaRefresh).toEqual({ seconds: 2, url: "https://example.com/q" });
  });
  it("gives a null url for an unresolvable target and null for junk or absence", () => {
    expect(run('<meta http-equiv="refresh" content="1; url=mailto:a@b.c">').metaRefresh).toEqual({ seconds: 1, url: null });
    expect(run('<meta http-equiv="refresh" content="soon">').metaRefresh).toBeNull();
    expect(run("<p>none</p>").metaRefresh).toBeNull();
  });
  it("parseRefresh keeps the raw target", () => {
    expect(parseRefresh("0; url = 'a b'")).toEqual({ seconds: 0, url: "a b" });
    expect(parseRefresh("1.5; /z")).toEqual({ seconds: 1, url: "/z" });
  });
});

describe("word count", () => {
  it("counts visible body words and skips script, style, noscript, template, svg, head", () => {
    const f = run(`<head><title>Not counted here</title><style>.a{color:red}</style></head><body><p>One two three.</p>
      <script>var a = "four five";</script><style>p{x:y}</style><noscript>six seven</noscript><template>eight</template>
      <svg><text>nine</text></svg><div>ten</div></body>`);
    expect(f.wordCount).toBe(4);
  });
  it("counts apostrophes and hyphens inside words, numbers, and entities", () => {
    expect(run("<p>Don&#39;t stop, well-known 2024 AT&amp;T — end</p>").wordCount).toBe(7);
  });
  it("counts non-English text", () => {
    expect(run("<p>Привет мир, café naïve</p>").wordCount).toBe(4);
    expect(run("<p>Größe über straße</p>").wordCount).toBe(3);
    expect(run("<p>日本語 のテキスト</p>").wordCount).toBe(2);
  });
  it("splits words at block elements but not at inline ones", () => {
    expect(run("<p>one</p><p>two</p>").wordCount).toBe(2);
    expect(run("a<br>b").wordCount).toBe(2);
    expect(run("<p><b>S</b>ome <span>wor</span>ds</p>").wordCount).toBe(2);
  });
});

describe("robustness", () => {
  it("survives malformed html", () => {
    const html = '<HTML LANG="de"><HEAD><TITLE>Alt</TITLE><BODY><H1>Open<A HREF="/x">Link<div><p>unclosed <b>bold<!-- comment <a href="/hidden"> --><![CDATA[ <a href="/c"> ]]>';
    const f = run(html);
    expect(f.lang).toBe("de");
    expect(f.links.some((l) => l.href === "https://example.com/hidden" || l.href === "https://example.com/c")).toBe(false);
    expect(f.links[0].href).toBe("https://example.com/x");
    expect(f.h1).toHaveLength(1);
  });
  it("does not throw on junk, random bytes or a throwing resolver", () => {
    expect(() => run("<<<>>><a href=><img src=\"><p")).not.toThrow();
    expect(() => run("\u0000\ud800<a href='\uffff'>")).not.toThrow();
    const f = extractPage('<a href="/x">x</a>', PAGE, () => { throw new Error("boom"); });
    expect(f.links).toEqual([]);
  });
  it("parses 10 MB quickly", () => {
    const chunk = '<p>Lorem ipsum dolor sit amet, <a href="/page-1">link text</a> consectetur adipiscing.</p>\n';
    const html = "<html><body>" + chunk.repeat(Math.ceil((10 * 1024 * 1024) / chunk.length)) + "</body></html>";
    const t0 = Date.now();
    const f = run(html);
    expect(Date.now() - t0).toBeLessThan(15000);
    expect(f.links.length).toBe(20000);   // MAX_LINKS_PER_PAGE
    expect(f.wordCount).toBeGreaterThan(500000);
  });
  it("does not collect unbounded text for an unclosed anchor", () => {
    const f = run('<a href="/x">' + "word ".repeat(200000));
    expect(f.links[0].text.length).toBeLessThanOrEqual(200);
  });
});

describe("a realistic page", () => {
  it("extracts everything at once", () => {
    const f = run(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Acme Widgets | Buy widgets online</title>
  <meta name="description" content="Hand-made widgets, shipped fast.">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="https://example.com/dir/page.html#top">
  <link rel="stylesheet" href="/css/site.css">
  <script src="/js/app.js" async></script>
  <script type="application/ld+json">{"@type":"Thing","name":"ignore these words"}</script>
</head>
<body class="home">
  <header><nav><a href="/">Home</a> <a href="/shop" rel="nofollow">Shop</a></nav></header>
  <main>
    <h1>Widgets for <em>everyone</em></h1>
    <p>We make <strong>great</strong> widgets. Visit our <a href="https://partner.test/?ref=acme" rel="sponsored">partner</a> today.</p>
    <h2>Why us</h2><p>It's simple: quality.</p>
    <img src="/img/hero.jpg" alt="A widget">
    <a href="/contact"><img src="/img/mail.svg" alt="Contact us"></a>
    <iframe src="https://video.test/embed/1"></iframe>
  </main>
  <footer><a href="mailto:hi@example.com">Email</a></footer>
</body>
</html>`);
    expect(f.titles).toEqual(["Acme Widgets | Buy widgets online"]);
    expect(f.descriptions).toEqual(["Hand-made widgets, shipped fast."]);
    expect(f.metaRobots).toEqual(["index", "follow"]);
    expect(f.canonicals).toEqual(["https://example.com/dir/page.html"]);
    expect(f.h1).toEqual(["Widgets for everyone"]);
    expect(f.h2).toEqual(["Why us"]);
    expect(f.lang).toBe("en");
    expect(f.baseHref).toBeNull();
    expect(f.links.map((l) => [l.type, l.href, l.text, l.nofollow])).toEqual([
      ["css", "https://example.com/css/site.css", "", false],
      ["js", "https://example.com/js/app.js", "", false],
      ["a", "https://example.com/", "Home", false],
      ["a", "https://example.com/shop", "Shop", true],
      ["a", "https://partner.test/?ref=acme", "partner", false],
      ["img", "https://example.com/img/hero.jpg", "", false],
      ["a", "https://example.com/contact", "Contact us", false],
      ["img", "https://example.com/img/mail.svg", "", false],
      ["iframe", "https://video.test/embed/1", "", false],
    ]);
    // Home Shop Widgets for everyone We make great widgets Visit our partner today Why us It's simple quality
    expect(f.wordCount).toBe(19);
  });
});
