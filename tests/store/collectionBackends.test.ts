// The collection behaviour (CRUD, caps, listeners, persistence) run over each kind of io: in memory, and SQLite.
import { describe, expect, it } from "vitest";
import { createCollection, type CollectionIo } from "../../electron/store/collectionCore";
import { createSqlIo } from "../../electron/store/sql/sqlIo";
import { TABLE_DEFS } from "../../electron/store/sql/tables";
import { tasks } from "../../shared/collections/tasks";
import { counters, id, memoryDb } from "./sqlHelpers";

/** Each factory gives an io over fresh storage; `again` is a second io over the same storage (a restart). */
type Make = () => { io: () => CollectionIo };

const memory: Make = () => {
  let file: unknown;
  const c = counters();
  return { io: () => ({ read: () => file, write: (e) => { file = JSON.parse(JSON.stringify(e)); }, remove: () => { file = undefined; }, ...c }) };
};

const sqlite: Make = () => {
  const db = memoryDb();
  const c = counters();
  return { io: () => createSqlIo({ db: () => db, def: TABLE_DEFS.tasks, version: 1, newer: () => false, ...c }) };
};

describe.each([["memory", memory], ["sqlite", sqlite]] as const)("collection over %s", (_name, make) => {
  it("drops NUL characters (SQLite text ends at one) and round-trips the rest", () => {
    const store = make();
    const c = createCollection(tasks, store.io());
    expect(() => c.create({ title: "\u0000" })).toThrow("Invalid tasks record");
    const t = c.create({ title: "a\u0000b" });
    expect(t.title).toBe("ab");
    expect(createCollection(tasks, store.io()).list()).toEqual([t]);
  });

  it("creates with defaults, id and timestamps; a second collection over the same storage sees it", () => {
    const store = make();
    const c = createCollection(tasks, store.io());
    const t = c.create({ title: "Buy milk", junk: 1, due: "2026-12-25" });
    expect(t).toEqual({ id: id(1), title: "Buy milk", done: false, due: "2026-12-25", createdAt: 1001, updatedAt: 1001 });
    expect(createCollection(tasks, store.io()).list()).toEqual([t]);
  });

  it("rejects input that heals to null", () => {
    const c = createCollection(tasks, make().io());
    expect(() => c.create({ title: "  " })).toThrow("Invalid tasks record");
    expect(c.list()).toEqual([]);
  });

  it("update heals, keeps id and createdAt, and persists", () => {
    const store = make();
    const c = createCollection(tasks, store.io());
    const t = c.create({ title: "a" });
    const u = c.update(t.id, { done: true, id: "ffffffffffffffff", title: "x".repeat(900), due: "2026-01-02" });
    expect(u).toMatchObject({ id: t.id, createdAt: t.createdAt, done: true, due: "2026-01-02" });
    expect(u.title).toHaveLength(500);
    expect(u.updatedAt).toBeGreaterThan(t.updatedAt);
    expect(createCollection(tasks, store.io()).get(t.id)).toEqual(u);
    expect(c.update(t.id, { due: null }).due).toBeNull();
    expect(c.update(t.id, { done: false }, { keepUpdatedAt: true }).updatedAt).toBe(c.get(t.id)?.updatedAt);
  });

  it("remove returns record and index; restore puts it back there", () => {
    const store = make();
    const c = createCollection(tasks, store.io());
    const [a, b, d] = ["a", "b", "c"].map((title) => c.create({ title }));
    const removed = c.remove(b.id);
    expect(removed).toEqual({ record: b, index: 1 });
    expect(createCollection(tasks, store.io()).list().map((r) => r.title)).toEqual(["a", "c"]);
    c.restore(removed.record, removed.index);
    expect(createCollection(tasks, store.io()).list()).toEqual([a, b, d]);
    expect(() => c.remove("0000000000000fff")).toThrow("Not found");
  });

  it("reorder takes only a permutation, and the order is kept", () => {
    const store = make();
    const c = createCollection(tasks, store.io());
    const [a, b, d] = ["a", "b", "c"].map((title) => c.create({ title }));
    expect(() => c.reorder([a.id, b.id])).toThrow("Order must list every id exactly once");
    c.reorder([d.id, a.id, b.id]);
    expect(createCollection(tasks, store.io()).list().map((r) => r.title)).toEqual(["c", "a", "b"]);
  });

  it("enforces the cap", () => {
    const c = createCollection({ ...tasks, max: 2 }, make().io());
    c.create({ title: "a" });
    c.create({ title: "b" });
    expect(() => c.create({ title: "c" })).toThrow("Limit reached: 2 tasks");
  });

  it("replaceAll heals every item and clear empties the storage", () => {
    const store = make();
    const c = createCollection(tasks, store.io());
    c.create({ title: "old" });
    c.replaceAll([{ title: "x", done: true }, { title: "" }, "junk", { id: id(9), title: "y", due: "nope" }]);
    expect(createCollection(tasks, store.io()).list().map((r) => [r.title, r.done, r.due])).toEqual([["x", true, null], ["y", false, null]]);
    c.clear();
    expect(c.list()).toEqual([]);
    expect(createCollection(tasks, store.io()).list()).toEqual([]);
  });

  it("emits to listeners after each change until unsubscribed", () => {
    const c = createCollection(tasks, make().io());
    const seen: number[] = [];
    const off = c.onChange((items) => seen.push(items.length));
    c.create({ title: "a" });
    c.create({ title: "b" });
    off();
    c.create({ title: "c" });
    expect(seen).toEqual([1, 2]);
  });
});

describe("the explicit newer signal", () => {
  it("makes every operation throw without reading, and clear lifts it once the signal is gone", () => {
    let newer = true;
    let reads = 0;
    const io: CollectionIo = { read: () => { reads++; return { version: 1, items: [] }; }, write: () => undefined, remove: () => undefined, newer: () => newer };
    const c = createCollection(tasks, io);
    for (const op of [() => c.list(), () => c.create({ title: "a" }), () => c.replaceAll([])]) expect(op).toThrow("newer version");
    expect(reads).toBe(0);
    newer = false;
    c.clear();
    expect(c.list()).toEqual([]);
  });
});
