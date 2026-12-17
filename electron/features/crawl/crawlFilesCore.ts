// Pure helpers for the crawl database files and the CSV file name. Never imports electron.
import { join } from "node:path";

const ID = /^[0-9a-f]{16}$/;
const FILE = /^([0-9a-f]{16})\.db(-wal|-shm)?$/;

/** The database file name of a crawl; throws unless the id is 16 lowercase hex characters. */
export function crawlFileName(crawlId: string): string {
  if (!ID.test(crawlId)) throw new Error("Invalid crawl id");
  return `${crawlId}.db`;
}

/** The database file and its -wal and -shm companions, inside `dir`. */
export function crawlFileSet(dir: string, crawlId: string): string[] {
  const name = crawlFileName(crawlId);
  return [name, `${name}-wal`, `${name}-shm`].map((n) => join(dir, n));
}

/** `<dataDir>/outputs`: one folder per crawl inside it. */
export const outputsFolder = (dataDir: string): string => join(dataDir, "outputs");

/** `<dataDir>/outputs/<crawlId>`; throws "Invalid crawl id" unless the id is 16 lowercase hex characters. */
export function outputsDirFor(dataDir: string, crawlId: string): string {
  crawlFileName(crawlId);
  return join(outputsFolder(dataDir), crawlId);
}

/** The crawl id a file name belongs to (.db, -wal or -shm), or null for any other name. */
export function crawlIdOfFile(name: string): string | null {
  const m = FILE.exec(name);
  return m === null ? null : m[1];
}

const safePart = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9.-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);

/** `<host>-<view>-<yyyy-mm-dd>.csv`, the host and view cut down to a-z, 0-9, dots and hyphens; the date is local. */
export function exportFileName(startUrl: string, viewId: string, now: Date): string {
  let host = "";
  try { host = new URL(startUrl).host; } catch { host = ""; }
  const pad = (n: number): string => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `${safePart(host) || "crawl"}-${safePart(viewId) || "export"}-${date}.csv`;
}

/**
 * Compares the files in the crawls folder with the crawl records. `missingFiles`: record ids with no .db file.
 * `orphanFiles`: names of crawl files (.db, -wal, -shm) whose id has no record. Other names are ignored.
 */
export function orphans(fileNames: string[], recordIds: string[]): { missingFiles: string[]; orphanFiles: string[] } {
  const records = new Set(recordIds);
  const haveDb = new Set<string>();
  const orphanFiles: string[] = [];
  for (const name of fileNames) {
    const id = crawlIdOfFile(name);
    if (id === null) continue;
    if (name.endsWith(".db")) haveDb.add(id);
    if (!records.has(id)) orphanFiles.push(name);
  }
  return { missingFiles: recordIds.filter((id) => !haveDb.has(id)), orphanFiles };
}
