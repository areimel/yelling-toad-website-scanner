import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createCrawlStore } from "../../electron/engine/crawlStore";
import { applyGuarded, errorOutcome, type Outcome, type PipelineDeps, type Target } from "../../electron/engine/pagePipeline";
import { CRAWL_MIGRATIONS } from "../../electron/engine/schema";
import { migrate } from "../../electron/store/sql/dbCore";
import { LINK_TYPE } from "../../shared/crawl/facts";

function setup() {
  const db = new DatabaseSync(":memory:");
  migrate(db, CRAWL_MIGRATIONS);
  const store = createCrawlStore(db, { now: () => 5 });
  store.begin();
  store.enqueue("https://a.test/", { internal: true, depth: 0, foundFrom: null });
  const [item] = store.takeQueued(1);
  const d = { ruleCtx: { startUrl: "https://a.test/", startIsHttps: true } } as PipelineDeps;
  return { db, store, item, d };
}
const target = (n: number): Target => ({
  url: `https://a.test/${n}`, internal: true, want: true, depth: 1, link: { type: LINK_TYPE.a, anchor: "x", alt: null, nofollow: false },
});
const one = (db: DatabaseSync, sql: string): number => (db.prepare(sql).get() as { n: number }).n;

describe("applyGuarded", () => {
  it("rolls back a half-written page so the counters match the database, then records the error row", () => {
    const { db, store, item, d } = setup();
    const out = { ...errorOutcome(item, d, "x"), targets: [target(1), target(2), target(3)], savesLinks: true } as Outcome;
    let calls = 0;
    const flaky = { ...store, enqueue: (...a: Parameters<typeof store.enqueue>) => { if (++calls === 3) throw new Error("boom"); return store.enqueue(...a); } };
    const failure = applyGuarded(flaky as typeof store, item, out, new Set(), d);
    expect(failure).toBe("boom");
    const c = store.counters();
    expect(c.discovered).toBe(one(db, "SELECT count(*) AS n FROM urls"));
    expect(c.crawled).toBe(one(db, "SELECT count(*) AS n FROM urls WHERE state >= 2"));
    expect(c.queued).toBe(one(db, "SELECT count(*) AS n FROM urls WHERE state < 2"));
    expect(c.errors).toBe(one(db, "SELECT count(*) AS n FROM urls WHERE state = 2 AND (error IS NOT NULL OR status >= 400)"));
    expect(c.discovered).toBe(1);                 // the two targets written before the throw are gone
    expect(c.errors).toBe(1);                     // the fallback row counts as an error
    expect(store.queuedCount()).toBe(0);
    expect(one(db, "SELECT state AS n FROM urls WHERE id = 1")).toBe(2);
    expect(one(db, "SELECT count(*) AS n FROM links")).toBe(0);
    store.commit();
  });

  it("returns null and keeps everything when nothing throws", () => {
    const { db, store, item, d } = setup();
    const out = { ...errorOutcome(item, d, "x"), targets: [target(1), target(2)], savesLinks: true } as Outcome;
    expect(applyGuarded(store, item, out, new Set(), d)).toBeNull();
    expect(store.counters().discovered).toBe(3);
    expect(one(db, "SELECT count(*) AS n FROM links")).toBe(2);
    store.commit();
  });
});
