// Where the crawl databases live: userData/crawls/<crawlId>.db (+ -wal, -shm).
import { app } from "electron";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { crawlFileName, crawlFileSet } from "./crawlFilesCore";

/** The folder, created (owner only) on demand. */
export function crawlsDir(): string {
  const dir = join(app.getPath("userData"), "crawls");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export function crawlPath(crawlId: string): string {
  return join(crawlsDir(), crawlFileName(crawlId));
}

export const crawlFileExists = (crawlId: string): boolean => existsSync(crawlPath(crawlId));

/** Removes the database and its -wal and -shm files; a file that is already gone is fine. */
export function deleteCrawlFiles(crawlId: string): void {
  for (const f of crawlFileSet(crawlsDir(), crawlId)) rmSync(f, { force: true });
}

export function listCrawlFiles(): string[] {
  try {
    return readdirSync(crawlsDir());
  } catch {
    return [];
  }
}
