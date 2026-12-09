import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { CRAWL_MIGRATIONS, META_KEYS } from "../../electron/engine/schema";
import { getMeta, migrate, setMeta, userVersion } from "../../electron/store/sql/dbCore";

function names(db: DatabaseSync, type: "table" | "index"): string[] {
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = ? AND name NOT LIKE 'sqlite_%' ORDER BY name").all(type);
  return rows.map((r) => (r as { name: string }).name);
}

describe("crawl database schema", () => {
  it("creates every table and index and sets user_version 1", () => {
    const db = new DatabaseSync(":memory:");
    expect(migrate(db, CRAWL_MIGRATIONS)).toEqual({ newer: false });
    expect(names(db, "table")).toEqual(["issues", "links", "meta", "responses", "urls"]);
    expect(names(db, "index")).toEqual([
      "issues_url", "links_from", "links_to", "urls_desc", "urls_inlinks", "urls_queue", "urls_resp", "urls_status",
      "urls_title", "urls_view",
    ]);
    expect(userVersion(db)).toBe(1);
    db.close();
  });

  it("is idempotent and takes rows", () => {
    const db = new DatabaseSync(":memory:");
    migrate(db, CRAWL_MIGRATIONS);
    migrate(db, CRAWL_MIGRATIONS);
    setMeta(db, META_KEYS.startUrl, "https://example.com/");
    expect(getMeta(db, META_KEYS.startUrl)).toBe("https://example.com/");
    db.prepare("INSERT INTO urls (url, host, internal) VALUES (?, ?, 1)").run("https://example.com/", "example.com");
    const row = db.prepare("SELECT state, inlinks, rendered FROM urls").get() as Record<string, number>;
    expect(row).toEqual({ state: 0, inlinks: 0, rendered: 0 });
    db.close();
  });

  it("META_KEYS values are unique snake_case", () => {
    const values = Object.values(META_KEYS);
    expect(new Set(values).size).toBe(values.length);
    for (const v of values) expect(v).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });
});
