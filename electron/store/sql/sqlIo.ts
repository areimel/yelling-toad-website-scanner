// A CollectionIo over SQLite tables. The pure collection core keeps working on whole lists; this io turns each
// write into row-level changes by diffing against the last list it read or wrote. Pure (takes a DatabaseSync).
import type { DatabaseSync } from "node:sqlite";
import type { CollectionIo } from "../collectionCore";
import { transaction } from "./dbCore";
import type { TableDef } from "./tableDef";
import { deleteAll, deleteRecord, insertRecord, readAll, setPosition, updateRecord } from "./tableEngine";

type Rec = Record<string, unknown>;
interface Entry { obj: unknown; json: string }
interface Snapshot { entries: Map<string, Entry>; index: Map<string, number> }

/** JSON with sorted keys, so a record read from a row and the same record built by heal() compare equal. */
function stable(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x !== null && typeof x === "object" && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x as Rec).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    : x));
}

/** The collection core reuses the object of a record it did not change, so `===` with the old snapshot's object
 * means unchanged and costs no serialising; only a different object is stringified (and compared). */
function snapshot(items: Rec[], stringify: (v: unknown) => string, prev?: Snapshot): Snapshot {
  const entries = new Map<string, Entry>();
  const index = new Map<string, number>();
  items.forEach((r, i) => {
    const id = r.id as string;
    const old = prev?.entries.get(id);
    entries.set(id, old !== undefined && old.obj === r ? old : { obj: r, json: stringify(r) });
    index.set(id, i);
  });
  return { entries, index };
}

export function createSqlIo(opts: {
  db: () => DatabaseSync; def: TableDef; version: number; newer: () => boolean; now?: () => number; newId?: () => string;
  stringify?: (v: unknown) => string;   // injectable so a test can count serialisations
}): CollectionIo {
  let last: Snapshot | null = null;
  const stringify = opts.stringify ?? stable;

  return {
    read() {                              // never called while newer() is true: the core checks it first
      const items = readAll(opts.db(), opts.def);
      last = snapshot(items, stringify);
      return { version: opts.version, items };
    },
    write(envelope) {
      const db = opts.db();
      const items = envelope.items as Rec[];
      const before = last ?? snapshot(readAll(db, opts.def), stringify);
      const after = snapshot(items, stringify, before);
      transaction(db, () => {
        for (const id of before.entries.keys()) if (!after.entries.has(id)) deleteRecord(db, opts.def, id);
        items.forEach((r, i) => {
          const id = r.id as string;
          const old = before.entries.get(id);
          if (old === undefined) insertRecord(db, opts.def, r, i);
          else if (old.json !== after.entries.get(id)?.json) updateRecord(db, opts.def, r, i);
          else if (before.index.get(id) !== i) setPosition(db, opts.def, id, i);
        });
      });
      last = after;                       // only after the commit: a failed write leaves the snapshot as it was
    },
    remove() {
      transaction(opts.db(), () => deleteAll(opts.db(), opts.def));
      last = snapshot([], stringify);
    },
    newer: opts.newer,
    now: opts.now,
    newId: opts.newId,
  };
}
