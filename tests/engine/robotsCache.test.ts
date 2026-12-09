import { describe, expect, it } from "vitest";
import type { FetchResult } from "../../shared/crawl/facts";
import { createRobotsCache } from "../../electron/engine/robotsCache";

const U = "https://site.test/page";
const res = (status: number | null, body: string | null = null, error: FetchResult["error"] = null): FetchResult => ({
  url: "", ok: status !== null, status, statusText: null, headers: [], contentType: null, kind: "html", size: null, responseMs: 1,
  redirectUrl: null, body, truncated: false, error, errorDetail: null,
});
const RULES = "User-agent: *\nDisallow: /page\nCrawl-delay: 2\n";

function setup(answers: (FetchResult | "abort")[], retryMs = 1) {
  const ac = new AbortController();
  const logs: string[] = [];
  const delays: (number | null)[] = [];
  let calls = 0;
  const cache = createRobotsCache({
    userAgent: "ua", timeoutMs: 1000, signal: ac.signal, retryMs,
    async fetchOnce() {
      const a = answers[Math.min(calls++, answers.length - 1)];
      if (a === "abort") { ac.abort(); return res(null, null, "other"); }
      return a;
    },
    onDelay: (_h, ms) => delays.push(ms),
    log: (_l, m) => logs.push(m),
  });
  return { cache, ac, logs, delays, calls: () => calls };
}

describe("robotsCache", () => {
  it("fetches once on the happy path and honours the rules", async () => {
    const t = setup([res(200, RULES)]);
    expect(await t.cache.allowed(U)).toBe(false);
    expect(await t.cache.allowed("https://site.test/ok")).toBe(true);
    expect(t.calls()).toBe(1);
    expect(t.delays).toEqual([2000]);
  });

  it("a 404 allows everything and is cached", async () => {
    const t = setup([res(404)]);
    expect(await t.cache.allowed(U)).toBe(true);
    expect(await t.cache.allowed(U)).toBe(true);
    expect(t.calls()).toBe(1);
    expect(t.logs).toEqual([]);
  });

  it("a 500 is retried and the rules from the 200 are honoured", async () => {
    const t = setup([res(500), res(200, RULES)]);
    expect(await t.cache.allowed(U)).toBe(false);
    expect(t.calls()).toBe(2);
    expect(await t.cache.allowed(U)).toBe(false);
    expect(t.calls()).toBe(2);
    expect(t.logs).toEqual([]);
  });

  it("concurrent URLs of one origin share the retry", async () => {
    const t = setup([res(null, null, "timeout"), res(200, RULES)]);
    const all = await Promise.all([t.cache.allowed(U), t.cache.allowed(U), t.cache.allowed("https://site.test/z")]);
    expect(all).toEqual([false, false, true]);
    expect(t.calls()).toBe(2);
  });

  it("three timeouts fall back to allow-all, log once and are cached", async () => {
    const t = setup([res(null, null, "timeout")]);
    expect(await t.cache.allowed(U)).toBe(true);
    expect(t.calls()).toBe(3);
    expect(t.logs).toHaveLength(1);
    expect(await t.cache.allowed(U)).toBe(true);
    expect(t.calls()).toBe(3);
    expect(t.logs).toHaveLength(1);
  });

  it("an aborted fetch is not cached", async () => {
    const t = setup(["abort"]);
    await t.cache.allowed(U);
    expect(t.ac.signal.aborted).toBe(true);
    expect(t.logs).toEqual([]);
    expect(t.delays).toEqual([]);
    expect(t.calls()).toBe(1);
    // a new cache with the same answers proves nothing was stored: the entry must be gone, so a second call fetches again
    await t.cache.allowed(U);
    expect(t.calls()).toBe(2);
  });

  it("the wait between attempts ends when the crawl is stopped", async () => {
    const t = setup([res(503)], 60_000);
    const p = t.cache.allowed(U);
    setTimeout(() => t.ac.abort(), 20);
    await expect(p).resolves.toBe(true);
    expect(t.calls()).toBe(1);
    expect(t.logs).toEqual([]);
  });
});
