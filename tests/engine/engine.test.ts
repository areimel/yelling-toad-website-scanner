import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEngine, type Engine, type EngineDeps } from "../../electron/engine/engine";
import type { RenderOutcome } from "../../electron/engine/pagePipeline";
import { POST_ISSUE_IDS } from "../../shared/crawl/issues";
import { isWorkerMessage, type WorkerToMain } from "../../shared/crawl/protocol";
import type { CrawlConfig, CrawlMode } from "../../shared/crawl/types";
import { startFixtureSite } from "../../scripts/lib/fixtureSite.mjs";
import { DONE_EXTERNAL, DONE_INTERNAL, EXPECTED_ISSUES, TEST_CONFIG, openCrawlDb, readCrawl, summary, tempDbPath } from "./engineHelpers";

type Site = Awaited<ReturnType<typeof startFixtureSite>>;
const sites: Site[] = [];
const newSite = async () => { const s = await startFixtureSite({ slowMs: 50, bigBytes: 60_000 }); sites.push(s); return s; };
afterAll(async () => { await Promise.all(sites.map((s) => s.close())); });

interface CrawlOpts {
  config?: Partial<CrawlConfig>; mode?: CrawlMode; render?: EngineDeps["render"]; path?: string; resume?: boolean;
  onMsg?(m: WorkerToMain, engine: Engine): void;
}

async function crawl(site: Site, o: CrawlOpts = {}) {
  const path = o.path ?? tempDbPath();
  const db = openCrawlDb(path);
  const msgs: WorkerToMain[] = [];
  let engine: Engine | null = null;
  engine = createEngine({
    db, now: Date.now, maxHtmlBytes: 50_000, commitMs: 20, batchSize: 5, render: o.render,
    start: { crawlId: "0123456789abcdef", startUrl: site.url + "/", mode: o.mode ?? "raw", config: { ...TEST_CONFIG, ...o.config }, resume: o.resume ?? false },
    post: (m) => { msgs.push(m); if (engine !== null) o.onMsg?.(m, engine); },
  });
  const end = await engine.done;
  db.close();
  const statuses = msgs.filter((m) => m.t === "status").map((m) => (m.t === "status" ? m.status : ""));
  return { end, msgs, statuses, path, data: readCrawl(path, site) };
}

const crawledAfter = (n: number, act: (e: Engine) => void) => {
  let fired = false;
  return (m: WorkerToMain, e: Engine) => {
    if (!fired && m.t === "progress" && m.counters.crawled >= n) { fired = true; act(e); }
  };
};

describe("a full crawl of the fixture site", () => {
  const pathRef = { path: tempDbPath() };
  let site: Site;
  let run: Awaited<ReturnType<typeof crawl>>;
  let liveReads = 0;
  beforeAll(async () => {
    site = await newSite();
    run = await crawl(site, {
      onMsg: (m) => {
        if (m.t !== "progress" || liveReads > 0 || m.counters.crawled < 3) return;
        const ro = openCrawlDb(pathRef.path, true);
        liveReads = (ro.prepare("SELECT count(*) AS n FROM urls WHERE state = 2").get() as { n: number }).n;
        ro.close();
      },
      path: pathRef.path,
    });
  }, 30_000);

  it("posts ready, running, progress, analysing, done, all valid", () => {
    expect(run.end).toBe("done");
    expect(run.msgs[0]).toEqual({ t: "ready" });
    expect(run.statuses).toEqual(["running", "analysing", "done"]);
    expect(run.msgs.every(isWorkerMessage)).toBe(true);
    const progress = run.msgs.filter((m) => m.t === "progress");
    expect(progress.length).toBeGreaterThan(2);
    const epochs = progress.map((m) => (m.t === "progress" ? m.epoch : 0));
    expect([...epochs].sort((a, b) => a - b)).toEqual(epochs);
    expect(run.data.meta.status).toBe("done");
    expect(run.data.meta.finished_at).toBeDefined();
  });

  it("a second read-only connection sees rows while crawling", () => {
    expect(liveReads).toBeGreaterThan(0);
  });

  it("fetches exactly the fixture's internal and external URLs", () => {
    const d = run.data;
    expect(d.paths((u) => u.internal === 1 && u.state === 2)).toEqual(DONE_INTERNAL);
    expect(d.paths((u) => u.internal === 0 && u.state === 2)).toEqual(DONE_EXTERNAL);
    expect(d.paths((u) => u.state === 3)).toEqual(["/nofollow-target", "/private/x"]);
    expect(d.paths((u) => u.state < 2)).toEqual([]);
  });

  it("records the statuses of redirects and errors", () => {
    const st = (p: string) => run.data.row(p)?.status;
    expect([st("/r301"), st("/chain1"), st("/chain2"), st("/loopA"), st("/loopB")]).toEqual([301, 302, 301, 302, 302]);
    expect([st("/gone"), st("/err"), st("ext:/ext-404"), st("ext:/ext-ok"), st("ext:/head-405")]).toEqual([404, 500, 404, 200, 200]);
  });

  it("requests every URL once, never the blocked or unfollowed ones, and never crawls past an external", () => {
    const hits = site.hits();
    expect(hits["/private/x"]).toBeUndefined();
    expect(hits["/nofollow-target"]).toBeUndefined();
    expect(hits["/robots.txt"]).toBe(1);
    expect(hits["/head-405"]).toBe(2);                // HEAD refused, then GET
    for (const [p, n] of Object.entries(hits)) if (p !== "/head-405") expect([p, n]).toEqual([p, 1]);
    // /ext-404 was checked but the page it would lead to was never parsed: nothing was found from it.
    const ext = run.data.row("ext:/ext-404");
    expect(run.data.links.filter((l) => l.from_id === ext?.id)).toEqual([]);
  });

  it("records every expected issue and nothing on clean URLs", () => {
    expect(run.data.issues).toEqual(EXPECTED_ISSUES);
  });

  it("counts inlinks from distinct internal pages", () => {
    const inl = (p: string) => run.data.row(p)?.inlinks;
    expect(inl("/about")).toBe(4);           // /, /links (twice, once counted), /hostile, /base-href
    expect(inl("/gone")).toBe(1);
    expect(inl("/nofollow-target")).toBe(2); // /nofollow and /links, both not followed but recorded
    expect(inl("/sub/page")).toBe(1);
  });
});


describe("pause, resume and stop", () => {
  it("a paused crawl resumed ends with the same URLs, statuses and issues as an uninterrupted one", async () => {
    const site = await newSite();
    const whole = await crawl(site);
    const path = tempDbPath();
    const first = await crawl(site, { path, onMsg: crawledAfter(8, (e) => e.pause()) });
    expect(first.end).toBe("paused");
    expect(first.statuses).toEqual(["running", "paused"]);
    expect(first.data.meta.status).toBe("paused");
    expect(first.data.paths((u) => u.state < 2).length).toBeGreaterThan(0);
    const lastEpoch = Number(first.data.meta.epoch);
    const second = await crawl(site, { path, resume: true, config: { maxUrls: 1 } }); // config comes from the file
    expect(second.end).toBe("done");
    expect(second.msgs[0]).toEqual({ t: "ready" });
    const epochs = second.msgs.flatMap((m) => (m.t === "progress" ? [m.epoch] : []));
    expect(Math.min(...epochs)).toBeGreaterThan(lastEpoch);
    expect(summary(second.data)).toEqual(summary(whole.data));
  }, 30_000);

  it("a crawl whose saved config has no fetchTypes resumes as it began", async () => {
    const site = await newSite();
    const path = tempDbPath();
    const first = await crawl(site, { path, onMsg: crawledAfter(8, (e) => e.pause()) });
    expect(first.end).toBe("paused");
    const db = openCrawlDb(path);
    const row = db.prepare("SELECT value FROM meta WHERE key = 'config'").get() as { value: string };
    const { fetchTypes: _omit, ...legacy } = JSON.parse(row.value) as Record<string, unknown>;
    db.prepare("UPDATE meta SET value = ? WHERE key = 'config'").run(JSON.stringify(legacy));
    db.close();
    const second = await crawl(site, { path, resume: true });
    expect(second.end).toBe("done");
  }, 30_000);

  it("a crawl killed during analysis (queue empty, analysis rolled back) resumes straight into the analysis and ends done", async () => {
    const site = await newSite();
    const whole = await crawl(site);
    const path = tempDbPath();
    await crawl(site, { path });
    // What a kill mid-analysis leaves: every URL fetched, the analysis transaction rolled back, status not final.
    const db = openCrawlDb(path);
    db.prepare(`DELETE FROM issues WHERE issue IN (${POST_ISSUE_IDS.map(() => "?").join(", ")})`).run(...POST_ISSUE_IDS);
    db.exec("UPDATE urls SET inlinks = 0; UPDATE meta SET value = 'analysing' WHERE key = 'status'");
    db.close();
    const r = await crawl(site, { path, resume: true });
    expect(r.end).toBe("done");
    expect(r.statuses).toEqual(["running", "analysing", "done"]);
    expect(summary(r.data)).toEqual(summary(whole.data));
  }, 30_000);

  it("stop aborts, runs the analysis and ends stopped", async () => {
    const site = await newSite();
    const r = await crawl(site, { onMsg: crawledAfter(5, (e) => e.stop()) });
    expect(r.end).toBe("stopped");
    expect(r.statuses).toEqual(["running", "analysing", "stopped"]);
    expect(r.data.meta.status).toBe("stopped");
    expect(r.data.paths((u) => u.state === 1)).toEqual([]);
    expect(r.data.paths((u) => u.state === 0).length).toBeGreaterThan(0);
    expect(r.data.row("/")?.inlinks).toBeGreaterThanOrEqual(0);
    expect(Object.values(r.data.issues).flat().length).toBeGreaterThan(0);
  }, 30_000);
});

describe("limits and options", () => {
  it("maxUrls caps the internal URLs fetched; the rest are skipped", async () => {
    const r = await crawl(await newSite(), { config: { maxUrls: 5 } });
    expect(r.end).toBe("done");
    expect(r.data.paths((u) => u.internal === 1 && u.state === 2).length).toBe(5);
    expect(r.data.paths((u) => u.internal === 1 && u.state === 3).length).toBeGreaterThan(20);
    expect(r.data.paths((u) => u.state < 2)).toEqual([]);
  }, 30_000);

  it("maxDepth stops following anchors past the depth but still fetches a crawled page's images", async () => {
    const site = await newSite();
    const r = await crawl(site, { config: { maxDepth: 1 } });
    expect(r.data.row("/sub/page")?.state).toBe(3);
    expect(site.hits()["/sub/page"]).toBeUndefined();
    expect(r.data.row("/about")?.state).toBe(2);
    expect(r.data.row("/chain2")?.state).toBe(2);   // a redirect target keeps the depth of the redirect
    expect(r.data.row("/big.png")?.state).toBe(2);
  }, 30_000);

  it("with respectRobots off, /private/x is crawled and robots.txt never fetched", async () => {
    const site = await newSite();
    const r = await crawl(site, { config: { respectRobots: false } });
    expect(r.data.row("/private/x")?.state).toBe(2);
    expect(site.hits()["/robots.txt"]).toBeUndefined();
    expect(r.data.issues["/private/x"]).toBeUndefined();
  }, 30_000);

  it("rendered mode extracts from the rendered HTML, and a failed render falls back to the raw HTML", async () => {
    const site = await newSite();
    const asked: string[] = [];
    const render = async (url: string): Promise<RenderOutcome> => {
      asked.push(url);
      if (url.endsWith("/hostile")) return { ok: false, finalUrl: null, status: null, html: null, truncated: false, error: "Renderer crashed" };
      const html = await (await fetch(url)).text();
      const extra = url.endsWith("/js-page") ? `<a href="/js-only">Injected link</a>` : "";
      return { ok: true, finalUrl: url, status: 200, html: html.replace("</body>", `${extra}</body>`), truncated: false, error: null };
    };
    const r = await crawl(site, { mode: "rendered", render });
    expect(r.end).toBe("done");
    expect(r.data.row("/js-only")?.state).toBe(2);
    expect(r.data.row("/js-page")?.rendered).toBe(1);
    expect(r.data.row("/hostile")?.rendered).toBe(0);
    expect(r.data.issues["/hostile"]).toEqual(["render_failed"]);
    expect(r.data.issues["/js-page"]).toBeUndefined();
    expect(asked).toContain(site.url + "/js-page");
    expect(asked.some((u) => u.endsWith(".png") || u.startsWith(site.external))).toBe(false);
  }, 30_000);

  it("fails cleanly when resuming a file that has no crawl", async () => {
    const r = await crawl(await newSite(), { resume: true });
    expect(r.end).toBe("failed");
    expect(r.msgs.at(-1)).toMatchObject({ t: "status", status: "failed", error: expect.stringContaining("resume") });
  });
});
