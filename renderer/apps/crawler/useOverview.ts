import { useEffect, useRef, useState } from "react";
import type { CrawlStatus, Overview } from "../../../shared/crawl/types";
import { createThrottle, type Throttle } from "../../../shared/throttle";

export const OVERVIEW_INTERVAL_MS = 1000;

/**
 * Counts for the tabs, the filter list and the Issues panel. Refetches when `epoch` rises, at most once a second,
 * and once more at once when `status` changes (the final numbers). Only the latest request may set state.
 * A failed read keeps the old counts: the table reports the real error.
 */
export function useOverview(crawlId: string | null, epoch: number, status: CrawlStatus | null): Overview | null {
  const [data, setData] = useState<{ id: string; overview: Overview } | null>(null);
  const request = useRef(0);
  const throttle = useRef<Throttle<void> | null>(null);
  const run = useRef<() => void>(() => {});

  run.current = () => {
    if (!crawlId) return;
    const mine = ++request.current;
    window.app.invoke("crawl:overview", crawlId).then(
      (overview) => { if (mine === request.current) setData({ id: crawlId, overview }); },
      () => { /* keep the old counts */ },
    );
  };

  // A new crawl starts a new throttle, and a request still in flight for the old one is ignored.
  useEffect(() => {
    request.current++;
    const t = createThrottle<void>(() => run.current(), OVERVIEW_INTERVAL_MS);
    throttle.current = t;
    t.push();
    return () => { t.cancel(); request.current++; if (throttle.current === t) throttle.current = null; };
  }, [crawlId]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    throttle.current?.push();
  }, [epoch]);

  const lastStatus = useRef(status);
  useEffect(() => {
    if (lastStatus.current === status) return;
    lastStatus.current = status;
    throttle.current?.cancel();
    run.current();
  }, [status]);

  return data && data.id === crawlId ? data.overview : null;
}
