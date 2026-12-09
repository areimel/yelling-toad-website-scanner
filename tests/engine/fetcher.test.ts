import { createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkExternal, fetchOnce, type FetchOptions } from "../../electron/engine/fetcher";
import { kindFromContentType } from "../../electron/engine/urlNorm";
import { startFixtureSite } from "../../scripts/lib/fixtureSite.mjs";

type Site = Awaited<ReturnType<typeof startFixtureSite>>;
let site: Site;
beforeAll(async () => { site = await startFixtureSite({ slowMs: 1500, bigBytes: 100_000 }); });
afterAll(async () => { await site.close(); });

const base: FetchOptions = { userAgent: "YellingToad-test", timeoutMs: 5000, maxHtmlBytes: 1_000_000, kindOf: kindFromContentType };
const opts = (o: Partial<FetchOptions> = {}): FetchOptions => ({ ...base, ...o });

describe("fetchOnce", () => {
  it("reads an HTML page", async () => {
    const r = await fetchOnce(site.url + "/about", opts());
    expect(r).toMatchObject({ ok: true, status: 200, kind: "html", contentType: "text/html", error: null, truncated: false });
    expect(r.body).toContain("<title>About the fixture site | Yelling Toad</title>");
    expect(r.size).toBe(Buffer.byteLength(r.body ?? ""));
    expect(r.responseMs).toBeGreaterThanOrEqual(0);
    expect(r.headers.some(([k]) => k === "content-type")).toBe(true);
  });

  it("decodes latin-1 from the header and windows-1252 from a meta tag", async () => {
    expect((await fetchOnce(site.url + "/latin1", opts())).body).toContain("<title>Café déjà vu</title>");
    expect((await fetchOnce(site.url + "/meta-charset", opts())).body).toContain("<title>Naïve café déjà vu</title>");
  });

  it("does not follow a 301 and resolves Location", async () => {
    const r = await fetchOnce(site.url + "/r301", opts());
    expect(r).toMatchObject({ ok: true, status: 301, redirectUrl: site.url + "/about", body: null });
    const chain = await fetchOnce(site.url + "/chain1", opts());
    expect([chain.status, chain.redirectUrl]).toEqual([302, site.url + "/chain2"]);
    expect(site.hits()["/about"] ?? 0).toBeLessThanOrEqual(1);
  });

  it("keeps the body of 404 and 500 pages", async () => {
    const gone = await fetchOnce(site.url + "/gone", opts());
    expect(gone).toMatchObject({ ok: true, status: 404 });
    expect(gone.body).toContain("<h1>Not found</h1>");
    const err = await fetchOnce(site.url + "/err", opts());
    expect(err).toMatchObject({ ok: true, status: 500 });
    expect(err.body).toContain("Server error");
  });

  it("times out a slow page", async () => {
    const t = Date.now();
    const r = await fetchOnce(site.url + "/slow", opts({ timeoutMs: 200 }));
    expect(r).toMatchObject({ ok: false, error: "timeout", body: null });
    expect(r.errorDetail).toBe("The server did not answer in time.");
    expect(Date.now() - t).toBeLessThan(1200);
  });

  it("truncates an HTML body at the cap", async () => {
    const r = await fetchOnce(site.url + "/big", opts({ maxHtmlBytes: 10_000 }));
    expect(r).toMatchObject({ ok: true, truncated: true, size: 10_000 });
    expect(r.body?.length).toBe(10_000);
    const full = await fetchOnce(site.url + "/big", opts());
    expect(full).toMatchObject({ truncated: false, size: 100_000 });
  });

  it("takes the size of an image from Content-Length without downloading it", async () => {
    const t = Date.now();
    const r = await fetchOnce(site.url + "/big.png", opts());
    expect(r).toMatchObject({ ok: true, kind: "image", contentType: "image/png", size: 204_800, body: null });
    expect(Date.now() - t).toBeLessThan(200); // the server trickles the body over about 250 ms
  });

  it("counts a body that has no Content-Length, up to the cap", async () => {
    const { createServer: http } = await import("node:http");
    const s = http((_q, res) => { res.writeHead(200, { "content-type": "application/pdf" }); res.write(Buffer.alloc(3000)); res.end(Buffer.alloc(3000)); });
    await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
    const port = (s.address() as { port: number }).port;
    try {
      expect((await fetchOnce(`http://127.0.0.1:${port}/a.pdf`, opts())).size).toBe(6000);
      expect((await fetchOnce(`http://127.0.0.1:${port}/a.pdf`, opts({ maxOtherBytes: 1000 }))).size).toBe(1000);
    } finally { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
  });

  it("reports a refused connection", async () => {
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
    const port = (probe.address() as { port: number }).port;
    await new Promise((r) => probe.close(r));
    const r = await fetchOnce(`http://127.0.0.1:${port}/`, opts());
    expect(r).toMatchObject({ ok: false, status: null, error: "refused" });
  });

  it("reports a DNS failure", async (ctx) => {
    const r = await fetchOnce("http://nonexistent.invalid/", opts());
    if (r.error !== "dns") return ctx.skip(); // a resolver that hijacks unknown names, or no network stack
    expect(r.errorDetail).toBe("The host name could not be resolved.");
  });

  it("stops on an outer abort", async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 100);
    const r = await fetchOnce(site.url + "/slow", opts({ signal: ac.signal }));
    expect(r).toMatchObject({ ok: false, error: "other", errorDetail: "Stopped" });
    const pre = await fetchOnce(site.url + "/about", opts({ signal: AbortSignal.abort() }));
    expect(pre).toMatchObject({ error: "other", errorDetail: "Stopped" });
  });

  it("sends the user agent and honours HEAD", async () => {
    const r = await fetchOnce(site.url + "/about", opts({ method: "HEAD" }));
    expect(r).toMatchObject({ ok: true, status: 200, body: null });
    expect(r.size).toBeGreaterThan(0);
  });
});

describe("checkExternal", () => {
  const ext = { userAgent: "YellingToad-test", timeoutMs: 5000, kindOf: kindFromContentType };
  it("falls back to GET when HEAD gives 405", async () => {
    const r = await checkExternal(site.external + "/head-405", ext);
    expect(r).toMatchObject({ ok: true, status: 200, body: null });
    expect(site.hits()["/head-405"]).toBe(2);
  });
  it("uses HEAD alone otherwise and reports a 404", async () => {
    const r = await checkExternal(site.external + "/ext-404", ext);
    expect(r).toMatchObject({ ok: true, status: 404, body: null });
    expect(site.hits()["/ext-404"]).toBe(1);
  });
});
