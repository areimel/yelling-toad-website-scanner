// Electron side of the one-time JSON import: reads the JSON files in userData, then moves them aside.
// The pure part is sql/jsonImport.ts.
import { app } from "electron";
import { renameSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { COLLECTIONS, type CollectionName } from "../../../shared/collections";
import type { CollectionSpec } from "../../../shared/collections/base";
import { log } from "../../features/logger";
import { readJsonFile } from "../jsonStore";
import { importJson, planRenames, resetJsonNewerFiles } from "../sql/jsonImport";

const newer = new Set<string>();

function reader(file: string): () => unknown {
  return () => {
    const r = readJsonFile(file);
    if (r.status === "unreadable") throw r.error;
    return r.status === "ok" ? r.value : undefined;
  };
}

/** Imports the JSON files once (markers live in the database), then renames them. Newer files are left alone. */
export function runJsonImport(db: DatabaseSync): void {
  const sources = (Object.keys(COLLECTIONS) as CollectionName[]).map((name) => ({
    name, spec: COLLECTIONS[name] as CollectionSpec<unknown>, read: reader(`${name}.json`),
  }));
  const result = importJson(db, sources, { read: reader("settings.json") });
  for (const n of result.newer) newer.add(n);
  const dir = app.getPath("userData");
  for (const { from, to } of planRenames(result, Date.now())) {
    try {
      renameSync(join(dir, from), join(dir, to));
    } catch (e) {
      log.warn("store", `Could not rename ${from}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

/** True when `<name>.json` was saved by a newer version of the app and was left in place (any file when `name` is omitted). */
export function isJsonNewer(name?: string): boolean {
  return name === undefined ? newer.size > 0 : newer.has(name);
}

/** Reset: files left in place because a newer version wrote them are moved aside and never imported. */
export function resetJsonNewer(db: DatabaseSync, now: number): void {
  const dir = app.getPath("userData");
  resetJsonNewerFiles(db, newer, now, (from, to) => renameSync(join(dir, from), join(dir, to)), (m) => log.warn("store", m));
}
