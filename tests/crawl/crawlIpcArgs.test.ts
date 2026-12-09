import { describe, expect, it } from "vitest";
import { crawlArgs as a } from "../../electron/ipc/crawlArgs";

const ID = "0123456789abcdef";
const rows = { crawlId: ID, view: "internal", filter: "all", search: "", sort: "address", dir: "asc", offset: 0, limit: 100 };

describe("crawl ipc arguments", () => {
  it("accepts a good start and keeps only its fields", () => {
    expect(a.start([{ url: "https://example.com", mode: "raw", extra: 1 }])).toEqual([{ url: "https://example.com", mode: "raw" }]);
  });
  it("refuses a hostile start", () => {
    for (const bad of [[], [{ url: "x".repeat(2049), mode: "raw" }], [{ url: "https://a.test", mode: "fast" }], [{ url: 5, mode: "raw" }], ["https://a.test"], [null], [{ url: "a" }, 1]]) {
      expect(() => a.start(bad as unknown[])).toThrow(/Invalid argument/);
    }
  });
  it("checks crawl ids", () => {
    expect(a.id([ID])).toEqual([ID]);
    for (const bad of ["../x", "0123456789ABCDEF", "", 1, null]) expect(() => a.id([bad])).toThrow(/Invalid argument/);
    expect(() => a.id([])).toThrow();
    expect(() => a.id([ID, ID])).toThrow();
  });
  it("checks url ids", () => {
    expect(a.idUrl([ID, 5])).toEqual([ID, 5]);
    for (const bad of [0, -1, 1.5, "1", Number.NaN, 2 ** 60]) expect(() => a.idUrl([ID, bad])).toThrow(/Invalid argument/);
  });
  it("checks a rows query", () => {
    expect(a.rows([rows])[0]).toEqual(rows);
    const bad: Record<string, unknown>[] = [
      { ...rows, view: "nope" }, { ...rows, filter: "'; DROP TABLE urls" }, { ...rows, sort: "password" }, { ...rows, dir: "up" },
      { ...rows, offset: -1 }, { ...rows, offset: 1e10 }, { ...rows, limit: 0 }, { ...rows, limit: 501 }, { ...rows, search: "x".repeat(201) },
      { ...rows, crawlId: "../../etc" }, { ...rows, limit: "5" },
    ];
    for (const q of bad) expect(() => a.rows([q])).toThrow(/Invalid argument/);
  });
  it("flattens line breaks in the search text", () => {
    expect(a.rows([{ ...rows, search: "a\nb c" }])[0].search).toBe("a b c");
  });
  it("checks an export query, dropping paging", () => {
    const { offset, limit, ...q } = rows;
    void offset; void limit;
    expect(a.exportQuery([{ ...rows }])[0]).toEqual(q);
  });
  it("checks a links query", () => {
    const q = { crawlId: ID, urlId: 3, dir: "in", kind: "link", offset: 0, limit: 50 };
    expect(a.links([q])[0]).toEqual(q);
    for (const bad of [{ ...q, dir: "both" }, { ...q, kind: "other" }, { ...q, urlId: 0 }, { ...q, limit: 501 }]) {
      expect(() => a.links([bad])).toThrow(/Invalid argument/);
    }
  });
  it("takes no arguments for the no-argument channels", () => {
    expect(a.none([])).toEqual([]);
    expect(() => a.none([1])).toThrow();
  });
});
