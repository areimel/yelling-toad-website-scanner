// A small website for testing the crawler: one node:http server on 127.0.0.1 (port 0). `url` is the "internal"
// site; `external` is the same server under the host name localhost, which the crawler sees as another site.
// Page bodies are in fixturePages.mjs. Every ordinary page has a title, description, one h1, 230 words and a
// self-referencing canonical, so "clean" below means: no issue at all. All pages are also reached from "/".
//
// Route                 What it shows                                   Status   Issues expected (shared/crawl/issues.ts)
// /                     start page, links to everything                 200      clean
// /about, /about-copy   same title and description                      200      title_duplicate, desc_duplicate (each)
// /no-title             no <title>                                      200      title_missing
// /multi-title          two <title> elements                            200      title_multiple
// /long-title           title over 60 chars                             200      title_long
// /no-desc              no meta description                             200      desc_missing
// /no-h1                no h1                                           200      h1_missing
// /multi-h1             two h1                                          200      h1_multiple
// /thin                 20 words                                        200      thin_content
// /noindex              meta robots noindex                             200      noindex (indexable false)
// /xrobots              X-Robots-Tag: noindex header                    200      noindex
// /nofollow             meta robots nofollow; links /nofollow-target    200      nofollow_page
// /canon-other          canonical points at /about                      200      canonicalised
// /multi-canon          two different canonicals                        200      canonical_multiple
// /r301                 301 -> /about                                   301      redirect_3xx (+ link_to_redirect on /)
// /chain1               302 -> /chain2 (301) -> /about                  302      redirect_3xx, redirect_chain
// /loopA, /loopB        302s to each other                              302      redirect_3xx, redirect_loop, url_uppercase
// /gone                 small HTML body                                 404      status_4xx, broken_internal_link on /
// /err                  small HTML body                                 500      status_5xx, broken_internal_link on /
// /slow                 waits slowMs (default 1500)                     200      slow_response when slowMs > 1000
// /big                  HTML of bigBytes (default 300000)               200      page_too_large when the cap is lower
// /big.png              200 KB (204800) image/png, content-length set,  200      img_large; img_missing_alt (/img-noalt has no alt)
//                       body trickles over ~250 ms so a skipped body is measurable
// /small.png            valid 1x1 PNG                                   200      clean (alt given)
// /img-noalt            <img> /big.png without alt, /small.png with     200      clean page
// /latin1               text/html; charset=iso-8859-1, title "Café déjà vu"  200  title_short, desc_missing
// /meta-charset         charset only in <meta> (windows-1252)           200      title_short
// /base-href            <base href="/sub/">; "page" -> /sub/page        200      clean; /sub/page exists, 200
// /links                mailto:, tel:, javascript:, #fragment, /about   200      clean; the links to /about count once; the
//                       twice, rel=nofollow link to /nofollow-target             nofollow link is not followed by default
// /UPPER                                                                200      url_uppercase
// /under_score                                                          200      url_underscore
// /params?a=1&b=2                                                       200      url_params
// /private/x            robots.txt disallows /private/                  200      blocked_robots (never requested when robots honoured)
// /js-page              static HTML lacks the link; after 300 ms a      200      clean; /js-only is found only in rendered mode
//                       script fetches /api.json and injects /js-only
// /hostile              alert, print, window.open, beforeunload,        200      clean (the rendered crawl must survive it)
//                       geolocation, a file:// link
// /assets               <link> /style.css, <script> /app.js, links to    200      clean; its five files (200, tiny, right content type):
//                       /doc.pdf /clip.mp4 /font.woff2 /files.zip                /style.css text/css, /app.js text/javascript, /doc.pdf
//                                                                                application/pdf, /clip.mp4 video/mp4, /font.woff2
//                                                                                font/woff2, /files.zip application/zip
// /robots.txt           Disallow /private/, Crawl-delay: 0, Sitemap     200
// External (http://localhost:<port>, linked from "/"): /ext-ok 200, /ext-404 404 (broken_external_link on /), /head-405
//                       HEAD gives 405, GET 200 (the external check falls back to GET)
// Anything else is a 404 with a small HTML body. HEAD answers like GET without a body. hits() counts requests per
// pathname (query string ignored; HEAD counts too).

import http from "node:http";
import { buildPages, filler, html } from "./fixturePages.mjs";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const BIG_PNG_BYTES = 204_800;
const BIG_PNG_CHUNKS = 10;
const BIG_PNG_GAP_MS = 25;

/** A document of exactly `bytes` bytes (a little more when `bytes` is smaller than the markup). */
function bigPage(bytes, canonical) {
  const doc = (pad) => html({
    title: "Big page | Yelling Toad fixture", desc: "A very large fixture page used to test the HTML size cap of the crawler.",
    h1: "Big page", canonical, words: 0, body: `${pad}`,
  });
  const frame = Buffer.byteLength(doc(""));
  let pad = "";
  let have = frame;
  const para = filler(2000).replace(/\n/g, "") + "\n";
  while (bytes - have >= para.length) { pad += para; have += para.length; }
  const rest = bytes - have - 7; // "<p>" + "</p>" around the last run
  if (rest > 0) pad += `<p>${"a".repeat(rest)}</p>`;
  return doc(pad);
}

export async function startFixtureSite(options = {}) {
  const bigBytes = options.bigBytes ?? 300_000;
  const slowMs = options.slowMs ?? 1500;
  const counts = {};
  const timers = new Set();
  let pages = {};
  let bigDoc = null;

  const send = (req, res, status, type, body, headers = {}) => {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    res.writeHead(status, { "content-type": type, "content-length": buf.length, ...headers });
    res.end(req.method === "HEAD" ? undefined : buf);
  };

  const server = http.createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    counts[path] = (counts[path] ?? 0) + 1;
    const head = req.method === "HEAD";
    if (req.method !== "GET" && !head) return send(req, res, 405, "text/plain", "Method not allowed", { allow: "GET, HEAD" });

    if (path === "/head-405" && head) return send(req, res, 405, "text/plain", "HEAD not allowed", { allow: "GET" });
    if (path === "/slow") {
      const t = setTimeout(() => { timers.delete(t); send(req, res, 200, pages["/slow"].type, pages["/slow"].body); }, slowMs);
      timers.add(t);
      res.on("close", () => { clearTimeout(t); timers.delete(t); });
      return undefined;
    }
    if (path === "/big") {
      bigDoc ??= bigPage(bigBytes, url + "/big");
      return send(req, res, 200, "text/html; charset=utf-8", bigDoc);
    }
    if (path === "/small.png") return send(req, res, 200, "image/png", PNG_1X1);
    if (path === "/big.png") {
      res.writeHead(200, { "content-type": "image/png", "content-length": BIG_PNG_BYTES });
      if (head) return res.end();
      const chunk = Buffer.alloc(BIG_PNG_BYTES / BIG_PNG_CHUNKS);
      PNG_1X1.copy(chunk);
      let sent = 0;
      const tick = () => {
        if (res.destroyed || res.writableEnded) return;
        sent++;
        if (sent === BIG_PNG_CHUNKS) return res.end(chunk);
        res.write(chunk);
        const t = setTimeout(() => { timers.delete(t); tick(); }, BIG_PNG_GAP_MS);
        timers.add(t);
        res.on("close", () => { clearTimeout(t); timers.delete(t); });
      };
      return tick();
    }
    if (path === "/latin1") {
      const doc = html({ title: "Café déjà vu", desc: null, h1: "Latin one page", canonical: url + "/latin1" }).replace(`<meta charset="utf-8">`, "");
      return send(req, res, 200, "text/html; charset=iso-8859-1", Buffer.from(doc, "latin1"));
    }
    if (path === "/meta-charset") {
      const doc = html({ title: "Naïve café déjà vu", desc: "A fixture page whose character set is declared only inside a meta tag.", h1: "Meta charset page", canonical: url + "/meta-charset" })
        .replace(`<meta charset="utf-8">`, `<meta charset="windows-1252">`);
      return send(req, res, 200, "text/html", Buffer.from(doc, "latin1"));
    }
    const page = pages[path];
    if (page) return send(req, res, page.status, page.type, page.body, page.headers);
    return send(req, res, 404, "text/html; charset=utf-8",
      html({ title: "Not found | Yelling Toad fixture", desc: "This address does not exist on the fixture site.", h1: "Not found", words: 20 }));
  });

  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}`;
  const external = `http://localhost:${port}`;
  pages = buildPages(url, external);

  return {
    url, external, port,
    hits: () => ({ ...counts }),
    close: () => new Promise((resolve) => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  };
}
