// A crawl of the fixture site through the engine, in process: shared by the engine tests.
import { afterAll } from "vitest";
import { createEngine, type Engine, type EngineDeps } from "../../electron/engine/engine";
import type { WorkerToMain } from "../../shared/crawl/protocol";
import type { CrawlConfig, CrawlMode } from "../../shared/crawl/types";
import { startFixtureSite } from "../../scripts/lib/fixtureSite.mjs";
import { TEST_CONFIG, openCrawlDb, readCrawl, tempDbPath } from "./engineHelpers";

export type Site = Awaited<ReturnType<typeof startFixtureSite>>;
const sites: Site[] = [];
export const newSite = async () => { const s = await startFixtureSite({ slowMs: 50, bigBytes: 60_000 }); sites.push(s); return s; };
afterAll(async () => { await Promise.all(sites.map((s) => s.close())); });

export interface CrawlOpts {
  config?: Partial<CrawlConfig>; mode?: CrawlMode; render?: EngineDeps["render"]; path?: string; resume?: boolean;
  onMsg?(m: WorkerToMain, engine: Engine): void;
}

export async function crawl(site: Site, o: CrawlOpts = {}) {
  const path = o.path ?? tempDbPath();
  const db = openCrawlDb(path);
  const msgs: WorkerToMain[] = [];
  let engine: Engine | null = null;
  engine = createEngine({
    db, now: Date.now, maxHtmlBytes: 50_000, commitMs: 20, batchSize: 5, render: o.render,
    start: { crawlId: "0123456789abcdef", startUrl: site.url + "/", mode: o.mode ?? "raw", config: { ...TEST_CONFIG, ...o.config }, resume: o.resume ?? false },
    post: (m) => { msgs.push(m); if (engine !== null) o.onMsg?.(m, engine); },
  });
  const end = await engine.done;
  db.close();
  const statuses = msgs.filter((m) => m.t === "status").map((m) => (m.t === "status" ? m.status : ""));
  return { end, msgs, statuses, path, data: readCrawl(path, site) };
}

