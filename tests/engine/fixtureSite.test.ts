import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startFixtureSite } from "../../scripts/lib/fixtureSite.mjs";

type Site = Awaited<ReturnType<typeof startFixtureSite>>;
let site: Site;
beforeAll(async () => { site = await startFixtureSite({ slowMs: 100, bigBytes: 50_000 }); });
afterAll(async () => { await site.close(); });

const get = async (path: string, init?: RequestInit) => {
  const res = await fetch(site.url + path, { redirect: "manual", ...init });
  return { res, text: await res.text() };
};

describe("fixture site", () => {
  it("serves on two hosts and counts hits", async () => {
    expect(site.url).toBe(`http://127.0.0.1:${site.port}`);
    expect(site.external).toBe(`http://localhost:${site.port}`);
    await get("/about");
    await get("/about", { method: "HEAD" });
    expect(site.hits()["/about"]).toBe(2);
  });

  it("the home page links to every test page and the external ones", async () => {
    const { text } = await get("/");
    for (const p of ["/about", "/about-copy", "/r301", "/chain1", "/loopA", "/gone", "/err", "/slow", "/big", "/noindex", "/xrobots",
      "/canon-other", "/multi-canon", "/thin", "/nofollow", "/img-noalt", "/latin1", "/meta-charset", "/base-href", "/links", "/UPPER",
      "/under_score", "/params?a=1&b=2", "/js-page", "/hostile", "/private/x", "/assets"]) expect(text).toContain(`href="${p}"`);
    expect(text).toContain(`href="${site.external}/ext-ok"`);
    expect(text).toContain(`href="${site.external}/ext-404"`);
  });

  it("every route answers as documented", async () => {
    const expected: Record<string, number> = {
      "/": 200, "/about": 200, "/about-copy": 200, "/no-title": 200, "/long-title": 200, "/no-desc": 200, "/multi-h1": 200,
      "/r301": 301, "/chain1": 302, "/chain2": 301, "/loopA": 302, "/loopB": 302, "/gone": 404, "/err": 500, "/slow": 200,
      "/big": 200, "/big.png": 200, "/small.png": 200, "/latin1": 200, "/meta-charset": 200, "/base-href": 200, "/sub/page": 200,
      "/links": 200, "/UPPER": 200, "/under_score": 200, "/params?a=1&b=2": 200, "/noindex": 200, "/xrobots": 200, "/canon-other": 200,
      "/multi-canon": 200, "/thin": 200, "/private/x": 200, "/robots.txt": 200, "/js-page": 200, "/js-only": 200, "/api.json": 200,
      "/hostile": 200, "/assets": 200, "/style.css": 200, "/app.js": 200, "/doc.pdf": 200, "/clip.mp4": 200, "/font.woff2": 200, "/files.zip": 200, "/nofollow-target": 200, "/ext-ok": 200, "/ext-404": 404, "/head-405": 200, "/nope": 404,
    };
    for (const [path, status] of Object.entries(expected)) {
      const res = await fetch(site.url + path, { redirect: "manual", method: path === "/big.png" ? "HEAD" : "GET" });
      expect([path, res.status]).toEqual([path, status]);
      await res.body?.cancel();
    }
  });

  it("redirects point where documented", async () => {
    expect((await get("/r301")).res.headers.get("location")).toBe("/about");
    expect((await get("/chain1")).res.headers.get("location")).toBe("/chain2");
    expect((await get("/chain2")).res.headers.get("location")).toBe("/about");
    expect((await get("/loopA")).res.headers.get("location")).toBe("/loopB");
    expect((await get("/loopB")).res.headers.get("location")).toBe("/loopA");
  });

  it("about pages share title and description; others lack theirs", async () => {
    const pick = (h: string, re: RegExp) => re.exec(h)?.[1];
    const a = (await get("/about")).text;
    const b = (await get("/about-copy")).text;
    expect(pick(a, /<title>(.*?)<\/title>/)).toBe(pick(b, /<title>(.*?)<\/title>/));
    expect(pick(a, /description" content="(.*?)"/)).toBe(pick(b, /description" content="(.*?)"/));
    expect((await get("/no-title")).text).not.toContain("<title>");
    expect((await get("/no-desc")).text).not.toContain('name="description"');
    expect((await get("/multi-h1")).text.match(/<h1>/g)).toHaveLength(2);
    expect((await get("/multi-canon")).text.match(/rel="canonical"/g)).toHaveLength(2);
    expect((await get("/thin")).text.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length).toBeLessThan(60);
  });

  it("serves the special headers, sizes and encodings", async () => {
    expect((await get("/xrobots")).res.headers.get("x-robots-tag")).toBe("noindex");
    expect((await get("/latin1")).res.headers.get("content-type")).toBe("text/html; charset=iso-8859-1");
    const raw = Buffer.from(await (await fetch(site.url + "/latin1")).arrayBuffer());
    expect(raw.includes(Buffer.from("Café déjà vu", "latin1"))).toBe(true);
    expect((await get("/big")).text.length).toBe(50_000);
    const png = await fetch(site.url + "/big.png");
    expect(png.headers.get("content-length")).toBe("204800");
    expect((await png.arrayBuffer()).byteLength).toBe(204_800);
    const tiny = Buffer.from(await (await fetch(site.url + "/small.png")).arrayBuffer());
    expect(tiny.subarray(1, 4).toString()).toBe("PNG");
    const slow = Date.now();
    await get("/slow");
    expect(Date.now() - slow).toBeGreaterThanOrEqual(90);
  });

  it("robots.txt, base href, links and head-405", async () => {
    const robots = (await get("/robots.txt")).text;
    expect(robots).toMatch(/Disallow: \/private\//);
    expect(robots).toMatch(/Crawl-delay: 0/);
    expect(robots).toContain(`Sitemap: ${site.url}/sitemap.xml`);
    const base = (await get("/base-href")).text;
    expect(base).toContain(`<base href="/sub/">`);
    expect(base).toContain(`href="page"`);
    const links = (await get("/links")).text;
    for (const s of ["mailto:", "tel:", "javascript:", `href="#section"`, `rel="nofollow" href="/nofollow-target"`]) expect(links).toContain(s);
    expect(links.match(/href="\/about"/g)).toHaveLength(2);
    expect((await get("/head-405", { method: "HEAD" })).res.status).toBe(405);
    expect((await get("/head-405")).res.status).toBe(200);
    expect((await get("/api.json")).text).toContain("/js-only");
    expect((await get("/js-page")).text).not.toContain("/js-only");
  });
});
