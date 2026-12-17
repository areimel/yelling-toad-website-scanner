// Where the crawl databases live: userData/crawls/<crawlId>.db (+ -wal, -shm).
import { app } from "electron";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { crawlFileName, crawlFileSet, outputsDirFor, outputsFolder } from "./crawlFilesCore";

/** The folder, created (owner only) on demand. */
export function crawlsDir(): string {
  const dir = join(app.getPath("userData"), "crawls");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/** userData/outputs, created (owner only) on demand. */
export function outputsDir(): string {
  const dir = outputsFolder(app.getPath("userData"));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/** userData/outputs/<crawlId>; not created (the output run creates it). */
export const outputsDirOf = (crawlId: string): string => outputsDirFor(app.getPath("userData"), crawlId);

export function crawlPath(crawlId: string): string {
  return join(crawlsDir(), crawlFileName(crawlId));
}

export const crawlFileExists = (crawlId: string): boolean => existsSync(crawlPath(crawlId));

/** Removes the database, its -wal and -shm files and the crawl's outputs folder; anything already gone is fine. */
export function deleteCrawlFiles(crawlId: string): void {
  for (const f of crawlFileSet(crawlsDir(), crawlId)) rmSync(f, { force: true });
  rmSync(outputsDirOf(crawlId), { recursive: true, force: true });
}

/** Reset: the whole outputs folder, whatever is in it. */
export function removeAllOutputs(): void {
  rmSync(outputsFolder(app.getPath("userData")), { recursive: true, force: true });
}

export function listCrawlFiles(): string[] {
  try {
    return readdirSync(crawlsDir());
  } catch {
    return [];
  }
}
