import { useCallback, useMemo } from "react";
import type { CrawlMode } from "../../shared/crawl/types";
import { useShell } from "../shell/ShellContext";
import { errorMessage } from "../utils/errorMessage";

export interface CrawlActions {
  /** Starts a crawl and opens it. Never rejects: a failure is shown as a toast and the promise resolves. */
  start(url: string, mode: CrawlMode): Promise<void>;
  /** Resumes a paused or interrupted crawl and opens it. Never rejects. */
  resume(crawlId: string): Promise<void>;
}

/** Start and resume a crawl, then open it in the workspace; shared by the Crawler, Crawls and Home screens. */
export function useCrawlActions(): CrawlActions {
  const { navigate, toast } = useShell();
  const open = useCallback((id: string) => navigate({ type: "open", appId: "crawler", recordId: id }), [navigate]);

  const start = useCallback(async (url: string, mode: CrawlMode) => {
    try {
      const { crawlId } = await window.app.invoke("crawl:start", { url, mode });
      open(crawlId);
    } catch (e) {
      toast("error", errorMessage(e));
    }
  }, [open, toast]);

  const resume = useCallback(async (crawlId: string) => {
    try {
      await window.app.invoke("crawl:resume", crawlId);
      open(crawlId);
    } catch (e) {
      toast("error", `Could not resume the crawl. ${errorMessage(e)}`);
    }
  }, [open, toast]);

  return useMemo(() => ({ start, resume }), [start, resume]);
}
