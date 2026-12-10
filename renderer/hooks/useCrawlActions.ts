import { useCallback, useMemo, useRef, useState } from "react";
import type { CrawlMode } from "../../shared/crawl/types";
import { useShell } from "../shell/ShellContext";
import { errorMessage } from "../utils/errorMessage";

export interface CrawlActions {
  /** Starts a crawl and opens it. Never rejects: a failure is shown as a toast and the promise resolves. */
  start(url: string, mode: CrawlMode): Promise<void>;
  /** Adds a crawl to the end of the queue and stays where it is. Never rejects. */
  enqueue(url: string, mode: CrawlMode): Promise<void>;
  /** Resumes a paused or interrupted crawl and opens it. Never rejects. */
  resume(crawlId: string): Promise<void>;
  /** True while a start or resume from this hook is in flight; a second call meanwhile is ignored. */
  pending: boolean;
}

/** Start and resume a crawl, then open it in the workspace; shared by the Crawler, Crawls and Home screens. */
export function useCrawlActions(): CrawlActions {
  const { navigate, toast } = useShell();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const open = useCallback((id: string) => navigate({ type: "open", appId: "crawler", recordId: id }), [navigate]);

  // One at a time: a double click must not send a second request that main then refuses.
  const once = useCallback(async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try { await work(); } finally { busy.current = false; setPending(false); }
  }, []);

  const start = useCallback((url: string, mode: CrawlMode) => once(async () => {
    try {
      const { crawlId } = await window.app.invoke("crawl:start", { url, mode });
      open(crawlId);
    } catch (e) {
      toast("error", errorMessage(e));
    }
  }), [once, open, toast]);

  const enqueue = useCallback((url: string, mode: CrawlMode) => once(async () => {
    try {
      await window.app.invoke("jobs:add", { url, mode });
      toast("success", "Added to the queue", { label: "Open queue", run: () => navigate({ type: "open", appId: "jobs" }) });
    } catch (e) {
      toast("error", errorMessage(e));
    }
  }), [once, navigate, toast]);

  const resume = useCallback((crawlId: string) => once(async () => {
    try {
      await window.app.invoke("crawl:resume", crawlId);
      open(crawlId);
    } catch (e) {
      toast("error", `Could not resume the crawl. ${errorMessage(e)}`);
    }
  }), [once, open, toast]);

  return useMemo(() => ({ start, enqueue, resume, pending }), [start, enqueue, resume, pending]);
}
