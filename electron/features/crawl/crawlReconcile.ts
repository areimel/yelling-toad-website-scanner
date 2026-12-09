import { collection } from "../../store/collection";
import { log } from "../logger";
import { listCrawlFiles } from "./crawlFiles";
import { protectedCrawlIds, reconcilePlan } from "./crawlManagerCore";
import { activeCrawlId } from "./crawlManager";
import { readCrawlLock } from "./dataFolder";

/**
 * Startup, and when a watched CLI crawl lock goes away: a crawl left running or analysing was cut off, unless the command line tool is running it right now. Strays are logged, never deleted. */
export function reconcileCrawls(): void {
  try {
    // The list in memory predates app.lock (a CLI crawl may have created its record since): read it again before writing.
    collection("crawls").reload();
    const records = collection("crawls").list();
    const own = activeCrawlId();
    const keep = [...protectedCrawlIds(readCrawlLock()), ...(own === null ? [] : [own])];   // the app's own running crawl is not cut off
    const plan = reconcilePlan(records, listCrawlFiles(), keep);
    for (const id of plan.interrupt) collection("crawls").update(id, { status: "interrupted" }, { keepUpdatedAt: true });
    if (plan.interrupt.length > 0) log.info("crawl", `${plan.interrupt.length} crawl(s) were interrupted by the last shutdown`);
    if (plan.orphanFiles.length > 0) log.warn("crawl", `Crawl files with no record: ${plan.orphanFiles.join(", ")}`);
    if (plan.missingFiles.length > 0) log.warn("crawl", `Crawl records with no file: ${plan.missingFiles.join(", ")}`);
  } catch (e) {
    log.warn("crawl", "Could not check the crawls at startup", e);
  }
}
