import { useCallback, useEffect, useReducer, useRef } from "react";
import type { Cell } from "../../shared/crawl/types";
import { isSuperseded } from "../../shared/superseded";
import {
  PAGE_SIZE, createCache, directionOf, epochDelay, idAt, insertPage, markStale, pagesNeeded, pagesToFetch, rowAt, touch,
  type PageCache,
} from "./pagedRowsModel";

export interface PagedRowsOptions {
  queryKey: string;
  epoch: number;
  pageSize?: number;
  fetchPage(offset: number, limit: number): Promise<{ total: number; offset: number; ids: number[]; rows: Cell[][] }>;
}

export interface PagedRows {
  total: number;
  rowAt(i: number): readonly Cell[] | undefined;
  idAt(i: number): number | undefined;
  onRange(first: number, last: number): void;
  status: "loading" | "ready" | "error";
  error: string | null;
}

interface State {
  key: string;
  cache: PageCache;
  /** Bumped when the key changes, so replies of an older query are ignored. */
  gen: number;
  status: PagedRows["status"];
  error: string | null;
  /** Latest request per page: its id and the epoch it was asked under. */
  inflight: Map<number, { id: number; epoch: number }>;
  nextId: number;
  range: { first: number; last: number } | null;
  keep: number[];
  lastRun: number;
  timer: ReturnType<typeof setTimeout> | null;
  alive: boolean;
}

const fresh = (key: string, pageSize: number, gen: number, prev?: State): State => ({
  key, cache: createCache(pageSize), gen, status: "loading", error: null, inflight: new Map(),
  nextId: prev?.nextId ?? 1, range: null, keep: [], lastRun: prev?.lastRun ?? 0, timer: null, alive: prev?.alive ?? true,
});

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Rows of a big result set, loaded a page at a time as the grid scrolls. */
export function usePagedRows(o: PagedRowsOptions): PagedRows {
  const pageSize = o.pageSize ?? PAGE_SIZE;
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const s = useRef<State | null>(null);
  const fetchRef = useRef(o.fetchPage);
  fetchRef.current = o.fetchPage;
  const epochRef = useRef(o.epoch);
  epochRef.current = o.epoch;

  // A changed query drops the cache before anything is read, so old rows never show under a new query.
  if (s.current === null) s.current = fresh(o.queryKey, pageSize, 0);
  else if (s.current.key !== o.queryKey || s.current.cache.pageSize !== pageSize) {
    if (s.current.timer) clearTimeout(s.current.timer);
    s.current = fresh(o.queryKey, pageSize, s.current.gen + 1, s.current);
  }

  const load = useCallback((pages: number[]) => {
    const st = s.current!;
    const gen = st.gen;
    const epoch = epochRef.current;
    for (const p of pages) {
      const running = st.inflight.get(p);
      if (running && running.epoch === epoch) continue;
      const id = st.nextId++;
      st.inflight.set(p, { id, epoch });
      const offset = p * st.cache.pageSize;
      fetchRef.current(offset, st.cache.pageSize).then(
        (data) => {
          const cur = s.current!;
          if (!cur.alive || cur.gen !== gen || cur.inflight.get(p)?.id !== id) return; // superseded
          cur.inflight.delete(p);
          insertPage(cur.cache, p, data, cur.keep);
          cur.status = "ready";
          cur.error = null;
          bump();
        },
        (e: unknown) => {
          const cur = s.current!;
          if (!cur.alive || cur.gen !== gen || cur.inflight.get(p)?.id !== id) return;
          cur.inflight.delete(p);
          if (isSuperseded(e)) return;
          cur.status = "error";
          cur.error = message(e);
          bump();
        },
      );
    }
  }, []);

  const onRange = useCallback((first: number, last: number) => {
    const st = s.current!;
    const dir = st.range ? directionOf(st.range.first, first) : 1;
    st.range = { first, last };
    // Before the first reply the total is unknown: ask for page 0 (or the pages the range names).
    const total = st.cache.total > 0 ? st.cache.total : Number.MAX_SAFE_INTEGER;
    const needed = pagesNeeded(first, last, st.cache.pageSize, total, dir);
    st.keep = needed;
    needed.forEach((p) => touch(st.cache, p));
    load(pagesToFetch(st.cache, needed));
  }, [load]);

  // An epoch change marks every page stale and refetches the last visible range, at most once a second.
  const seenEpoch = useRef(o.epoch);
  useEffect(() => {
    if (seenEpoch.current === o.epoch) return;
    seenEpoch.current = o.epoch;
    const st = s.current!;
    markStale(st.cache);
    if (st.timer) return; // a refetch is already waiting; it will use the newest state
    const run = () => {
      const cur = s.current!;
      cur.timer = null;
      cur.lastRun = Date.now();
      if (!cur.alive) return;
      if (!cur.range) cur.range = { first: 0, last: cur.cache.pageSize - 1 };
      const total = cur.cache.total > 0 ? cur.cache.total : Number.MAX_SAFE_INTEGER;
      const needed = pagesNeeded(cur.range.first, cur.range.last, cur.cache.pageSize, total, 0);
      cur.keep = needed;
      load(pagesToFetch(cur.cache, needed));
    };
    const wait = epochDelay(Date.now(), st.lastRun);
    if (wait === 0) run();
    else st.timer = setTimeout(run, wait);
  }, [o.epoch, load]);

  // An empty grid shows no rows and so reports no range: ask for the first page of every new query ourselves.
  useEffect(() => {
    const st = s.current!;
    if (!st.range) onRange(0, st.cache.pageSize - 1);
  }, [o.queryKey, pageSize, onRange]);

  useEffect(() => {
    const st = s.current!;
    st.alive = true;
    return () => {
      const cur = s.current!;
      cur.alive = false;
      if (cur.timer) { clearTimeout(cur.timer); cur.timer = null; }
    };
  }, []);

  const st = s.current;
  return {
    total: st.cache.total,
    rowAt: (i) => rowAt(st.cache, i),
    idAt: (i) => idAt(st.cache, i),
    onRange, status: st.status, error: st.error,
  };
}
