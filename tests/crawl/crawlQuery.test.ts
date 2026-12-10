import { describe, expect, it } from "vitest";
import { COLUMNS } from "../../shared/crawl/columns";
import { ISSUE_IDS } from "../../shared/crawl/issues";
import { VIEWS, filtersOfView, viewById, type ViewDef } from "../../shared/crawl/views";
import type { RowsQuery } from "../../shared/crawl/types";
import { buildRowsSql, iterateRows, queryOverview, queryRows } from "../../electron/features/crawl/crawlQuery";
import { baseWhere } from "../../electron/features/crawl/viewSql";
import { sampleCrawlDb } from "./queryDb";

type Q = Omit<RowsQuery, "crawlId">;
const db = sampleCrawlDb();
const q = (view: ViewDef["id"], o: Partial<Q> = {}): Q => ({
  view, filter: "all", search: "", sort: viewById(view).defaultSort.column, dir: "asc", offset: 0, limit: 100, ...o,
});
const addr = (page: { rows: unknown[][] }): string[] => page.rows.map((r) => (r[0] as string).replace("https://", ""));
const baseIds = (v: ViewDef): number[] =>
  (db.prepare(`SELECT u.id FROM urls u WHERE ${baseWhere(v)} ORDER BY u.id`).all() as { id: number }[]).map((r) => r.id);

describe("rows", () => {
  it("runs every view with every filter and stays inside the base rows", () => {
    for (const v of VIEWS) {
      const base = new Set(baseIds(v));
      for (const f of filtersOfView(v.id)) {
        const page = queryRows(db, q(v.id, { filter: f }), 7);
        expect(page.rows.length).toBe(page.ids.length);
        expect(page.total).toBe(page.ids.length);
        for (const id of page.ids) expect(base.has(id)).toBe(true);
        for (const r of page.rows) expect(r.length).toBe(v.columns.length);
      }
    }
  });

  it("filters by hand-checked predicates and issues", () => {
    const ids = (view: ViewDef["id"], filter: Q["filter"]): number[] => queryRows(db, q(view, { filter, sort: "address" }), 0).ids.sort((a, b) => a - b);
    expect(ids("response", "3xx")).toEqual([6, 7, 9, 10]);
    expect(ids("response", "4xx")).toEqual([5, 22]);
    expect(ids("response", "blocked")).toEqual([14]);
    expect(ids("response", "unreachable")).toEqual([15, 23]);
    expect(ids("external", "2xx")).toEqual([21, 25]);
    expect(ids("internal", "pdf")).toEqual([13]);
    expect(ids("titles", "title_duplicate")).toEqual([2, 3]);
    expect(ids("titles", "title_missing")).toEqual([4]);
    expect(ids("images", "img_large")).toEqual([12]);
    expect(ids("titles", "all")).toEqual([1, 2, 3, 4, 8, 16, 17, 18, 19, 20]);
  });

  it("returns cells in the view's column order with the epoch", () => {
    const page = queryRows(db, q("titles", { filter: "title_duplicate" }), 9);
    expect(page.epoch).toBe(9);
    expect(page.rows[0]).toEqual(["https://example.com/about", "About us", 8, 1, 1, "ok", "About"]);
  });

  it("sorts every column of every view both ways with NULLs last", () => {
    for (const v of VIEWS) {
      for (const column of v.columns) {
        for (const dir of ["asc", "desc"] as const) {
          const page = queryRows(db, q(v.id, { sort: column, dir }), 0);
          const col = v.columns.indexOf(column);
          const values = page.rows.map((r) => r[col]);
          const firstNull = values.findIndex((x) => x === null);
          if (firstNull >= 0) expect(values.slice(firstNull).every((x) => x === null)).toBe(true);
          const set = values.filter((x) => x !== null);
          if (COLUMNS[column].type !== "text" && COLUMNS[column].type !== "url" && COLUMNS[column].type !== "enum") {
            const sorted = [...set].sort((a, b) => (a as number) - (b as number));
            expect(set).toEqual(dir === "asc" ? sorted : sorted.reverse());
          }
        }
      }
    }
  });

  it("breaks ties by id and ignores case in text sorts", () => {
    expect(queryRows(db, q("titles", { sort: "title", dir: "asc" }), 0).ids.slice(0, 3)).toEqual([2, 3, 1]);
    expect(queryRows(db, q("titles", { sort: "title", dir: "desc" }), 0).ids.slice(0, 3)).toEqual([1, 2, 3]);
    expect(queryRows(db, q("titles", { sort: "title", dir: "desc" }), 0).ids.at(-1)).toBe(20);
  });

  it("refuses a filter, sort, view or direction that does not belong", () => {
    expect(() => buildRowsSql(q("titles", { filter: "img_large" }))).toThrow("Invalid filter for this view");
    expect(() => buildRowsSql(q("titles", { filter: "4xx" }))).toThrow("Invalid filter for this view");
    expect(() => buildRowsSql(q("titles", { sort: "size" }))).toThrow("Invalid sort for this view");
    expect(() => buildRowsSql(q("images", { sort: "title" }))).toThrow("Invalid sort for this view");
    expect(() => buildRowsSql(q("titles", { dir: "up" as "asc" }))).toThrow();
    expect(() => buildRowsSql(q("nope" as "titles"))).toThrow();
  });

  it("passes the issue id and paging as parameters, never in the SQL text", () => {
    const b = buildRowsSql(q("titles", { filter: "title_missing", search: "x", offset: 5, limit: 9999 }));
    expect(b.sql).not.toContain("title_missing");
    expect(b.sql).not.toContain("x'");
    expect(b.params).toEqual(["title_missing", "%x%", "%x%", "%x%", 500, 5]);
    expect(b.countParams).toEqual(["title_missing", "%x%", "%x%", "%x%"]);
  });

  it("matches search terms literally and without case", () => {
    const hits = (search: string): string[] => addr(queryRows(db, q("internal", { search, sort: "address" }), 0));
    expect(hits("50%")).toEqual(["example.com/sale/50%_off"]);
    expect(hits("a_b")).toEqual(["example.com/a_b"]);
    expect(hits("\\")).toEqual(["example.com/p\\q"]);
    expect(hits("ABOUT")).toEqual(["example.com/about", "example.com/about-copy"]);
    expect(hits("welcome")).toEqual(["example.com/"]);
    expect(hits("no such text")).toEqual([]);
  });

  it("pages with a total", () => {
    const first = queryRows(db, q("internal", { sort: "address", limit: 5 }), 0);
    const second = queryRows(db, q("internal", { sort: "address", limit: 5, offset: 5 }), 0);
    expect(first.total).toBe(19);
    expect(second.total).toBe(19);
    expect(second.offset).toBe(5);
    expect(new Set([...first.ids, ...second.ids]).size).toBe(10);
    expect(queryRows(db, q("internal", { offset: 100 }), 0).rows).toEqual([]);
  });
});

describe("iterateRows", () => {
  it("streams every row with the column labels as header", () => {
    const out = iterateRows(db, { view: "external", filter: "all", search: "", sort: "address", dir: "asc" });
    expect(out.header).toEqual(viewById("external").columns.map((c) => COLUMNS[c].label));
    const rows = [...out.rows];
    expect(rows.map((r) => r[0])).toEqual([
      "https://cdn.other.org/logo.png", "https://other.org/down", "https://other.org/missing", "https://other.org/ok",
    ]);
  });

  it("applies the filter and refuses a bad one", () => {
    const rows = [...iterateRows(db, { view: "response", filter: "blocked", search: "", sort: "address", dir: "desc" }).rows];
    expect(rows).toHaveLength(1);
    expect(() => iterateRows(db, { view: "response", filter: "title_missing", search: "", sort: "address", dir: "asc" })).toThrow();
  });
});

describe("overview", () => {
  const o = queryOverview(db);

  it("counts issues in catalogue order, omitting unknown and zero ones", () => {
    expect(o.issues).toEqual([
      { id: "status_4xx", count: 1 }, { id: "no_response", count: 1 }, { id: "redirect_3xx", count: 4 },
      { id: "broken_internal_link", count: 1 }, { id: "blocked_robots", count: 1 }, { id: "title_missing", count: 1 },
      { id: "title_duplicate", count: 2 }, { id: "img_missing_alt", count: 1 }, { id: "img_large", count: 1 },
    ]);
    const order = o.issues.map((i) => ISSUE_IDS.indexOf(i.id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("totals", () => {
    expect(o.totals).toEqual({ discovered: 25, crawled: 24, internal: 19, external: 4, errors: 4, warnings: 3, notices: 6 });
  });

  it("view counts", () => {
    expect(o.views).toEqual({
      internal: 19, external: 4, response: 24, url: 19, titles: 10, descriptions: 10, headings: 10, canonicals: 10,
      directives: 10, images: 2,
    });
  });

  it("every view and filter count equals the total the grid reads for it (the one-pass sums match the rows query)", () => {
    for (const v of VIEWS) {
      expect([v.id, o.views[v.id]]).toEqual([v.id, queryRows(db, q(v.id), 0).total]);
      for (const f of filtersOfView(v.id)) {
        const total = queryRows(db, q(v.id, { filter: f }), 0).total;
        expect([`${v.id}:${f}`, o.filters[`${v.id}:${f}` as keyof typeof o.filters] ?? 0]).toEqual([`${v.id}:${f}`, total]);
      }
    }
  });

  it("filter counts, omitting zeros", () => {
    expect(o.filters["response:2xx"]).toBe(15);
    expect(o.filters["response:3xx"]).toBe(4);
    expect(o.filters["response:4xx"]).toBe(2);
    expect(o.filters["response:blocked"]).toBe(1);
    expect(o.filters["response:unreachable"]).toBe(2);
    expect(o.filters["response:5xx"]).toBeUndefined();
    expect(o.filters["response:all"]).toBe(24);
    expect(o.filters["internal:html"]).toBe(11);
    expect(o.filters["internal:css"]).toBe(1);
    expect(o.filters["internal:js"]).toBeUndefined();
    expect(o.filters["external:2xx"]).toBe(2);
    expect(o.filters["external:unreachable"]).toBe(1);
    expect(o.filters["titles:title_missing"]).toBe(1);
    expect(o.filters["titles:title_duplicate"]).toBe(2);
    expect(o.filters["images:img_missing_alt"]).toBe(1);
    expect(o.filters["response:redirect_3xx"]).toBe(4);
  });

  it("agrees with the rows query for every filter", () => {
    for (const v of VIEWS) {
      for (const f of filtersOfView(v.id)) {
        expect(o.filters[`${v.id}:${f}`] ?? 0).toBe(queryRows(db, q(v.id, { filter: f, limit: 1 }), 0).total);
      }
    }
  });
});

describe("hostile stored values", () => {
  it("clips text cells to 4000 characters, still searches the full text and keeps numbers whole", () => {
    const d2 = sampleCrawlDb();
    const long = "a".repeat(99_990) + "NEEDLE";
    d2.prepare("UPDATE urls SET title = ?, meta_desc = ?, h1 = ? WHERE id = 1").run(long, long, long);
    const page = queryRows(d2, q("titles", { sort: "address" }), 1);
    const cols = viewById("titles").columns;
    const row = page.rows[page.ids.indexOf(1)];
    expect((row[cols.indexOf("title")] as string).length).toBe(4000);
    const hit = queryRows(d2, q("titles", { search: "NEEDLE" }), 1);
    expect(hit.ids).toEqual([1]);
    expect(row[cols.indexOf("titleLen")]).toBe(4);
  });
});

describe("order by", () => {
  it("skips the IS NULL term only for columns declared NOT NULL", () => {
    expect(buildRowsSql(q("internal", { sort: "inlinks" })).sql).toContain("ORDER BY u.inlinks ASC, u.id ASC");
    expect(buildRowsSql(q("internal", { sort: "address", dir: "desc" })).sql).toContain("ORDER BY u.url COLLATE NOCASE DESC, u.id ASC");
    expect(buildRowsSql(q("internal", { sort: "title" })).sql).toContain("u.title IS NULL, u.title COLLATE NOCASE ASC");
    expect(buildRowsSql(q("internal", { sort: "crawledAt" })).sql).toContain("u.crawled_at IS NULL, ");
  });
  it("NOT_NULL_COLUMNS matches the schema", async () => {
    const { NOT_NULL_COLUMNS, COLUMN_SQL } = await import("../../electron/features/crawl/viewSql");
    const notNull = new Set((db.prepare("PRAGMA table_info(urls)").all() as { name: string; notnull: number }[]).filter((c) => c.notnull === 1).map((c) => c.name));
    for (const col of NOT_NULL_COLUMNS) expect(notNull.has(COLUMN_SQL[col].slice(2))).toBe(true);
  });
  it("sorting by a NOT NULL column gives the same order as before", () => {
    const asc = queryRows(db, q("internal", { sort: "inlinks" }), 1);
    const expected = (db.prepare(`SELECT u.id FROM urls u WHERE ${baseWhere(viewById("internal"))} ORDER BY u.inlinks ASC, u.id ASC`).all() as { id: number }[]).map((r) => r.id);
    expect(asc.ids).toEqual(expected);
  });
});
