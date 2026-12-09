import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MISSING_MESSAGE, NEWER_MESSAGE, openCrawlReader } from "../../electron/features/crawl/crawlReaderCore";
import { CRAWL_MIGRATIONS } from "../../electron/engine/schema";
import { openDatabase } from "../../electron/store/sql/dbOpen";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "yt-reader-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

function makeCrawl(path: string): void {
  openDatabase(path, {
    migrations: CRAWL_MIGRATIONS, quickCheck: false, onDamage: "throw", now: Date.now, warn() { /* quiet */ },
  }).db.close();
}

describe("openCrawlReader", () => {
  it("throws the missing message for a path that does not exist", () => {
    expect(() => openCrawlReader(join(dir, "none.db"))).toThrow(MISSING_MESSAGE);
  });

  it("opens a crawl file read-only", () => {
    const path = join(dir, "a.db");
    makeCrawl(path);
    const db = openCrawlReader(path);
    try {
      expect(db.prepare("SELECT COUNT(*) AS n FROM urls").get()).toEqual({ n: 0 });
      expect(() => db.exec("INSERT INTO meta (key, value) VALUES ('x', 'y')")).toThrow();
    } finally { db.close(); }
  });

  it("refuses a file saved by a newer version", () => {
    const path = join(dir, "new.db");
    makeCrawl(path);
    const raw = new DatabaseSync(path);
    raw.exec(`PRAGMA user_version = ${CRAWL_MIGRATIONS.length + 5}`);
    raw.close();
    expect(() => openCrawlReader(path)).toThrow(NEWER_MESSAGE);
  });

  it("throws the damaged message for a garbage file", () => {
    const path = join(dir, "bad.db");
    writeFileSync(path, Buffer.alloc(4096, 0x41));
    expect(() => openCrawlReader(path)).toThrow(/damaged/i);
  });
});
