// One-time import of the old JSON files into the database. Pure apart from the callbacks it is given: no electron.
import type { DatabaseSync } from "node:sqlite";
import { isObject } from "../../../shared/collections/heal";
import type { CollectionSpec } from "../../../shared/collections/base";
import { classifySettingsFile, healSettings, SETTINGS_VERSION } from "../../../shared/settings";
import { createCollection } from "../collectionCore";
import type { TableDef } from "./tableDef";
import { IMPORT_ORDER, TABLE_DEFS } from "./tables";
import { getMeta, setMeta, transaction } from "./dbCore";
import { writeSettingsRows } from "./settingsRows";
import { insertRecord } from "./tableEngine";

/** Which collections to import and into which tables; the app's own by default, other ones in tests. */
export interface ImportPlan { order: readonly string[]; defs: Record<string, TableDef> }
const APP_PLAN: ImportPlan = { order: IMPORT_ORDER, defs: TABLE_DEFS };

/** `read` returns the parsed JSON; undefined = no file; a throw = the file could not be read or parsed. */
export interface JsonSource { name: string; spec: CollectionSpec<unknown>; read: () => unknown }
export interface JsonSettings { read: () => unknown }
export interface JsonResult { imported: string[]; newer: string[]; damaged: string[]; missing: string[]; skipped: string[] }

type Raw = { kind: "missing" } | { kind: "damaged" } | { kind: "skipped" } | { kind: "value"; value: unknown };

function readRaw(read: () => unknown): Raw {
  try {
    const value = read();
    return value === undefined ? { kind: "missing" } : { kind: "value", value };
  } catch (e) {
    // Only a JSON parse failure is damage; an I/O error (EACCES, EIO, EBUSY ...) may pass, so it is retried.
    return e instanceof SyntaxError ? { kind: "damaged" } : { kind: "skipped" };
  }
}

const marker = (name: string): string => `json:${name}`;
const stamp = (db: DatabaseSync, name: string): void => setMeta(db, marker(name), "1");

/**
 * Imports every source not yet marked, parents first, in one transaction. A missing or damaged file is marked
 * too (nothing to import, and the check must not repeat); a file from a newer version is reported and left
 * unmarked. A file that cannot be read for an I/O reason (not a JSON parse error) is `skipped`: unmarked too. The markers are committed with the data, so the file renames the caller does afterwards can fail
 * or be cut short without a second import. Any other error rolls everything back.
 */
export function importJson(db: DatabaseSync, sources: JsonSource[], settings: JsonSettings | null, plan: ImportPlan = APP_PLAN): JsonResult {
  const result: JsonResult = { imported: [], newer: [], damaged: [], missing: [], skipped: [] };
  const byName = new Map(sources.map((s) => [s.name, s]));
  transaction(db, () => {
    for (const name of plan.order) {
      const src = byName.get(name);
      if (src === undefined || getMeta(db, marker(name)) !== null) continue;
      const raw = readRaw(src.read);
      if (raw.kind === "skipped") { result.skipped.push(name); continue; }
      if (raw.kind !== "value") {
        result[raw.kind === "missing" ? "missing" : "damaged"].push(name);
        stamp(db, name);
        continue;
      }
      const file = raw.value;
      const shaped = isObject(file) && Number.isFinite(file.version) && Array.isArray(file.items);
      if (isObject(file) && Number.isFinite(file.version) && (file.version as number) > src.spec.version) {
        result.newer.push(name);
        continue;
      }
      if (!shaped) {
        result.damaged.push(name);
        stamp(db, name);
        continue;
      }
      const items = createCollection(src.spec, { read: () => file, write: () => { throw new Error("read-only"); } }).list();
      items.forEach((rec, i) => insertRecord(db, plan.defs[name], rec as unknown as Record<string, unknown>, i));
      stamp(db, name);
      result.imported.push(name);
    }
    if (settings !== null && getMeta(db, marker("settings")) === null) {
      const raw = readRaw(settings.read);
      if (raw.kind === "skipped") result.skipped.push("settings");
      else if (raw.kind === "missing" || raw.kind === "damaged") {
        result[raw.kind].push("settings");
        stamp(db, "settings");
      } else {
        const kind = classifySettingsFile(raw.value);
        if (kind === "newer") result.newer.push("settings");
        else {
          if (kind === "ok") { writeSettingsRows(db, healSettings(raw.value) as unknown as Record<string, unknown>, SETTINGS_VERSION); result.imported.push("settings"); }
          else result.damaged.push("settings");
          stamp(db, "settings");
        }
      }
    }
  });
  return result;
}

/** File names (relative to userData) to move aside once the import has committed. */
export function planRenames(result: JsonResult, now: number): { from: string; to: string }[] {
  return [
    ...result.imported.map((n) => ({ from: `${n}.json`, to: `${n}.json.migrated-${now}` })),
    ...result.damaged.map((n) => ({ from: `${n}.json`, to: `${n}.json.unreadable-${now}` })),
  ];
}

/** Where each old JSON file that came from a newer version goes when the owner resets the data. */
export function planNewerReset(newer: ReadonlySet<string>, now: number): { name: string; from: string; to: string }[] {
  return [...newer].map((name) => ({ name, from: `${name}.json`, to: `${name}.json.newer-${now}` }));
}

/** Moves those files aside, stamps their markers (so they are never imported later) and empties the set. */
export function resetJsonNewerFiles(
  db: DatabaseSync, newer: Set<string>, now: number, rename: (from: string, to: string) => void, warn: (message: string) => void,
): void {
  for (const { name, from, to } of planNewerReset(newer, now)) {
    try { rename(from, to); } catch (e) { warn(`Could not rename ${from}: ${e instanceof Error ? e.message : String(e)}`); }
    stamp(db, name);
  }
  newer.clear();
}
