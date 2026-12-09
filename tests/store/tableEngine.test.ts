import { describe, expect, it } from "vitest";
import { COLLECTIONS } from "../../shared/collections";
import { deleteAll, deleteRecord, insertRecord, readAll, setPosition, updateRecord } from "../../electron/store/sql/tableEngine";
import { TABLE_DEFS } from "../../electron/store/sql/tables";
import { FIXTURE_DEFS } from "./fixtures";
import { memoryDb } from "./sqlHelpers";

const base = { id: "0123456789abcdef", createdAt: 1, updatedAt: 2 };

describe("table definitions", () => {
  it("there is one for every collection, and its table exists", () => {
    const db = memoryDb();
    for (const name of Object.keys(COLLECTIONS) as (keyof typeof COLLECTIONS)[]) {
      expect(() => readAll(db, TABLE_DEFS[name]), name).not.toThrow();
    }
  });
});

describe("crawls table", () => {
  const rec = { ...base, name: "Site", startUrl: "https://a.example/", mode: "raw", status: "done", urlCount: 3, issueCount: 1, startedAt: 5, finishedAt: null };
  it("round-trips a record, with a null finish time", () => {
    const db = memoryDb();
    insertRecord(db, TABLE_DEFS.crawls, rec, 0);
    expect(readAll(db, TABLE_DEFS.crawls)).toEqual([rec]);
  });
  it("refuses a bad mode, status, count or empty name", () => {
    const db = memoryDb();
    const bad = (extra: Record<string, unknown>) => () => insertRecord(db, TABLE_DEFS.crawls, { ...rec, ...extra }, 0);
    expect(bad({ mode: "fast" })).toThrow();
    expect(bad({ status: "paused-ish" })).toThrow();
    expect(bad({ urlCount: -1 })).toThrow();
    expect(bad({ name: "" })).toThrow();
    expect(bad({ finishedAt: 9 })).not.toThrow();
  });
});

describe("tableEngine", () => {
  it("round-trips a record, with booleans and nulls", () => {
    const db = memoryDb();
    const rec = { ...base, title: "Pay rent", done: true, due: "2026-12-31" };
    insertRecord(db, FIXTURE_DEFS.tasks, rec, 0);
    insertRecord(db, FIXTURE_DEFS.tasks, { ...base, id: "aaaaaaaaaaaaaaaa", title: "b", done: false, due: null }, 1);
    expect(readAll(db, FIXTURE_DEFS.tasks)).toEqual([rec, { ...base, id: "aaaaaaaaaaaaaaaa", title: "b", done: false, due: null }]);
  });

  it("reads in position order, setPosition moves a row", () => {
    const db = memoryDb();
    const rec = (id: string, n: string) => ({ ...base, id, label: n, text: n });
    insertRecord(db, FIXTURE_DEFS.snippets, rec("aaaaaaaaaaaaaaaa", "a"), 0);
    insertRecord(db, FIXTURE_DEFS.snippets, rec("bbbbbbbbbbbbbbbb", "b"), 1);
    setPosition(db, FIXTURE_DEFS.snippets, "aaaaaaaaaaaaaaaa", 2);
    expect(readAll(db, FIXTURE_DEFS.snippets).map((r) => r.label)).toEqual(["b", "a"]);
  });

  it("update, delete and deleteAll", () => {
    const db = memoryDb();
    const def = FIXTURE_DEFS.notes;
    const n = { ...base, title: "t", body: "b", pinned: false };
    insertRecord(db, def, n, 0);
    insertRecord(db, def, { ...n, id: "aaaaaaaaaaaaaaaa" }, 1);
    updateRecord(db, def, { ...n, body: "changed", pinned: true, updatedAt: 9 }, 0);
    expect(readAll(db, def)[0]).toMatchObject({ body: "changed", pinned: true, updatedAt: 9, createdAt: 1 });
    deleteRecord(db, def, n.id);
    expect(readAll(db, def).map((r) => r.id)).toEqual(["aaaaaaaaaaaaaaaa"]);
    deleteAll(db, def);
    expect(readAll(db, def)).toEqual([]);
  });

  it("the schema's CHECK constraints refuse what heal() would never produce", () => {
    const db = memoryDb();
    const bad = (rec: Record<string, unknown>, name: "tasks" | "snippets" | "notes") => () => insertRecord(db, FIXTURE_DEFS[name], { ...base, ...rec }, 0);
    expect(bad({ title: "", done: false, due: null }, "tasks")).toThrow();
    expect(bad({ title: "x", done: false, due: "31/12/2026" }, "tasks")).toThrow();
    expect(bad({ label: "", text: "" }, "snippets")).toThrow();
    expect(bad({ id: "short", title: "", body: "", pinned: false }, "notes")).toThrow();
    expect(bad({ title: "ok", done: false, due: null }, "tasks")).not.toThrow();
  });
});
