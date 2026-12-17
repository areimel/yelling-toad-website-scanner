// Export / import / reset of the whole bundle. The dialogs are the shared helpers in features/files.ts.
import { readFile, stat, writeFile } from "node:fs/promises";
import { brand } from "../../shared/brand";
import { COLLECTIONS, type CollectionName } from "../../shared/collections";
import { BUNDLE_EXCLUDED } from "../features/crawl/crawlDataPolicy";
import { resetCrawls } from "../features/crawl/crawlManager";
import { pickOpenFile, pickSaveFile } from "../features/files";
import { resumeQueue, suspendQueue } from "../features/jobs/jobQueue";
import { resumeOutputs, suspendOutputs } from "../features/outputs/outputJobs";
import { switchOffSchedules } from "../features/jobs/scheduleRunner";
import { getWindow } from "../window";
import { getBackend } from "./backend";
import { collection } from "./collection";
import { applyCollections, buildBundle, healBundle } from "./bundle";
import { getSettings, resetSettings, updateSettings } from "./settings";

const MAX_IMPORT_BYTES = 50 * 1024 * 1024;
const names = Object.keys(COLLECTIONS) as CollectionName[];
/** Export and import skip the collections whose records are backed by files the bundle cannot carry (the crawls). */
const bundled = names.filter((n) => !BUNDLE_EXCLUDED.includes(n));
const FILTERS = [{ name: "JSON", extensions: ["json"] }];

export async function exportData(): Promise<{ saved: boolean }> {
  const filePath = await pickSaveFile({
    title: "Export data", filters: FILTERS,
    defaultName: `${brand.packageName}-data-${new Date().toISOString().slice(0, 10)}.json`,
  });
  if (!filePath || !getWindow()) return { saved: false };
  const collections = Object.fromEntries(bundled.map((n) => [n, collection(n).list()])) as Record<CollectionName, unknown[]>;
  await writeFile(filePath, JSON.stringify(buildBundle(getSettings(), collections), null, 2));
  return { saved: true };
}

/** Replaces only the collections the file contains and applies only the settings it contains. */
export async function importData(): Promise<{ imported: boolean; counts: Record<string, number> }> {
  const path = await pickOpenFile({ title: "Import data", filters: FILTERS });
  if (!path || !getWindow()) return { imported: false, counts: {} };
  if ((await stat(path)).size > MAX_IMPORT_BYTES) throw new Error("That file is too large to be an export from this app.");
  let raw: unknown;
  try { raw = JSON.parse(await readFile(path, "utf8")); } catch { raw = null; }
  if (!getWindow()) return { imported: false, counts: {} };
  const bundle = healBundle(raw, bundled);
  if (!bundle) throw new Error(`That file is not an export from ${brand.name}.`);
  // All or nothing: a newer-version collection refuses before any write; a failed write (or settings update)
  // puts back the collections already replaced, then throws.
  const targets = Object.fromEntries(bundled.map((n) => [n, collection(n)]));
  const counts = applyCollections(bundle, targets, () => updateSettings(bundle.settings), bundled);
  switchOffSchedules();                      // an imported file must not start crawls: the person turns schedules on
  return { imported: true, counts };
}

/**
 * Data reset: every collection, and the settings are deleted; each change is
 * pushed to the renderer by the listeners. The window position and the log files are kept on purpose.
 */
export async function resetData(): Promise<void> {
  suspendQueue();                            // nothing may start while the crawls are stopped and the data goes
  try {
    await suspendOutputs();                  // a build of outputs stops before their folders are deleted
    await resetCrawls();                     // stop a running crawl and delete the crawl files before the records go
    const store = getBackend();
    if (store.isNewer()) store.resetNewer(); // data from a newer version is moved aside, not deleted
    for (const n of names) collection(n).clear();
    resetSettings();
  } finally {
    resumeQueue();                           // the app lives on
    resumeOutputs();
  }
}
