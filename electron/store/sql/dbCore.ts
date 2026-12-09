// Pure SQLite helpers: pragmas, migrations, transactions and the meta table. Takes a DatabaseSync, never imports electron.
import type { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "../migrations";
import type { Migration } from "../migrations";

export type { Migration };

export function configure(db: DatabaseSync): void {
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
}

export function userVersion(db: DatabaseSync): number {
  return (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
}

const depth = new WeakMap<DatabaseSync, number>();

/** BEGIN IMMEDIATE / COMMIT; ROLLBACK and rethrow on error. A nested call just runs `fn` inside the outer one. */
export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  const level = depth.get(db) ?? 0;
  if (level > 0) return fn();
  db.exec("BEGIN IMMEDIATE");
  depth.set(db, 1);
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch { /* the transaction is already gone */ }
    throw e;
  } finally {
    depth.set(db, 0);
  }
}

/**
 * Applies each pending migration in its own transaction and sets `user_version`. A database whose version is
 * above the last migration is "newer": nothing is touched.
 */
export function migrate(db: DatabaseSync, migrations: readonly Migration[] = MIGRATIONS): { newer: boolean } {
  const current = userVersion(db);
  const latest = migrations.length > 0 ? migrations[migrations.length - 1].version : 0;
  if (current > latest) return { newer: true };
  for (const m of migrations) {
    if (m.version <= current) continue;
    transaction(db, () => {
      db.exec(m.sql);
      db.exec(`PRAGMA user_version = ${m.version}`);
    });
  }
  return { newer: false };
}

export function getMeta(db: DatabaseSync, key: string): string | null {
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
  return row === undefined ? null : row.value;
}

export function setMeta(db: DatabaseSync, key: string, value: string): void {
  db.prepare("INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
