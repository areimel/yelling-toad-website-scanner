// maxUrls with more queued URLs than the engine's 64-row buffer: the crawl must still drain the queue and end.
import { describe, expect, it } from "vitest";
import { createEngine } from "../../electron/engine/engine";
import type { CheckFn, FetchFn } from "../../electron/engine/pagePipeline";
import type { FetchResult } from "../../shared/crawl/facts";
import { TEST_CONFIG, openCrawlDb, tempDbPath } from "./engineHelpers";

const START = "https://site.test/";

/** The start page links to `links` pages; every other page links nowhere. */
function fakeSite(links: number): FetchFn & CheckFn {
  return async (url: string) => {
    await new Promise((r) => setTimeout(r, 1));
    const body = url === START
      ? `<html><head><title>Home</title></head><body>${Array.from({ length: links }, (_, i) => `<a href="/p${i}">p${i}</a>`).join("")}</body></html>`
      : "<html><head><title>Page</title></head><body>x</body></html>";
    const r: FetchResult = {
      url, ok: true, status: 200, statusText: "OK", headers: [["content-type", "text/html"]], contentType: "text/html",
      kind: "html", size: body.length, responseMs: 1, redirectUrl: null, body, truncated: false, error: null, errorDetail: null,
    };
    return r;
  };
}

async function run(links: number, maxUrls: number) {
  const db = openCrawlDb(tempDbPath());
  const fetchOnce = fakeSite(links);
  const engine = createEngine({
    db, now: Date.now, post: () => undefined, fetchOnce, checkExternal: fetchOnce, commitMs: 20,
    start: { crawlId: "0123456789abcdef", startUrl: START, mode: "raw", resume: false,
      config: { ...TEST_CONFIG, respectRobots: false, concurrency: 2, maxUrls } },
  });
  const timeout = new Promise<"stalled">((r) => setTimeout(() => r("stalled"), 5000));
  const end = await Promise.race([engine.done, timeout]);
  if (end === "stalled") engine.stop();
  const states = Object.fromEntries((db.prepare("SELECT state, count(*) AS n FROM urls GROUP BY state").all() as { state: number; n: number }[])
    .map((r) => [r.state, r.n]));
  db.close();
  return { end, states };
}

describe("maxUrls on a queue larger than the buffer", () => {
  it("skips every queued internal URL and ends done (200 links, cap 1)", async () => {
    const r = await run(200, 1);
    expect(r.end).toBe("done");
    expect(r.states).toEqual({ 2: 1, 3: 200 });
  }, 10_000);

  it("fetches exactly the cap and skips the rest (300 links, cap 10)", async () => {
    const r = await run(300, 10);
    expect(r.end).toBe("done");
    expect(r.states).toEqual({ 2: 10, 3: 291 });
  }, 10_000);
});
