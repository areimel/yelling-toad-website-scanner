import { useEffect, useRef, useState } from "react";
import type { Crawl } from "../../../shared/collections/crawls";
import type { CrawlProgress } from "../../../shared/crawl/types";
import { useAppEvent } from "../../hooks/useAppEvent";
import { useCollection } from "../../hooks/useCollection";
import { isLive } from "./crawlerModel";

export interface CrawlProgressState {
  /** Progress of the crawl shown; null when it is not the one main is (or last was) running. */
  progress: CrawlProgress | null;
  /** Rises with the crawl's data (0 when not running): feeds the grid and the overview. */
  epoch: number;
  /** Some crawl is running or analysing right now (not necessarily the one shown). */
  busy: CrawlProgress | null;
  /** True once `crawl:active` has answered, so "nothing is running" is known. */
  known: boolean;
}

/**
 * `crawl:active` on mount, then `crawl:progress` pushes. A push is newer than the first answer, so an answer that
 * arrives after a push is dropped. Main may not answer yet (it rejects): that reads as "nothing running".
 */
export function useCrawlProgress(crawlId: string | null): CrawlProgressState {
  const [latest, setLatest] = useState<CrawlProgress | null>(null);
  const [known, setKnown] = useState(false);
  const pushed = useRef(false);

  useEffect(() => {
    let alive = true;
    window.app.invoke("crawl:active").then(
      (p) => { if (alive && !pushed.current) setLatest(p); if (alive) setKnown(true); },
      () => { if (alive) setKnown(true); },
    );
    return () => { alive = false; };
  }, []);

  useAppEvent("crawl:progress", (p) => {
    pushed.current = true;
    setLatest(p);
  });

  const mine = latest && crawlId !== null && latest.crawlId === crawlId ? latest : null;
  return { progress: mine, epoch: mine?.epoch ?? 0, busy: latest && isLive(latest.status) ? latest : null, known };
}

/** How long a missing record may be missing before the screen says so: a new crawl's record arrives just after start. */
export const MISSING_GRACE_MS = 800;

export interface CrawlRecordState {
  record: Crawl | null;
  loading: boolean;
  /** The list is in and has no such crawl (after a short grace). */
  missing: boolean;
}

/** The `crawls` record for an id. */
export function useCrawlRecord(crawlId: string | null, hasProgress: boolean): CrawlRecordState {
  const { items, status } = useCollection("crawls");
  const record = crawlId ? items.find((c) => c.id === crawlId) ?? null : null;
  const absent = crawlId !== null && status === "ready" && !record && !hasProgress;
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!absent) return;
    const t = setTimeout(() => setLate(true), MISSING_GRACE_MS);
    return () => clearTimeout(t);
  }, [absent, crawlId]);
  return { record, loading: crawlId !== null && !record && !late && status !== "error", missing: absent && late };
}
