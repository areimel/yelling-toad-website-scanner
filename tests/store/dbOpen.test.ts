import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MIGRATIONS } from "../../electron/store/migrations";
import { getMeta, migrate, setMeta, transaction, userVersion } from "../../electron/store/sql/dbCore";
import { CRAWL_MIGRATIONS } from "../../electron/engine/schema";
import { moveAsideNewer, openDatabase, openStore } from "../../electron/store/sql/dbOpen";

let dir: string;
let path: string;
const warnings: string[] = [];
const opts = { now: () => 5000, warn: (m: string) => { warnings.push(m); } };
const files = (): string[] => readdirSync(dir).sort();
const tables = (db: DatabaseSync): string[] =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "dbopen-")); path = join(dir, "app.db"); warnings.length = 0; });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe("openStore", () => {
  it("creates and migrates a new database", () => {
    const { db, newer } = openStore(path, opts);
    expect(newer).toBe(false);
    expect(userVersion(db)).toBe(MIGRATIONS[MIGRATIONS.length - 1].version);
    expect(tables(db)).toEqual(expect.arrayContaining(["meta", "crawls", "notes", "settings", "snippets", "tasks"]));
    db.close();
  });

  it("reopens an existing database without losing data", () => {
    const first = openStore(path, opts).db;
    transaction(first, () => setMeta(first, "k", "v"));
    first.close();
    const second = openStore(path, opts).db;
    expect(getMeta(second, "k")).toBe("v");
    second.close();
  });

  it("moves a damaged file aside and starts empty", () => {
    writeFileSync(path, "this is not a database, just text ".repeat(50));
    const { db, newer } = openStore(path, opts);
    expect(newer).toBe(false);
    expect(files()).toContain("app.db.unreadable-5000");
    expect(tables(db)).toContain("tasks");
    expect(warnings[0]).toMatch(/unreadable/);
    db.close();
  });

  it("opens a database from a newer version read-only and does not touch it", () => {
    const raw = new DatabaseSync(path);
    raw.exec(`CREATE TABLE mystery (x); PRAGMA user_version = ${MIGRATIONS.length + 5}`);
    raw.close();
    const { db, newer } = openStore(path, opts);
    expect(newer).toBe(true);
    expect(tables(db)).toEqual(["mystery"]);
    expect(() => db.exec("INSERT INTO mystery VALUES (1)")).toThrow();
    db.close();
    expect(files()).toEqual(["app.db"]);
  });

  it("moveAsideNewer renames the file and its wal and shm companions", () => {
    for (const s of ["", "-wal", "-shm"]) writeFileSync(path + s, "x");
    moveAsideNewer(path, 77);
    expect(files()).toEqual(["app.db.newer-77", "app.db.newer-77-shm", "app.db.newer-77-wal"]);
  });
});

describe("migrate and transaction", () => {
  it("runs each pending migration once and in order", () => {
    const db = new DatabaseSync(":memory:");
    const ms = [
      { version: 1, name: "a", sql: "CREATE TABLE a (x)" },
      { version: 2, name: "b", sql: "CREATE TABLE b (x)" },
    ];
    expect(migrate(db, ms.slice(0, 1))).toEqual({ newer: false });
    expect(migrate(db, ms)).toEqual({ newer: false });
    expect(userVersion(db)).toBe(2);
    expect(migrate(db, ms.slice(0, 1))).toEqual({ newer: true });
  });

  it("a failing migration rolls back and leaves the version", () => {
    const db = new DatabaseSync(":memory:");
    expect(() => migrate(db, [{ version: 1, name: "bad", sql: "CREATE TABLE a (x); CREATE TABLE a (y)" }])).toThrow();
    expect(userVersion(db)).toBe(0);
    expect(tables(db)).toEqual([]);
  });

  it("transaction rolls back on a throw, and nested calls join the outer one", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE t (x)");
    expect(() => transaction(db, () => { db.exec("INSERT INTO t VALUES (1)"); throw new Error("boom"); })).toThrow("boom");
    expect((db.prepare("SELECT count(*) AS n FROM t").get() as { n: number }).n).toBe(0);
    expect(() => transaction(db, () => {
      transaction(db, () => db.exec("INSERT INTO t VALUES (1)"));
      throw new Error("outer");
    })).toThrow("outer");
    expect((db.prepare("SELECT count(*) AS n FROM t").get() as { n: number }).n).toBe(0);
  });
});

describe("openDatabase", () => {
  const crawl = { ...opts, migrations: CRAWL_MIGRATIONS, quickCheck: false, onDamage: "throw" as const };

  it("migrates with the given list, not the global one", () => {
    const { db } = openDatabase(path, crawl);
    expect(tables(db)).toEqual(expect.arrayContaining(["urls", "links", "issues"]));
    expect(tables(db)).not.toContain("tasks");
    expect(userVersion(db)).toBe(1);
    db.close();
  });

  it("throws a clear error for a damaged file and leaves it in place", () => {
    writeFileSync(path, "this is not a database, just text ".repeat(50));
    expect(() => openDatabase(path, crawl)).toThrow("This crawl's data is damaged");
    expect(files()).toEqual(["app.db"]);
  });

  it("flags a newer file", () => {
    const raw = new DatabaseSync(path);
    raw.exec("CREATE TABLE mystery (x); PRAGMA user_version = 9");
    raw.close();
    const { db, newer } = openDatabase(path, crawl);
    expect(newer).toBe(true);
    db.close();
  });

  it("a read-only connection sees committed rows, cannot write and does not migrate", () => {
    const writer = openDatabase(path, crawl).db;
    writer.exec("BEGIN IMMEDIATE; INSERT INTO meta VALUES ('a', '1')");
    const reader = openDatabase(path, { ...crawl, readOnly: true });
    expect(reader.newer).toBe(false);
    expect(getMeta(reader.db, "a")).toBeNull();
    writer.exec("COMMIT");
    expect(getMeta(reader.db, "a")).toBe("1");
    expect(() => reader.db.exec("INSERT INTO meta VALUES ('b', '2')")).toThrow();
    reader.db.close();
    writer.close();
  });
});
