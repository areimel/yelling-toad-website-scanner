import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { CollectionSpec } from "../../shared/collections/base";
import { defaultSettings } from "../../shared/settings";
import { createSqlIo } from "../../electron/store/sql/sqlIo";
import { importJson as importWith, planRenames, resetJsonNewerFiles, type JsonSettings, type JsonSource } from "../../electron/store/sql/jsonImport";
import { readSettingsRows } from "../../electron/store/sql/settingsRows";
import { getMeta } from "../../electron/store/sql/dbCore";
import { FIXTURE_DEFS, FIXTURE_ORDER, FIXTURE_SPECS, type FixtureName } from "./fixtures";
import { memoryDb } from "./sqlHelpers";

const importJson = (db: DatabaseSync, src: JsonSource[], settings: JsonSettings | null) =>
  importWith(db, src, settings, { order: FIXTURE_ORDER, defs: FIXTURE_DEFS });

const rec = (n: number, extra: object = {}) => ({ id: n.toString(16).padStart(16, "0"), createdAt: n, updatedAt: n + 1, ...extra });
const missing = (): unknown => undefined;

/** Sources for all collections; `files` gives each its parsed JSON (a function to throw, a value, or undefined for no file). */
function sources(files: Partial<Record<FixtureName, unknown>>): JsonSource[] {
  return FIXTURE_ORDER.map((name) => ({
    name, spec: FIXTURE_SPECS[name] as CollectionSpec<unknown>,
    read: () => { const f = files[name]; return typeof f === "function" ? (f as () => unknown)() : f; },
  }));
}
const listOf = (db: DatabaseSync, name: FixtureName) =>
  (db.prepare(`SELECT * FROM ${FIXTURE_DEFS[name].table} ORDER BY position`).all() as { id: string }[]).map((r) => r.id);

describe("importJson", () => {
  it("imports healed records in order, then does nothing the second time", () => {
    const db = memoryDb();
    const file = { version: 1, items: [rec(1, { title: "a", done: true }), rec(2, { title: "" }), rec(3, { title: "c", due: "2026-02-03" })] };
    const r = importJson(db, sources({ tasks: file }), null);
    expect(r.imported).toEqual(["tasks"]);
    expect(r.missing).toEqual(["notes", "snippets"]);
    expect(listOf(db, "tasks")).toEqual([rec(1).id, rec(3).id]);   // the unusable item is dropped
    expect(getMeta(db, "json:tasks")).toBe("1");
    const again = importJson(db, sources({ tasks: file }), null);
    expect(again).toEqual({ imported: [], newer: [], damaged: [], missing: [], skipped: [] });
    expect(listOf(db, "tasks")).toHaveLength(2);
  });

  it("imported rows read back through a collection", () => {
    const db = memoryDb();
    importJson(db, sources({ notes: { version: 1, items: [rec(1, { title: "T", body: "B", pinned: true })] } }), null);
    const io = createSqlIo({ db: () => db, def: FIXTURE_DEFS.notes, version: 1, newer: () => false });
    expect(io.read?.()).toEqual({ version: 1, items: [{ id: rec(1).id, createdAt: 1, updatedAt: 2, title: "T", body: "B", pinned: true }] });
  });

  it("a newer file is reported, left unmarked and retried; a damaged one is marked", () => {
    const db = memoryDb();
    const r = importJson(db, sources({ notes: { version: 2, items: [] }, tasks: { nope: 1 }, snippets: () => { throw new SyntaxError("bad json"); } }), null);
    expect(r).toMatchObject({ newer: ["notes"], damaged: ["tasks", "snippets"] });
    expect(getMeta(db, "json:notes")).toBeNull();
    expect(getMeta(db, "json:tasks")).toBe("1");
    expect(listOf(db, "notes")).toEqual([]);
  });

  it("an I/O error is skipped and tried again later, not treated as damage", () => {
    const db = memoryDb();
    const r = importJson(db, sources({ tasks: () => { throw new Error("EACCES"); } }), null);
    expect(r.skipped).toEqual(["tasks"]);
    expect(getMeta(db, "json:tasks")).toBeNull();
  });

  it("a failure inside rolls everything back, markers included", () => {
    const db = memoryDb();
    db.exec("CREATE TRIGGER stop BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT, 'no'); END");
    const files = { notes: { version: 1, items: [rec(1, { title: "n" })] }, tasks: { version: 1, items: [rec(2, { title: "t" })] } };
    expect(() => importJson(db, sources(files), null)).toThrow("no");
    expect(listOf(db, "notes")).toEqual([]);
    expect(getMeta(db, "json:notes")).toBeNull();
  });

  it("imports settings through the shared heal, whatever the shape of the values", () => {
    const db = memoryDb();
    const read = () => ({ version: 1, values: { ...defaultSettings(), mode: "dark", accent: "#AABBCC", bogus: 1 } });
    expect(importJson(db, sources({}), { read }).imported).toEqual(["settings"]);
    expect(readSettingsRows(db)).toEqual({ version: 1, values: { ...defaultSettings(), mode: "dark", accent: "#aabbcc" } });
    const newer = memoryDb();
    expect(importJson(newer, sources({}), { read: () => ({ version: 9, values: {} }) }).newer).toEqual(["settings"]);
    expect(readSettingsRows(newer)).toBeUndefined();
    expect(importJson(memoryDb(), sources({}), { read: missing }).missing).toContain("settings");
  });
});

describe("renames", () => {
  it("imported files become .migrated, damaged ones .unreadable, others stay", () => {
    const plan = planRenames({ imported: ["notes"], newer: ["tasks"], damaged: ["settings"], missing: ["snippets"], skipped: [] }, 42);
    expect(plan).toEqual([
      { from: "notes.json", to: "notes.json.migrated-42" },
      { from: "settings.json", to: "settings.json.unreadable-42" },
    ]);
  });

  it("a reset moves newer files aside, marks them so they are never imported, and forgets them", () => {
    const db = memoryDb();
    const newer = new Set(["tasks"]);
    const moved: string[] = [];
    resetJsonNewerFiles(db, newer, 7, (from, to) => moved.push(`${from}>${to}`), () => undefined);
    expect(moved).toEqual(["tasks.json>tasks.json.newer-7"]);
    expect(getMeta(db, "json:tasks")).toBe("1");
    expect(newer.size).toBe(0);
  });
});
