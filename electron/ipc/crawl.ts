import { clipboard, shell } from "electron";
import { queryLinks, queryUrl } from "../features/crawl/crawlDetail";
import { epochOf, activeProgress, deleteCrawl, isStarting, pauseCrawl, resumeCrawl, startCrawl, stopCrawl } from "../features/crawl/crawlManager";
import { isHttpUrl } from "../features/crawl/crawlManagerCore";
import { queryOverview, queryRows } from "../features/crawl/crawlQuery";
import { readerFor } from "../features/crawl/crawlReader";
import { createOverviewCache, type OverviewStamp } from "../features/crawl/overviewCacheCore";
import { exportCsv } from "../features/crawl/csvExport";
import { setQueueHold } from "../features/jobs/jobQueue";
import { cancelOutputsOf } from "../features/outputs/outputJobs";
import type { Overview } from "../../shared/crawl/types";
import { META_KEYS } from "../engine/schema";
import { handle } from "./handle";
import { crawlArgs as a } from "./crawlArgs";

/** The read connection of a crawl; a crawl whose worker has not posted ready has nothing to read yet. */
function reader(crawlId: string) {
  if (isStarting(crawlId)) throw new Error("The crawl is still starting. Try again in a moment.");
  return readerFor(crawlId);
}

function urlOf(crawlId: string, urlId: number): string {
  const row = reader(crawlId).prepare("SELECT url FROM urls WHERE id = ?").get(urlId) as { url: string } | undefined;
  if (row === undefined) throw new Error("That address is not in this crawl.");
  return row.url;
}

const overviews = createOverviewCache<Overview>({ now: () => performance.now() });

/** crawl:overview through the cache: the file's own epoch and status say whether the last answer still holds. */
function overview(crawlId: string): Overview {
  const db = reader(crawlId);
  const meta = new Map((db.prepare("SELECT key, value FROM meta WHERE key IN (?, ?)").all(META_KEYS.epoch, META_KEYS.status) as
    { key: string; value: string }[]).map((r) => [r.key, r.value]));
  const stamp: OverviewStamp = { epoch: meta.get(META_KEYS.epoch) ?? "", status: meta.get(META_KEYS.status) ?? "" };
  return overviews.get(crawlId, stamp, () => queryOverview(db));
}

export function register(): void {
  // A manual start lifts the hold only once the crawl is running: lifting first would let the queue race it.
  handle("crawl:start", a.start, async (args) => { const r = await startCrawl(args); setQueueHold(false); return r; });
  handle("crawl:pause", a.id, (id) => pauseCrawl(id));
  handle("crawl:resume", a.id, async (id) => { await resumeCrawl(id); setQueueHold(false); });
  handle("crawl:stop", a.id, (id) => stopCrawl(id));
  // A build of this crawl's outputs stops first, so it cannot write into a folder that is about to go.
  handle("crawl:delete", a.id, async (id) => { await cancelOutputsOf(id); deleteCrawl(id); });
  handle("crawl:active", a.none, () => activeProgress());
  handle("crawl:rows", a.rows, (q) => queryRows(reader(q.crawlId), q, epochOf(q.crawlId)));
  handle("crawl:overview", a.id, (id) => overview(id));
  handle("crawl:url", a.idUrl, (id, urlId) => queryUrl(reader(id), urlId));
  handle("crawl:links", a.links, (q) => queryLinks(reader(q.crawlId), q));
  handle("crawl:export-csv", a.exportQuery, (q) => {
    if (isStarting(q.crawlId)) throw new Error("The crawl is still starting. Try again in a moment.");
    return exportCsv(q);
  });
  handle("crawl:open-url", a.idUrl, async (id, urlId) => {
    const url = urlOf(id, urlId);
    if (!isHttpUrl(url)) throw new Error("Only http and https addresses can be opened.");
    await shell.openExternal(url);
  });
  handle("crawl:copy-url", a.idUrl, (id, urlId) => { clipboard.writeText(urlOf(id, urlId)); });
}

