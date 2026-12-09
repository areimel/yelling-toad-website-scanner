import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createCollection } from "../../electron/store/collectionCore";
import { createSqlIo } from "../../electron/store/sql/sqlIo";
import { TABLE_DEFS } from "../../electron/store/sql/tables";
import { tasks } from "../../shared/collections/tasks";
import { counters, memoryDb } from "./sqlHelpers";

const rows = (db: DatabaseSync): { id: string; title: string; position: number; updated_at: number }[] =>
  db.prepare("SELECT id, title, position, updated_at FROM tasks ORDER BY position").all() as never;

function setup(stringify?: (v: unknown) => string) {
  const db = memoryDb();
  const io = createSqlIo({ db: () => db, def: TABLE_DEFS.tasks, version: 1, newer: () => false, ...counters(), stringify });
  return { db, io, c: createCollection(tasks, io) };
}

describe("createSqlIo", () => {
  it("writes only what changed: rows keep their position and untouched rows are not serialised again", () => {
    let calls = 0;
    const { db, c } = setup((v) => { calls++; return JSON.stringify(v); });
    const [a, b] = ["a", "b"].map((title) => c.create({ title }));
    calls = 0;
    c.update(b.id, { done: true });
    expect(calls).toBeLessThanOrEqual(2);   // the new record, and at most its old snapshot; not every row
    expect(rows(db).map((r) => [r.title, r.position])).toEqual([["a", 0], ["b", 1]]);
    expect(rows(db)[0].updated_at).toBe(a.updatedAt);
  });

  it("deletes removed rows and renumbers positions after a reorder", () => {
    const { db, c } = setup();
    const [a, b, d] = ["a", "b", "c"].map((title) => c.create({ title }));
    c.remove(a.id);
    expect(rows(db).map((r) => [r.title, r.position])).toEqual([["b", 0], ["c", 1]]);
    c.reorder([d.id, b.id]);
    expect(rows(db).map((r) => [r.title, r.position])).toEqual([["c", 0], ["b", 1]]);
  });

  it("a write the database refuses throws and leaves rows and snapshot as they were", () => {
    const { db, c } = setup();
    c.create({ title: "ok" });
    db.exec("CREATE TRIGGER no_more BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT, 'full'); END");
    expect(() => c.create({ title: "refused" })).toThrow(/Could not save your tasks: full/);
    expect(c.list().map((r) => r.title)).toEqual(["ok"]);
    expect(rows(db).map((r) => r.title)).toEqual(["ok"]);
    db.exec("DROP TRIGGER no_more");
    c.create({ title: "again" });
    expect(rows(db).map((r) => r.title)).toEqual(["ok", "again"]);
  });

  it("picks up rows written by someone else when it first reads", () => {
    const { db, io } = setup();
    db.exec("INSERT INTO tasks (id, created_at, updated_at, position, title, done) VALUES ('0123456789abcdef', 1, 2, 0, 'seeded', 1)");
    expect(createCollection(tasks, io).list()).toEqual([{ id: "0123456789abcdef", createdAt: 1, updatedAt: 2, title: "seeded", done: true, due: null }]);
  });
});
