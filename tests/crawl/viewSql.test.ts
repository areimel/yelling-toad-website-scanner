import { describe, expect, it } from "vitest";
import { COLUMN_IDS, COLUMNS } from "../../shared/crawl/columns";
import { PREDICATE_IDS, VIEWS, viewById } from "../../shared/crawl/views";
import { COLUMN_SQL, PREDICATE_SQL, SEARCH_COLUMNS, baseWhere } from "../../electron/features/crawl/viewSql";
import { emptyCrawlDb } from "./queryDb";

describe("viewSql", () => {
  it("has SQL for every column and predicate and nothing else", () => {
    expect(Object.keys(COLUMN_SQL).sort()).toEqual([...COLUMN_IDS].sort());
    expect(Object.keys(PREDICATE_SQL).sort()).toEqual([...PREDICATE_IDS].sort());
  });

  it("uses only real urls columns on the alias u", () => {
    const db = emptyCrawlDb();
    for (const id of COLUMN_IDS) expect(() => db.prepare(`SELECT ${COLUMN_SQL[id]} FROM urls u`).all()).not.toThrow();
    for (const p of PREDICATE_IDS) expect(() => db.prepare(`SELECT 1 FROM urls u WHERE ${PREDICATE_SQL[p]}`).all()).not.toThrow();
  });

  it("builds the base WHERE from the view", () => {
    expect(baseWhere(viewById("internal"))).toBe("u.internal = 1 AND u.state IN (2)");
    expect(baseWhere(viewById("external"))).toBe("u.internal = 0 AND u.state IN (2)");
    expect(baseWhere(viewById("response"))).toBe("u.state IN (2, 3)");
    expect(baseWhere(viewById("titles"))).toBe(
      "u.internal = 1 AND u.state IN (2) AND u.kind = 'html' AND u.status BETWEEN 200 AND 299",
    );
    expect(baseWhere(viewById("images"))).toBe("u.state IN (2, 3) AND u.kind = 'image'");
  });

  it("searches the text and url columns of each view", () => {
    for (const v of VIEWS) {
      expect(SEARCH_COLUMNS[v.id][0]).toBe("address");
      for (const c of SEARCH_COLUMNS[v.id]) expect(["text", "url"]).toContain(COLUMNS[c].type);
    }
    expect(SEARCH_COLUMNS.titles).toEqual(["address", "title", "h1"]);
  });
});
