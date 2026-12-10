// Page bodies for the fixture site (fixtureSite.mjs). Plain data: path -> { status, type, headers, body }.
// Every ordinary page has a title (30-60 chars), a meta description (70-155 chars), one h1, 230 words of
// text and a self-referencing canonical, so a "clean" page raises no issue at all.

const WORDS = "toad pond reed lily marsh moss cattail ripple dragonfly willow mud frog tadpole croak night lantern".split(" ");

/** `n` words of deterministic filler as paragraphs of 40 words. */
export function filler(n, seed = 0) {
  const paras = [];
  for (let i = 0; i < n; i += 40) {
    const words = [];
    for (let j = i; j < Math.min(n, i + 40); j++) words.push(WORDS[(j * 7 + seed) % WORDS.length]);
    paras.push(`<p>${words.join(" ")}.</p>`);
  }
  return paras.join("\n");
}

// Also escapes double quotes: descriptions go into a content="..." attribute.
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/**
 * One HTML document. `title`, `desc` and `h1` accept null to leave the element out; `canonical` null leaves it out,
 * an array writes several. `head` and `body` are raw HTML added after the generated parts.
 */
export function html(o) {
  const { title, desc, h1, canonical = null, head = "", body = "", words = 230, seed = 0 } = o;
  const titles = title === null ? [] : Array.isArray(title) ? title : [title];
  const h1s = h1 === null ? [] : Array.isArray(h1) ? h1 : [h1];
  const canon = canonical === null ? [] : Array.isArray(canonical) ? canonical : [canonical];
  return [
    "<!doctype html>", `<html lang="en">`, "<head>", `<meta charset="utf-8">`,
    ...titles.map((t) => `<title>${esc(t)}</title>`),
    desc === null ? "" : `<meta name="description" content="${esc(desc)}">`,
    ...canon.map((c) => `<link rel="canonical" href="${c}">`),
    head, "</head>", "<body>",
    ...h1s.map((h) => `<h1>${esc(h)}</h1>`),
    words > 0 ? filler(words, seed) : "", body, "</body>", "</html>", "",
  ].join("\n");
}

const link = (href, text) => `<li><a href="${href}">${text}</a></li>`;

/** The routes that are plain data. `url` is the internal origin, `external` the same server under another host. */
export function buildPages(url, external) {
  const P = {};
  const asHtml = (body, extra = {}) => ({ status: 200, type: "text/html; charset=utf-8", body, ...extra });
  /** A clean page; `o` overrides any html() option. */
  const clean = (path, name, o = {}) => {
    P[path.split("?")[0]] = asHtml(html({
      title: `${name} | Yelling Toad fixture`,
      desc: `Fixture page "${name}": a small test page used to check what the crawler reports about it.`,
      h1: name, canonical: url + path, seed: path.length, ...o,
    }), o.response);
  };
  const redirect = (path, status, to) => {
    P[path] = { status, type: "text/html; charset=utf-8", headers: { location: to },
      body: `<!doctype html><title>Moved</title><p>Moved to <a href="${to}">${to}</a>.</p>` };
  };

  const internal = [
    ["/about", "About the fixture site"], ["/about-copy", "About the fixture site (copy)"], ["/no-title", "No title here"],
    ["/long-title", "Long title"], ["/no-desc", "No description"], ["/multi-h1", "Two headings"], ["/multi-title", "Two titles"],
    ["/no-h1", "No heading"], ["/r301", "Permanent redirect"], ["/chain1", "Redirect chain"], ["/loopA", "Redirect loop"],
    ["/gone", "Missing page"], ["/err", "Server error"], ["/slow", "Slow page"], ["/big", "Big page"], ["/noindex", "Noindex page"],
    ["/xrobots", "X-Robots noindex"], ["/canon-other", "Canonical elsewhere"], ["/multi-canon", "Two canonicals"],
    ["/thin", "Thin page"], ["/nofollow", "Nofollow page"], ["/img-noalt", "Images and alt text"], ["/latin1", "Latin one page"],
    ["/meta-charset", "Meta charset page"], ["/base-href", "Base href page"], ["/links", "Link kinds"], ["/UPPER", "Uppercase path"],
    ["/under_score", "Underscore path"], ["/params?a=1&b=2", "Query parameters"], ["/js-page", "Script injected link"],
    ["/hostile", "Hostile page"], ["/private/x", "Private page"], ["/assets", "Assets and files"],
  ];
  const ext = [["/ext-ok", "External good page"], ["/ext-404", "External missing page"], ["/head-405", "External HEAD refused"]];
  clean("/", "Fixture home page", {
    desc: "The start of the Yelling Toad fixture site. It links to every test page, internal and external.",
    body: `<ul>\n${internal.map(([p, n]) => link(p, n)).join("\n")}\n${ext.map(([p, n]) => link(external + p, n)).join("\n")}\n</ul>`,
  });

  clean("/about", "About the fixture site", { title: "About the fixture site | Yelling Toad", desc: "Shared description: this text is the same on two pages so the duplicate check finds them." });
  clean("/about-copy", "About copy", { title: "About the fixture site | Yelling Toad", desc: "Shared description: this text is the same on two pages so the duplicate check finds them." });
  clean("/no-title", "No title", { title: null });
  clean("/long-title", "Long title", { title: "A very long title that goes past the sixty character limit for search results" });
  clean("/no-desc", "No description", { desc: null });
  clean("/multi-h1", "Two headings", { h1: ["First heading", "Second heading"] });
  clean("/multi-title", "Two titles", { title: ["First title of the page | Yelling Toad", "Second title of the page | Yelling Toad"] });
  clean("/no-h1", "No heading", { h1: null });
  redirect("/r301", 301, "/about");
  redirect("/chain1", 302, "/chain2");
  redirect("/chain2", 301, "/about");
  redirect("/loopA", 302, "/loopB");
  redirect("/loopB", 302, "/loopA");
  P["/gone"] = { status: 404, type: "text/html; charset=utf-8", body: html({ title: "Not found | Yelling Toad fixture", desc: "This fixture page does not exist and answers 404 with a small body.", h1: "Not found", words: 20 }) };
  P["/err"] = { status: 500, type: "text/html; charset=utf-8", body: html({ title: "Server error | Yelling Toad fixture", desc: "This fixture page always fails with a 500 status and a small HTML body.", h1: "Server error", words: 20 }) };
  clean("/slow", "Slow page");
  clean("/noindex", "Noindex page", { head: `<meta name="robots" content="noindex, follow">` });
  clean("/xrobots", "X-Robots noindex", { response: { headers: { "x-robots-tag": "noindex" } } });
  clean("/canon-other", "Canonical elsewhere", { canonical: url + "/about" });
  clean("/multi-canon", "Two canonicals", { canonical: [url + "/about", url + "/multi-canon"] });
  clean("/thin", "Thin page", { words: 20 });
  clean("/nofollow", "Nofollow page", { head: `<meta name="robots" content="nofollow">`, body: `<p><a href="/nofollow-target">Target</a></p>` });
  clean("/nofollow-target", "Nofollow target");
  clean("/img-noalt", "Images and alt text", { body: `<img src="/big.png" width="200" height="200"><img src="/small.png" alt="Tiny square" width="1" height="1">` });
  clean("/UPPER", "Uppercase path");
  clean("/under_score", "Underscore path");
  clean("/params?a=1&b=2", "Query parameters");
  clean("/links", "Link kinds", {
    body: [`<ul>`, link("mailto:hello@example.com", "Email"), link("tel:+15555550100", "Phone"), link("javascript:void(0)", "Script link"),
      link("#section", "Fragment"), link("/about", "About"), link("/about", "About again"),
      `<li><a rel="nofollow" href="/nofollow-target">Nofollow link</a></li>`, `</ul>`, `<h2 id="section">Section</h2>`].join("\n"),
  });
  clean("/base-href", "Base href page", {
    head: `<base href="/sub/">`, canonical: url + "/base-href",
    body: `<p><a href="page">Relative to the base</a> <a href="/about">Absolute path</a></p>`,
  });
  clean("/sub/page", "Page under sub");
  clean("/js-page", "Script injected link", {
    body: `<div id="more"></div>\n<script>setTimeout(function () { fetch("/api.json").then(function (r) { return r.json(); }).then(function (d) {\n` +
      `var a = document.createElement("a"); a.href = d.href; a.textContent = "Injected link"; document.getElementById("more").appendChild(a); }); }, 300);</script>`,
  });
  clean("/js-only", "Found only by script");
  clean("/assets", "Assets and files", {
    head: `<link rel="stylesheet" href="/style.css">`,
    body: `<script src="/app.js"></script>\n<ul>\n${[["/doc.pdf", "A PDF"], ["/clip.mp4", "A video"], ["/font.woff2", "A font"], ["/files.zip", "An archive"]].map(([p, n]) => link(p, n)).join("\n")}\n</ul>`,
  });
  const file = (path, type, body) => { P[path] = { status: 200, type, body }; };
  file("/style.css", "text/css", "body { margin: 0; }\n");
  file("/app.js", "text/javascript", "window.fixtureApp = true;\n");
  file("/doc.pdf", "application/pdf", "%PDF-1.4\n%%EOF\n");
  file("/clip.mp4", "video/mp4", "not a real video");
  file("/font.woff2", "font/woff2", "not a real font");
  file("/files.zip", "application/zip", "PK fixture");
  P["/api.json"] = { status: 200, type: "application/json", body: JSON.stringify({ href: "/js-only" }) };
  clean("/hostile", "Hostile page", {
    body: `<p><a href="/about">Back</a> <a href="file:///etc/hostname">Local file</a></p>\n<script>\n` +
      `alert("hostile"); window.print(); window.open("/about");\n` +
      `window.addEventListener("beforeunload", function (e) { e.preventDefault(); e.returnValue = "stay"; });\n` +
      `navigator.geolocation.getCurrentPosition(function () {}, function () {});\n</script>`,
  });
  clean("/private/x", "Private page");
  clean("/ext-ok", "External good page");
  P["/ext-404"] = { status: 404, type: "text/html; charset=utf-8", body: html({ title: "External missing | Yelling Toad fixture", desc: "This fixture page does not exist and answers 404 with a small body.", h1: "External missing", words: 20 }) };
  clean("/head-405", "External HEAD refused");
  P["/robots.txt"] = { status: 200, type: "text/plain; charset=utf-8", body: `User-agent: *\nDisallow: /private/\nCrawl-delay: 0\n\nSitemap: ${url}/sitemap.xml\n` };
  P["/sitemap.xml"] = { status: 200, type: "application/xml", body: `<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url}/</loc></url></urlset>\n` };
  return P;
}
