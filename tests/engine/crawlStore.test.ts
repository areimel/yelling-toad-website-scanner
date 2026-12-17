import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { createCrawlStore } from "../../electron/engine/crawlStore";
import { CRAWL_MIGRATIONS } from "../../electron/engine/schema";
import { configure, migrate } from "../../electron/store/sql/dbCore";
import { openDatabase } from "../../electron/store/sql/dbOpen";
import { ALL_FETCH_TYPES } from "../../shared/crawl/fetchTypes";
import { NO_OUTPUTS } from "../../shared/crawl/outputs";
import type { CrawlConfig, UrlFacts } from "../../shared/crawl/types";
import { LINK_TYPE } from "../../shared/crawl/types";

const config: CrawlConfig = {
  concurrency: 5, delayMs: 0, respectRobots: true, userAgent: "ua", maxUrls: 0, maxDepth: 0, checkExternal: true,
  followNofollow: false, subdomains: false, timeoutMs: 20000, renderWaitMs: 2000, fetchTypes: { ...ALL_FETCH_TYPES }, outputs: NO_OUTPUTS,
};
const mem = (): DatabaseSync => {
  const db = new DatabaseSync(":memory:");
  configure(db);
  migrate(db, CRAWL_MIGRATIONS);
  return db;
};
let clock = 1000;
const now = (): number => ++clock;
const make = (db = mem(), batchSize?: number) => createCrawlStore(db, { now, batchSize });
const row = (db: DatabaseSync, id: number): Record<string, unknown> => db.prepare("SELECT * FROM urls WHERE id = ?").get(id) as Record<string, unknown>;
const count = (db: DatabaseSync, sql: string): number => (db.prepare(sql).get() as { n: number }).n;
const I = { internal: true, depth: 0, foundFrom: null };

const facts = (over: Partial<UrlFacts> = {}): UrlFacts => ({
  url: "https://a.test/x", internal: true, depth: 1, blocked: false, status: 200, statusText: "OK", contentType: "text/html", kind: "html",
  size: 1234, responseMs: 56, redirectUrl: null, truncated: false, error: null, xRobots: [], isPage: true,
  titles: ["Hello", "Second"], descriptions: ["A description"], h1: ["Head"], h2: ["s1", "s2", "s3"],
  canonicals: ["https://a.test/x", "https://a.test/x"], metaRobots: ["noindex", "nofollow"], lang: "en", wordCount: 321,
  metaRefresh: null, mixedContent: false, rendered: true, renderError: null, indexable: false, indexReason: "noindex",
  isHttp: false, urlLength: 17, hasUppercase: false, hasUnderscore: false, hasParams: false, ...over,
});
const extra = { headers: [["server", "x"]] as [string, string][], issues: [], redirectTo: null, state: 2 as const };

afterEach(() => { clock = 1000; });

describe("meta", () => {
  it("round trips and writes once", () => {
    const s = make();
    expect(s.readCrawl()).toBeNull();
    s.initCrawl({ startUrl: "https://a.test/", mode: "raw", config });
    s.initCrawl({ startUrl: "https://other/", mode: "rendered", config });
    s.setElapsed(1500.4);
    s.setStatus("paused");
    expect(s.readCrawl()).toEqual({ startUrl: "https://a.test/", mode: "raw", config, status: "paused", startedAt: 1001, elapsedMs: 1500, epoch: 0 });
    s.finish();
    expect(s.bumpEpoch()).toBe(1);
    expect(s.readCrawl()?.epoch).toBe(1);
  });
});

describe("frontier", () => {
  it("de-duplicates and keeps the smaller depth and first found_from", () => {
    const db = mem();
    const s = make(db);
    const a = s.enqueue("https://a.test/p", { internal: true, depth: 3, foundFrom: 7 });
    const b = s.enqueue("https://a.test/p", { internal: false, depth: 1, foundFrom: 9 });
    const c = s.enqueue("https://a.test/p", { internal: true, depth: 5, foundFrom: 9 });
    expect(a.isNew).toBe(true);
    expect(b).toEqual({ id: a.id, isNew: false, held: false });
    expect(c.isNew).toBe(false);
    expect(row(db, a.id)).toMatchObject({ depth: 1, found_from: 7, internal: 1, host: "a.test", state: 0 });
    expect(s.idOf("https://a.test/p")).toBe(a.id);
    expect(s.idOf("https://a.test/none")).toBeNull();
    expect(s.counters()).toMatchObject({ discovered: 1, queued: 1 });
  });

  it("takes breadth first, marks fetching, honours internalOnly and requeue", () => {
    const db = mem();
    const s = make(db);
    const d2 = s.enqueue("https://a.test/d2", { internal: true, depth: 2, foundFrom: null }).id;
    const x1 = s.enqueue("https://x.test/e", { internal: false, depth: 1, foundFrom: null }).id;
    const d1 = s.enqueue("https://a.test/d1", { internal: true, depth: 1, foundFrom: null }).id;
    const d0 = s.enqueue("https://a.test/", I).id;
    expect(s.takeQueued(2, { internalOnly: true }).map((r) => r.id)).toEqual([d0, d1]);
    expect(s.queuedCount()).toBe(2);
    expect(s.takeQueued(5, {}).map((r) => [r.id, r.internal])).toEqual([[x1, false], [d2, true]]);
    expect(s.takeQueued(5, {})).toEqual([]);
    s.requeue(d1);
    expect(s.queuedCount()).toBe(1);
    expect(row(db, d1).state).toBe(0);
    expect(s.resetFetching()).toBe(3);
    expect(s.queuedCount()).toBe(4);
    expect(s.counters().queued).toBe(4);
  });
});

describe("saveUrl", () => {
  it("enqueue says held only for a known row skipped as limit, and the answer survives a rolled-back revive", () => {
    const db = mem();
    const s = make(db);
    const a = s.enqueue("https://a.test/a", I);
    const b = s.enqueue("https://a.test/b", I).id;
    expect([a.isNew, a.held]).toEqual([true, false]);
    s.begin();
    s.markSkipped(a.id, "limit");
    s.markSkipped(b, "blocked_robots");
    s.commit();
    expect(s.enqueue("https://a.test/a", I).held).toBe(true);
    expect(s.enqueue("https://a.test/b", I).held).toBe(false);
    s.begin();
    expect(() => s.guarded(() => { s.revive(a.id); throw new Error("boom"); })).toThrow("boom");
    s.commit();
    expect(s.enqueue("https://a.test/a", I).held).toBe(true);
    s.batch(() => s.revive(a.id));
    expect(s.enqueue("https://a.test/a", I).held).toBe(false);
  });

  it("writes every column, the response and the issues", () => {
    const db = mem();
    const s = make(db);
    const id = s.enqueue("https://a.test/x", { internal: true, depth: 1, foundFrom: null }).id;
    const to = s.enqueue("https://a.test/y", { internal: true, depth: 2, foundFrom: id }).id;
    s.takeQueued(1, {});
    s.saveUrl(id, facts({ xRobots: ["noarchive"], redirectUrl: "https://a.test/y" }), { ...extra, issues: ["title_multiple", "noindex"], redirectTo: to });
    expect(row(db, id)).toMatchObject({
      state: 2, status: 200, status_text: "OK", error: null, content_type: "text/html", kind: "html", size: 1234, response_ms: 56,
      redirect_url: "https://a.test/y", redirect_to: to, title: "Hello", title_len: 5, title_count: 2, meta_desc: "A description",
      desc_len: 13, desc_count: 1, h1: "Head", h1_len: 4, h1_count: 1, h2: "s1", h2_count: 3, canonical: "https://a.test/x",
      canonical_count: 1, meta_robots: "noindex, nofollow", x_robots: "noarchive", indexable: 0, index_reason: "noindex",
      word_count: 321, lang: "en", rendered: 1, crawled_at: expect.any(Number), depth: 1, internal: 1,
    });
    expect(db.prepare("SELECT headers FROM responses WHERE url_id = ?").get(id)).toEqual({ headers: '[["server","x"]]' });
    expect(db.prepare("SELECT issue FROM issues WHERE url_id = ? ORDER BY issue").all(id)).toEqual([{ issue: "noindex" }, { issue: "title_multiple" }]);
    expect(s.counters()).toEqual({ crawled: 1, queued: 1, discovered: 2, errors: 0, issues: 2 });
  });

  it("leaves page fields null for a non-page and counts errors", () => {
    const db = mem();
    const s = make(db);
    const id = s.enqueue("https://a.test/gone", I).id;
    const bad = s.enqueue("https://a.test/dns", I).id;
    s.takeQueued(2, {});
    s.saveUrl(id, facts({ status: 404, isPage: false, titles: [], descriptions: [], h1: [], h2: [], canonicals: [], metaRobots: [], lang: null, indexable: false, indexReason: "client_error" }), extra);
    s.saveUrl(bad, facts({ status: null, error: "dns", isPage: false, titles: [], descriptions: [], h1: [], h2: [], canonicals: [], metaRobots: [] }), extra);
    expect(row(db, id)).toMatchObject({ title: null, title_len: null, title_count: null, canonical_count: null, meta_robots: null, word_count: null });
    expect(row(db, bad)).toMatchObject({ error: "dns", status: null });
    expect(s.counters()).toMatchObject({ crawled: 2, queued: 0, errors: 2 });
  });
});

describe("saveLinks", () => {
  it("stores each (to, type) once in document order and sets counts", () => {
    const db = mem();
    const s = make(db);
    const from = s.enqueue("https://a.test/", I).id;
    const inn = s.enqueue("https://a.test/in", I).id;
    const ext = s.enqueue("https://x.test/", { internal: false, depth: 1, foundFrom: from }).id;
    const img = s.enqueue("https://a.test/i.png", I).id;
    const l = (toId: number, type: 0 | 1, anchor: string | null = null) => ({ toId, type, anchor, alt: type === 1 ? "" : null, nofollow: false });
    s.saveLinks(from, [l(inn, LINK_TYPE.a, "one"), l(ext, LINK_TYPE.a), l(inn, LINK_TYPE.a, "dup"), l(img, LINK_TYPE.img), l(inn, LINK_TYPE.img)]);
    const rows = db.prepare("SELECT to_id, type, anchor, alt, nofollow, pos FROM links WHERE from_id = ? ORDER BY pos").all(from);
    expect(rows).toEqual([
      { to_id: inn, type: 0, anchor: "one", alt: null, nofollow: 0, pos: 0 },
      { to_id: ext, type: 0, anchor: null, alt: null, nofollow: 0, pos: 1 },
      { to_id: img, type: 1, anchor: null, alt: "", nofollow: 0, pos: 2 },
      { to_id: inn, type: 1, anchor: null, alt: "", nofollow: 0, pos: 3 },
    ]);
    expect(row(db, from)).toMatchObject({ outlinks: 2, ext_outlinks: 1 });
    s.saveLinks(from, [l(inn, LINK_TYPE.a)]);
    expect(count(db, "SELECT count(*) AS n FROM links")).toBe(1);
  });
});

describe("markSkipped", () => {
  it("sets state, crawled_at and the robots issue for internal URLs only", () => {
    const db = mem();
    const s = make(db);
    const a = s.enqueue("https://a.test/private/", I).id;
    const b = s.enqueue("https://x.test/p", { internal: false, depth: 1, foundFrom: a }).id;
    const c = s.enqueue("https://a.test/over", I).id;
    s.takeQueued(3, {});
    s.markSkipped(a, "blocked_robots");
    s.markSkipped(b, "blocked_robots");
    s.markSkipped(c, "limit");
    expect(row(db, a)).toMatchObject({ state: 3, index_reason: "blocked_robots", indexable: 0, crawled_at: expect.any(Number) });
    expect(row(db, c)).toMatchObject({ state: 3, index_reason: null });
    expect(db.prepare("SELECT url_id FROM issues WHERE issue = 'blocked_robots'").all()).toEqual([{ url_id: a }]);
    expect(s.counters()).toEqual({ crawled: 3, queued: 0, discovered: 3, errors: 0, issues: 1 });
  });
});

describe("counters and batching", () => {
  it("resumes counters from the file", () => {
    const db = mem();
    const s = make(db);
    const a = s.enqueue("https://a.test/", I).id;
    s.enqueue("https://a.test/b", I);
    s.takeQueued(1, {});
    s.saveUrl(a, facts({ status: 500, isPage: false }), { ...extra, issues: ["status_5xx"] });
    s.takeQueued(1, {});
    const before = s.counters();
    expect(before).toEqual({ crawled: 1, queued: 1, discovered: 2, errors: 1, issues: 1 });
    const again = make(db);
    expect(again.counters()).toEqual(before);
    expect(again.queuedCount()).toBe(0);
    expect(again.resetFetching()).toBe(1);
    expect(again.queuedCount()).toBe(1);
    expect(again.enqueue("https://a.test/c", I).isNew).toBe(true);
  });

  it("a rolled-back batch leaves no rows and restores counters", () => {
    const db = mem();
    const s = make(db);
    s.enqueue("https://a.test/", I);
    const before = s.counters();
    expect(() => s.batch(() => {
      const x = s.enqueue("https://a.test/x", I).id;
      s.saveLinks(x, [{ toId: x, type: 0, anchor: null, alt: null, nofollow: false }]);
      s.bumpEpoch();
      throw new Error("boom");
    })).toThrow("boom");
    expect(count(db, "SELECT count(*) AS n FROM urls")).toBe(1);
    expect(count(db, "SELECT count(*) AS n FROM links")).toBe(0);
    expect(s.counters()).toEqual(before);
    expect(s.isOpen()).toBe(false);
    expect(s.enqueue("https://a.test/y", I).isNew).toBe(true);
    s.begin();
    s.enqueue("https://a.test/z", I);
    s.rollback();
    expect(s.idOf("https://a.test/z")).toBeNull();
    expect(s.counters().discovered).toBe(2);
  });

  it("due() flags a batch after batchSize pages", () => {
    const db = mem();
    const s = make(db, 2);
    const ids = ["a", "b"].map((p) => s.enqueue(`https://a.test/${p}`, I).id);
    s.takeQueued(2, {});
    s.begin();
    s.saveUrl(ids[0], facts(), extra);
    expect(s.due()).toBe(false);
    s.saveUrl(ids[1], facts(), extra);
    expect(s.due()).toBe(true);
    s.commit();
    expect(s.due()).toBe(false);
  });
});

describe("files and speed", () => {
  const dirs: string[] = [];
  afterEach(() => { while (dirs.length > 0) rmSync(dirs.pop() as string, { recursive: true, force: true }); });
  const base = { now, warn: () => undefined, migrations: CRAWL_MIGRATIONS, quickCheck: false, onDamage: "throw" as const };

  it("a read-only connection sees only committed rows while the writer is open", () => {
    const dir = mkdtempSync(join(tmpdir(), "crawlstore-"));
    dirs.push(dir);
    const path = join(dir, "c.db");
    const w = openDatabase(path, base).db;
    const s = createCrawlStore(w, { now });
    const r = openDatabase(path, { ...base, readOnly: true }).db;
    s.begin();
    const id = s.enqueue("https://a.test/", I).id;
    expect(count(r, "SELECT count(*) AS n FROM urls")).toBe(0);
    s.commit();
    expect(row(r, id)).toMatchObject({ url: "https://a.test/" });
    s.begin();
    s.enqueue("https://a.test/2", I);
    expect(count(r, "SELECT count(*) AS n FROM urls")).toBe(1);
    s.close();
    r.close();
    w.close();
  });

  it("handles 20,000 enqueues and links in one transaction quickly", () => {
    const db = mem();
    const s = make(db);
    const t0 = performance.now();
    s.begin();
    const home = s.enqueue("https://a.test/", I).id;
    const links = [];
    for (let i = 0; i < 20000; i++) {
      const to = s.enqueue(`https://a.test/p${i % 15000}`, { internal: true, depth: 1, foundFrom: home }).id;
      links.push({ toId: to, type: LINK_TYPE.a, anchor: `a${i}`, alt: null, nofollow: false });
    }
    s.saveLinks(home, links);
    s.commit();
    const ms = performance.now() - t0;
    console.log(`20,000 enqueues + links: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2000);
    expect(s.counters().discovered).toBe(15001);
    expect(count(db, "SELECT count(*) AS n FROM links")).toBe(15000);
  });
});
