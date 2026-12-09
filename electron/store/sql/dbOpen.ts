// Opens the database file: creates it, quarantines a damaged one, opens a newer one read-only. Uses fs, never electron.
import { DatabaseSync } from "node:sqlite";
import { existsSync, renameSync } from "node:fs";
import { MIGRATIONS } from "../migrations";
import type { Migration } from "./dbCore";
import { configure, migrate, userVersion } from "./dbCore";

export interface OpenOptions { now(): number; warn(msg: string): void }

const SUFFIXES = ["", "-wal", "-shm"] as const;

function moveAside(path: string, tag: string, now: number): void {
  for (const suffix of SUFFIXES) {
    const from = path + suffix;
    if (existsSync(from)) renameSync(from, `${path}.${tag}-${now}${suffix}`);
  }
}

/** The rename used by reset for a newer file: `<path>.newer-<now>` (and its -wal and -shm files). */
export function moveAsideNewer(path: string, now: number): void {
  moveAside(path, "newer", now);
}

/** SQLITE_CORRUPT (11) and SQLITE_NOTADB (26): the file is not a usable database. */
function isDamage(e: unknown): boolean {
  const code = (e as { errcode?: number } | null)?.errcode;
  return code === 11 || code === 26;
}

export interface OpenDatabaseOptions extends OpenOptions {
  migrations: readonly Migration[];
  quickCheck: boolean;
  /** "quarantine" moves a damaged file aside and starts empty; "throw" rethrows "This crawl's data is damaged". */
  onDamage: "quarantine" | "throw";
  /** Open for reading only: no configure, no migration; query_only and a 2 s busy timeout. For a second connection. */
  readOnly?: boolean;
}

const latestOf = (ms: readonly Migration[]): number => (ms.length > 0 ? ms[ms.length - 1].version : 0);

function openChecked(path: string, o: OpenDatabaseOptions): { db: DatabaseSync; newer: boolean } {
  if (o.readOnly === true) {
    const ro = new DatabaseSync(path, { readOnly: true });
    try {
      ro.exec("PRAGMA query_only = ON; PRAGMA busy_timeout = 2000");
      return { db: ro, newer: userVersion(ro) > latestOf(o.migrations) };
    } catch (e) {
      try { ro.close(); } catch { /* already closed */ }
      throw e;
    }
  }
  let db = new DatabaseSync(path);
  try {
    // user_version first: reading it touches nothing, so a newer file is never configured or migrated.
    if (userVersion(db) > latestOf(o.migrations)) {
      db.close();
      db = new DatabaseSync(path, { readOnly: true });
      db.exec("PRAGMA foreign_keys = ON");
      return { db, newer: true };
    }
    configure(db);
    if (o.quickCheck) {
      const check = db.prepare("PRAGMA quick_check").all() as { quick_check: string }[];
      if (check.length !== 1 || check[0].quick_check !== "ok") throw Object.assign(new Error("quick_check failed"), { errcode: 11 });
    }
    return { db, newer: migrate(db, o.migrations).newer };
  } catch (e) {
    try { db.close(); } catch { /* already closed */ }
    throw e;
  }
}

/** Opens a SQLite file with the given migrations. See OpenDatabaseOptions for damage and read-only handling. */
export function openDatabase(path: string, o: OpenDatabaseOptions): { db: DatabaseSync; newer: boolean } {
  try {
    return openChecked(path, o);
  } catch (e) {
    if (!isDamage(e)) throw e;
    if (o.onDamage === "throw") throw new Error("This crawl's data is damaged");
    moveAside(path, "unreadable", o.now());
    o.warn(`The database was unreadable and was moved aside (${(e as Error).message}); starting empty.`);
    return openChecked(path, o);
  }
}

/** The app database: the global migrations, a quick check, a damaged file moved aside. */
export function openStore(path: string, opts: OpenOptions): { db: DatabaseSync; newer: boolean } {
  return openDatabase(path, { ...opts, migrations: MIGRATIONS, quickCheck: true, onDamage: "quarantine" });
}
