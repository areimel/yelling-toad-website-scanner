// Shared by the SQLite store tests: an in-memory database with the real schema, and a fixed clock and id source.
import { DatabaseSync } from "node:sqlite";
import { configure, migrate } from "../../electron/store/sql/dbCore";

export function memoryDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  configure(db);
  migrate(db);
  return db;
}

export const id = (n: number): string => n.toString(16).padStart(16, "0");

/** A counter clock and sequential ids, so records come out the same on every run. */
export function counters(): { now: () => number; newId: () => string } {
  let t = 1000;
  let n = 0;
  return { now: () => ++t, newId: () => id(++n) };
}
