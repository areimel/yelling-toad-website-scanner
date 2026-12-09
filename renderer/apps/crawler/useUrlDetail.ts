import { useEffect, useRef, useState } from "react";
import type { UrlDetail } from "../../../shared/crawl/types";
import { isSuperseded } from "../../../shared/superseded";
import { createThrottle, type Throttle } from "../../../shared/throttle";

export type UrlDetailStatus = "idle" | "loading" | "ready" | "missing" | "error";

export interface UrlDetailState {
  detail: UrlDetail | null;
  status: UrlDetailStatus;
  error: string | null;
}

interface Held extends UrlDetailState { key: string }

/** How often a changed epoch may refetch the open URL. */
export const REFETCH_MS = 1000;

const IDLE: UrlDetailState = { detail: null, status: "idle", error: null };
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * The open URL's full row. Only the latest request may set state; a changed epoch refetches (at most once a
 * second) and keeps showing the old detail until the new one arrives.
 */
export function useUrlDetail(crawlId: string, urlId: number | null, epoch: number): UrlDetailState {
  const key = urlId === null ? "" : `${crawlId}:${urlId}`;
  const [held, setHeld] = useState<Held>({ key: "", ...IDLE });
  const throttle = useRef<Throttle<void> | null>(null);
  const seenEpoch = useRef(epoch);

  useEffect(() => {
    if (urlId === null) { throttle.current = null; setHeld({ key: "", ...IDLE }); return; }
    let alive = true;
    let latest = 0;
    setHeld({ key, detail: null, status: "loading", error: null });
    const run = (): void => {
      const mine = ++latest;
      window.app.invoke("crawl:url", crawlId, urlId).then(
        (detail) => {
          if (!alive || mine !== latest) return;
          setHeld({ key, detail, status: detail ? "ready" : "missing", error: null });
        },
        (e: unknown) => {
          if (!alive || mine !== latest || isSuperseded(e)) return;
          setHeld((prev) => ({ key, detail: prev.key === key ? prev.detail : null, status: "error", error: message(e) }));
        },
      );
    };
    const th = createThrottle<void>(run, REFETCH_MS);
    throttle.current = th;
    th.push();
    return () => { alive = false; th.cancel(); if (throttle.current === th) throttle.current = null; };
  }, [crawlId, urlId, key]);

  useEffect(() => {
    if (seenEpoch.current === epoch) return;
    seenEpoch.current = epoch;
    throttle.current?.push();
  }, [epoch]);

  return held.key === key ? held : { detail: null, status: urlId === null ? "idle" : "loading", error: null };
}
