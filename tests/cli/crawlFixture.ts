// Test helper: a data folder on disk with a crawls.json and, per crawl, a real crawl file (the schema's tables, the
// sampleCrawlDb rows and a meta table). `makeDataDir({crawls: [...]})` returns the folder, the ids and the paths.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { META_KEYS } from "../../electron/engine/schema";
import { setMeta } from "../../electron/store/sql/dbCore";
import type { CrawlConfig } from "../../shared/crawl/types";
import type { CrawlMode, CrawlStatus } from "../../shared/crawl/status";
import { defaultCrawlSettings, toCrawlConfig } from "../../shared/crawl/crawlSettings";
import { sampleCrawlDb } from "../crawl/queryDb";
import { tempDir } from "./cliIo";

export interface FixtureCrawl {
  /** 16 hex characters; default derived from the position (`0001000000000000`, ...). */
  id?: string;
  name?: string;
  startUrl?: string;
  mode?: CrawlMode;
  /** The record's status; the crawl file's meta says the same unless `metaStatus` is given. */
  status?: CrawlStatus;
  metaStatus?: CrawlStatus;
  startedAt?: number;
  finishedAt?: number | null;
  elapsedMs?: number;
  urlCount?: number;
  issueCount?: number;
  /** false: the record has no crawl file. Default true. */
  file?: boolean;
  config?: CrawlConfig;
}

export interface FixtureResult {
  dataDir: string;
  /** In the order given. */
  ids: string[];
  paths: string[];
  crawlsDir: string;
}

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);

export function makeDataDir(o: { crawls?: FixtureCrawl[]; dataDir?: string } = {}): FixtureResult {
  const dataDir = o.dataDir ?? tempDir("cli-data-");
  const crawlsDir = join(dataDir, "crawls");
  const items: Record<string, unknown>[] = [];
  const ids: string[] = [];
  const paths: string[] = [];
  (o.crawls ?? []).forEach((c, i) => {
    const id = c.id ?? `${String(i + 1).padStart(4, "0")}000000000000`;
    const startedAt = c.startedAt ?? T0 + i * 3_600_000;
    const status = c.status ?? "done";
    const finishedAt = c.finishedAt === undefined ? (status === "done" || status === "stopped" ? startedAt + 65_000 : null) : c.finishedAt;
    items.push({
      id, createdAt: startedAt, updatedAt: startedAt, name: c.name ?? `site${i + 1}.example`, startUrl: c.startUrl ?? `https://site${i + 1}.example/`,
      mode: c.mode ?? "raw", status, urlCount: c.urlCount ?? 25, issueCount: c.issueCount ?? 13, startedAt, finishedAt,
    });
    const path = join(crawlsDir, `${id}.db`);
    ids.push(id);
    paths.push(path);
    if (c.file === false) return;
    mkdirSync(crawlsDir, { recursive: true });
    const mem = sampleCrawlDb();
    mem.exec(`VACUUM INTO '${path.replace(/'/g, "''")}'`);
    mem.close();
    const db = new DatabaseSync(path);
    setMeta(db, META_KEYS.startUrl, c.startUrl ?? `https://site${i + 1}.example/`);
    setMeta(db, META_KEYS.mode, c.mode ?? "raw");
    setMeta(db, META_KEYS.config, JSON.stringify(c.config ?? toCrawlConfig(defaultCrawlSettings())));
    setMeta(db, META_KEYS.status, c.metaStatus ?? status);
    setMeta(db, META_KEYS.startedAt, String(startedAt));
    if (finishedAt !== null) setMeta(db, META_KEYS.finishedAt, String(finishedAt));
    setMeta(db, META_KEYS.elapsedMs, String(c.elapsedMs ?? 65_000));
    db.close();
  });
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, "crawls.json"), JSON.stringify({ version: 1, items }));
  return { dataDir, ids, paths, crawlsDir };
}
