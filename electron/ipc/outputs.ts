import { shell } from "electron";
import { existsSync } from "node:fs";
import { copyFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { removeEntry, type OutputEntry } from "../../shared/crawl/outputManifest";
import type { OutputKind } from "../../shared/crawl/outputs";
import { collection } from "../store/collection";
import { isStarting } from "../features/crawl/crawlManager";
import { outputsDirOf, crawlFileExists } from "../features/crawl/crawlFiles";
import { MISSING_MESSAGE, openReader } from "../features/crawl/crawlReader";
import { confirmReplace, pickFolder } from "../features/files";
import { log } from "../features/logger";
import { readManifest } from "../features/outputs/manifestStore";
import { crawlIsRunning, editManifest, isBuilding, listManifests, NOT_FINISHED, requestOutputs } from "../features/outputs/outputJobs";
import { readReport, readSitemapOrigins, readSitemapRows, readTreeChildren } from "../features/outputs/outputRead";
import { getWindow } from "../window";
import { handle } from "./handle";
import { outputsArgs as a } from "./outputsArgs";

/** The entry of a kind in a crawl's manifest; throws the plain message when there is none. */
function entryOf(crawlId: string, kind: OutputKind): OutputEntry {
  const e = readManifest(outputsDirOf(crawlId), crawlId).entries.find((x) => x.id === kind);
  if (e === undefined) throw new Error("Those outputs no longer exist.");
  return e;
}

/** A read connection for the model, which lives in the crawl file (so a deleted output file does not break the view). */
function withReader<T>(crawlId: string, fn: (db: ReturnType<typeof openReader>) => T): T {
  if (isStarting(crawlId)) throw new Error("The crawl is still starting. Try again in a moment.");
  if (!crawlFileExists(crawlId)) throw new Error(MISSING_MESSAGE);
  const db = openReader(crawlId);
  try { return fn(db); } finally { try { db.close(); } catch { /* already closed */ } }
}

const sitemapEntry = (crawlId: string, kind: OutputKind): OutputEntry => {
  if (kind !== "sitemap") throw new Error("That is not a sitemap.");
  return entryOf(crawlId, kind);
};

async function saveAs(crawlId: string, kind: OutputKind): Promise<{ saved: boolean; folder: string | null }> {
  const entry = entryOf(crawlId, kind);
  const dir = outputsDirOf(crawlId);
  const files = entry.files.filter((f) => existsSync(join(dir, f)));
  if (files.length === 0) throw new Error("There are no files to save.");
  const folder = await pickFolder("Save outputs in");
  if (folder === null || getWindow() === null) return { saved: false, folder: null };
  let copied = 0;
  for (const f of files) {
    const target = join(folder, f);
    if (!(await confirmReplace(target)) || getWindow() === null) continue;
    await copyFile(join(dir, f), target);
    copied++;
  }
  return { saved: copied > 0, folder: copied > 0 ? folder : null };
}

export function register(): void {
  handle("outputs:list", a.none, () => listManifests());
  handle("outputs:make", a.make, async ({ crawlId, spec }) => {
    const rec = collection("crawls").get(crawlId);
    if (rec === undefined || crawlIsRunning(crawlId) || (rec.status !== "done" && rec.status !== "stopped")) throw new Error(NOT_FINISHED);
    if (!crawlFileExists(crawlId)) throw new Error(MISSING_MESSAGE);
    await requestOutputs(crawlId, spec);
  });
  handle("outputs:remove", a.target, async ({ crawlId, outputId }) => {
    const entry = entryOf(crawlId, outputId);
    if (entry.state === "pending" && isBuilding(crawlId)) throw new Error("These outputs are being made. Try again when they are ready.");
    const dir = outputsDirOf(crawlId);
    for (const f of entry.files) await rm(join(dir, f), { force: true });
    await editManifest(crawlId, (m) => removeEntry(m, outputId));
  });
  handle("outputs:report", a.target, ({ crawlId, outputId }) => {
    if (outputId !== "report") throw new Error("That is not a report.");
    const entry = entryOf(crawlId, outputId);
    const sitemapFiles = readManifest(outputsDirOf(crawlId), crawlId).entries.find((e) => e.id === "sitemap")?.files.filter((f) => f.endsWith(".xml")) ?? [];
    return withReader(crawlId, (db) => readReport(db, crawlId, entry.createdAt, sitemapFiles));
  });
  handle("outputs:sitemap-origins", a.origins, ({ crawlId, outputId }) => {
    const entry = sitemapEntry(crawlId, outputId);
    return withReader(crawlId, (db) => readSitemapOrigins(db, entry.options.all));
  });
  handle("outputs:sitemap-tree", a.tree, ({ crawlId, outputId, origin, path }) => {
    const entry = sitemapEntry(crawlId, outputId);
    return withReader(crawlId, (db) => readTreeChildren(db, { all: entry.options.all, origin, path }));
  });
  handle("outputs:sitemap-rows", a.rows, ({ crawlId, outputId, offset, limit, search }) => {
    const entry = sitemapEntry(crawlId, outputId);
    return withReader(crawlId, (db) => readSitemapRows(db, { all: entry.options.all, offset, limit, search }));
  });
  handle("outputs:save-as", a.target, ({ crawlId, outputId }) => saveAs(crawlId, outputId));
  handle("outputs:show", a.target, async ({ crawlId, outputId }) => {
    const entry = entryOf(crawlId, outputId);
    const dir = outputsDirOf(crawlId);
    const first = entry.files.map((f) => join(dir, f)).find((p) => existsSync(p));
    if (first !== undefined) shell.showItemInFolder(first);
    else if (existsSync(dir)) {
      const err = await shell.openPath(dir);
      if (err !== "") log.warn("outputs", `Could not open ${dir}: ${err}`);
    } else throw new Error("The files are missing.");
  });
}
