// The worker's single-writer store over one crawl database. Pure Node (node:sqlite), never imports electron.
// All writes belong inside the caller's transaction: begin(), write a page or many, commit() every ~100 pages or 250 ms.
import type { DatabaseSync, StatementSync } from "node:sqlite";
import type { CrawlConfig, CrawlCounters, CrawlMode, CrawlStatus, LinkTypeValue, UrlFacts, UrlStateValue } from "../../shared/crawl/types";
import type { ResourceKind } from "../../shared/crawl/facts";
import { URL_STATE } from "../../shared/crawl/types";
import type { LiveIssueId } from "../../shared/crawl/issues";
import { META_KEYS } from "./schema";
import { SQL, hostOf, isErrorRow, urlValues } from "./crawlStoreSql";

export interface CrawlMeta {
  startUrl: string; mode: CrawlMode; config: CrawlConfig; status: CrawlStatus; startedAt: number; elapsedMs: number; epoch: number;
}
export interface QueuedUrl { id: number; url: string; depth: number; internal: boolean }
export interface LinkInput { toId: number; type: LinkTypeValue; anchor: string | null; alt: string | null; nofollow: boolean }
export interface SaveExtra { headers: [string, string][]; issues: LiveIssueId[]; redirectTo: number | null; state: UrlStateValue }
export type SkipReason = "blocked_robots" | "limit";

const MAX_HEADERS = 64;
const MAX_HEADER_VALUE = 8192;

export function createCrawlStore(db: DatabaseSync, o: { now(): number; batchSize?: number }) {
  const batchSize = o.batchSize ?? 100;
  const stmts = new Map<string, StatementSync>();
  const st = (sql: string): StatementSync => {
    let s = stmts.get(sql);
    if (s === undefined) { s = db.prepare(sql); stmts.set(sql, s); }
    return s;
  };
  const setMeta = (key: string, value: string): void => { st(SQL.metaSet).run(key, value); };
  const getMetaAll = (): Map<string, string> =>
    new Map((st(SQL.metaAll).all() as { key: string; value: string }[]).map((r) => [r.key, r.value]));

  // In-memory state, loaded from the file so a resume continues. Snapshotted at begin() and restored on rollback.
  const init = st(SQL.initCounters).get() as Record<string, number>;
  const state = {
    c: { crawled: init.crawled, queued: init.queued, discovered: init.discovered, errors: init.errors,
      issues: (st(SQL.issueCount).get() as { n: number }).n } as CrawlCounters,
    waiting: init.waiting, maxId: init.maxId, epoch: Number(getMetaAll().get(META_KEYS.epoch) ?? 0),
  };
  let snapshot: typeof state | null = null;
  let inTx = false;
  let pending = 0;

  function begin(): void {
    if (inTx) return;
    db.exec("BEGIN IMMEDIATE");
    inTx = true;
    pending = 0;
    snapshot = { c: { ...state.c }, waiting: state.waiting, maxId: state.maxId, epoch: state.epoch };
  }
  function commit(): void {
    if (!inTx) return;
    db.exec("COMMIT");
    inTx = false;
    snapshot = null;
    pending = 0;
  }
  function rollback(): void {
    if (!inTx) return;
    try { db.exec("ROLLBACK"); } catch { /* already gone */ }
    inTx = false;
    if (snapshot !== null) Object.assign(state, { c: snapshot.c, waiting: snapshot.waiting, maxId: snapshot.maxId, epoch: snapshot.epoch });
    snapshot = null;
    pending = 0;
  }

  /** Moves a row out of its previous state and into `next` (counters only). Returns nothing. */
  function transition(prev: { state: number; status: number | null; error: string | null }, next: number, status: number | null, error: string | null): void {
    const c = state.c;
    if (prev.state === URL_STATE.queued) state.waiting--;
    if (prev.state < 2 && next >= 2) { c.crawled++; c.queued--; }
    if (prev.state === URL_STATE.done && isErrorRow(prev.status, prev.error)) c.errors--;
    if (next === URL_STATE.done && isErrorRow(status, error)) c.errors++;
  }
  const prevOf = (id: number): { state: number; status: number | null; error: string | null } => {
    const p = st(SQL.prev).get(id) as { state: number; status: number | null; error: string | null } | undefined;
    if (p === undefined) throw new Error(`No URL row ${id}`);
    return p;
  };

  return {
    // ---- meta -----------------------------------------------------------------------------------------------
    /** Writes start_url, mode, config, status "running", started_at, elapsed 0 and epoch 0 if they are not there yet. */
    initCrawl(c: { startUrl: string; mode: CrawlMode; config: CrawlConfig }): void {
      const add = st(SQL.metaAdd);
      add.run(META_KEYS.startUrl, c.startUrl);
      add.run(META_KEYS.mode, c.mode);
      add.run(META_KEYS.config, JSON.stringify(c.config));
      add.run(META_KEYS.status, "running");
      add.run(META_KEYS.startedAt, String(o.now()));
      add.run(META_KEYS.elapsedMs, "0");
      add.run(META_KEYS.epoch, "0");
    },
    /** The crawl as stored, or null when initCrawl never ran (or the config is unreadable). */
    readCrawl(): CrawlMeta | null {
      const m = getMetaAll();
      const startUrl = m.get(META_KEYS.startUrl);
      const config = m.get(META_KEYS.config);
      if (startUrl === undefined || config === undefined) return null;
      try {
        return {
          startUrl, mode: (m.get(META_KEYS.mode) ?? "raw") as CrawlMode, config: JSON.parse(config) as CrawlConfig,
          status: (m.get(META_KEYS.status) ?? "running") as CrawlStatus, startedAt: Number(m.get(META_KEYS.startedAt) ?? 0),
          elapsedMs: Number(m.get(META_KEYS.elapsedMs) ?? 0), epoch: Number(m.get(META_KEYS.epoch) ?? 0),
        };
      } catch { return null; }
    },
    /** Stores the status the worker last set. */
    setStatus(status: CrawlStatus): void { setMeta(META_KEYS.status, status); },
    /** Stores the total crawling time across sessions. */
    setElapsed(ms: number): void { setMeta(META_KEYS.elapsedMs, String(Math.round(ms))); },
    /** Stores finished_at = now. */
    finish(): void { setMeta(META_KEYS.finishedAt, String(o.now())); },

    // ---- frontier -------------------------------------------------------------------------------------------
    /**
     * Adds a URL as queued, or finds it. An existing row keeps its first found_from and takes the smaller depth.
     * One statement (upsert with RETURNING); isNew is id > the highest id seen. `held` is true for a known row skipped
     * as "limit" (state skipped, no index reason): one a later wanted link may revive. The database is the only record
     * of it, so a rolled-back savepoint can never leave it out of step.
     */
    enqueue(url: string, info: { internal: boolean; depth: number; foundFrom: number | null }): { id: number; isNew: boolean; held: boolean } {
      const row = st(SQL.enqueue).get(url, hostOf(url), info.internal ? 1 : 0, info.depth, info.foundFrom) as
        { id: number; state: number; index_reason: string | null };
      const isNew = row.id > state.maxId;
      if (isNew) {
        state.maxId = row.id;
        state.c.discovered++;
        state.c.queued++;
        state.waiting++;
      }
      return { id: row.id, isNew, held: !isNew && row.state === URL_STATE.skipped && row.index_reason === null };
    },
    /** The id of a known URL, or null. */
    idOf(url: string): number | null {
      const r = st(SQL.idOf).get(url) as { id: number } | undefined;
      return r === undefined ? null : r.id;
    },
    /** Takes up to `limit` queued URLs, breadth first (depth, then id), and marks them fetching. */
    takeQueued(limit: number, opts: { internalOnly?: boolean } = {}): QueuedUrl[] {
      const rows = st(SQL.take).all(opts.internalOnly === true ? 1 : 0, limit) as { id: number; url: string; depth: number; internal: number }[];
      rows.sort((a, b) => a.depth - b.depth || a.id - b.id);
      state.waiting -= rows.length;
      return rows.map((r) => ({ id: r.id, url: r.url, depth: r.depth, internal: r.internal === 1 }));
    },
    /** Puts a fetching URL back in the queue. */
    requeue(id: number): void { state.waiting += Number(st(SQL.requeue).run(id).changes); },
    /** Resume: every fetching row goes back to queued. Returns how many. */
    resetFetching(): number {
      const n = Number(st(SQL.resetFetching).run().changes);
      state.waiting += n;
      return n;
    },
    /**
     * Puts a URL skipped for "limit" back in the queue (a link that may be followed reached it later). Rows blocked by
     * robots.txt are never revived. True when the row changed.
     */
    revive(id: number): boolean {
      const n = Number(st(SQL.revive).run(id).changes);
      if (n > 0) { state.c.crawled--; state.c.queued++; state.waiting++; pending++; }
      return n > 0;
    },
    /** URLs waiting (state queued, not fetching). Kept in memory. */
    queuedCount(): number { return state.waiting; },

    // ---- results --------------------------------------------------------------------------------------------
    /**
     * Writes every urls column from `facts`, the response headers (at most 64, values cut to 8 KB) and the live issue rows.
     * Meant to be called once per URL, from state fetching. `extra.state` is done (2) or skipped (3).
     */
    saveUrl(id: number, facts: UrlFacts, extra: SaveExtra): void {
      const prev = prevOf(id);
      st(SQL.save).run(...urlValues(id, facts, extra.state, extra.redirectTo, o.now()));
      const headers = extra.headers.slice(0, MAX_HEADERS).map(([k, v]) => [k, v.length > MAX_HEADER_VALUE ? v.slice(0, MAX_HEADER_VALUE) : v]);
      st(SQL.response).run(id, JSON.stringify(headers));
      const ins = st(SQL.issue);
      for (const issue of extra.issues) state.c.issues += Number(ins.run(issue, id).changes);
      transition(prev, extra.state, facts.status, facts.error);
      pending++;
    },
    /**
     * Stores a page's links: de-duplicated by (toId, type), `pos` in document order, replacing any earlier rows of the page.
     * Sets outlinks (anchor links) and ext_outlinks (anchor links to external URLs). One statement per link.
     */
    saveLinks(fromId: number, links: readonly LinkInput[]): void {
      st(SQL.delLinks).run(fromId);
      const ins = st(SQL.link);
      const seen = new Set<number>();
      let pos = 0;
      for (const l of links) {
        const key = l.toId * 8 + l.type;
        if (seen.has(key)) continue;
        seen.add(key);
        ins.run(fromId, l.toId, l.type, l.anchor, l.alt, l.nofollow ? 1 : 0, pos++);
      }
      st(SQL.outCounts).run(fromId);
    },
    /** A URL that was never fetched: state skipped, crawled_at set; "blocked_robots" also records that issue (internal URLs). */
    markSkipped(id: number, reason: SkipReason, kind?: ResourceKind): void {
      const prev = prevOf(id);
      st(SQL.skip).run(o.now(), reason === "blocked_robots" ? "blocked_robots" : null, kind ?? null, id);
      if (reason === "blocked_robots") state.c.issues += Number(st(SQL.skipIssue).run(id).changes);
      transition(prev, URL_STATE.skipped, null, null);
      pending++;
    },
    /**
     * Every queued internal URL marked skipped ("limit") in one statement, for when maxUrls is reached. Returns how many.
     * The counters move as markSkipped would move them one by one.
     */
    skipQueuedInternal(): number {
      const n = Number(st(SQL.skipQueuedInternal).run(o.now()).changes);
      state.waiting -= n;
      state.c.crawled += n;
      state.c.queued -= n;
      pending += n;
      return n;
    },

    // ---- counters -------------------------------------------------------------------------------------------
    /** A copy of the live counters. */
    counters(): CrawlCounters { return { ...state.c }; },
    /** epoch + 1, stored in meta. Call after a commit that changed data the page can see. */
    bumpEpoch(): number {
      state.epoch++;
      setMeta(META_KEYS.epoch, String(state.epoch));
      return state.epoch;
    },

    // ---- batching -------------------------------------------------------------------------------------------
    /** Opens the write transaction (no-op when open). */
    begin,
    /** Commits it (no-op when none is open). */
    commit,
    /** Undoes it and restores the in-memory counters (no-op when none is open). */
    rollback,
    /** True while a transaction is open. */
    isOpen(): boolean { return inTx; },
    /** True once saveUrl/markSkipped ran batchSize times in this transaction: time to commit. */
    due(): boolean { return pending >= batchSize; },
    /**
     * Runs fn inside the open transaction as a savepoint. If it throws, its writes are rolled back, the in-memory
     * counters return to what they were before it ran, and the error is rethrown (the transaction stays open).
     */
    guarded<T>(fn: () => T): T {
      if (!inTx) throw new Error("guarded() needs an open transaction");
      const before = { c: { ...state.c }, waiting: state.waiting, maxId: state.maxId, epoch: state.epoch };
      const pendingBefore = pending;
      db.exec("SAVEPOINT page");
      try {
        const out = fn();
        db.exec("RELEASE page");
        return out;
      } catch (e) {
        db.exec("ROLLBACK TO page");
        db.exec("RELEASE page");
        Object.assign(state, before);
        pending = pendingBefore;
        throw e;
      }
    },
    /** Runs fn in its own transaction (joins an open one); rolls back, restoring counters, and rethrows on error. */
    batch<T>(fn: () => T): T {
      if (inTx) return fn();
      begin();
      try { const out = fn(); commit(); return out; } catch (e) { rollback(); throw e; }
    },
    /** Commits anything open and releases the prepared statements. The db itself stays open (the caller closes it). */
    close(): void {
      commit();
      stmts.clear();
    },
  };
}

export type CrawlStore = ReturnType<typeof createCrawlStore>;
