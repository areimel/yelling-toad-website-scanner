import { describe, expect, it } from "vitest";
import {
  createCache, epochDelay, idAt, insertPage, markStale, pagesForRange, pagesNeeded, pagesToFetch, rowAt, touch,
  type PageData,
} from "../../renderer/hooks/pagedRowsModel";

const page = (p: number, total: number, size = 100): PageData => {
  const n = Math.max(0, Math.min(size, total - p * size));
  return { total, offset: p * size, ids: Array.from({ length: n }, (_, i) => p * size + i + 1000), rows: Array.from({ length: n }, (_, i) => [`r${p * size + i}`]) };
};

describe("pagesForRange", () => {
  it("maps rows to pages at the boundaries", () => {
    expect(pagesForRange(0, 0, 100, 1000)).toEqual([0]);
    expect(pagesForRange(99, 100, 100, 1000)).toEqual([0, 1]);
    expect(pagesForRange(100, 199, 100, 1000)).toEqual([1]);
    expect(pagesForRange(50, 250, 100, 1000)).toEqual([0, 1, 2]);
  });
  it("clamps to the total and handles empties", () => {
    expect(pagesForRange(950, 5000, 100, 1000)).toEqual([9]);
    expect(pagesForRange(0, 10, 100, 0)).toEqual([]);
    expect(pagesForRange(10, 5, 100, 1000)).toEqual([]);
    expect(pagesForRange(-20, 5, 100, 1000)).toEqual([0]);
    expect(pagesForRange(2000, 2100, 100, 1000)).toEqual([]);
  });
});

describe("pagesNeeded", () => {
  it("adds a page of lookahead in the scroll direction", () => {
    expect(pagesNeeded(150, 180, 100, 1000, 1)).toEqual([1, 2]);
    expect(pagesNeeded(150, 180, 100, 1000, -1)).toEqual([0, 1]);
    expect(pagesNeeded(150, 180, 100, 1000, 0)).toEqual([1]);
  });
  it("does not look past either end", () => {
    expect(pagesNeeded(950, 999, 100, 1000, 1)).toEqual([9]);
    expect(pagesNeeded(0, 20, 100, 1000, -1)).toEqual([0]);
  });
});

describe("cache", () => {
  it("looks up rows and ids by index", () => {
    const c = createCache(100, 20);
    insertPage(c, 1, page(1, 250));
    expect(rowAt(c, 100)).toEqual(["r100"]);
    expect(idAt(c, 101)).toBe(1101);
    expect(rowAt(c, 5)).toBeUndefined();
    expect(rowAt(c, 250)).toBeUndefined();
    expect(c.total).toBe(250);
  });

  it("evicts the least recently used page but keeps the visible ones", () => {
    const c = createCache(10, 3);
    for (let p = 0; p < 3; p++) insertPage(c, p, page(p, 100, 10));
    touch(c, 0); // 1 is now the oldest
    insertPage(c, 3, page(3, 100, 10));
    expect([...c.pages.keys()].sort()).toEqual([0, 2, 3]);
    // Page 0 is the oldest, but it is visible: 2 goes instead.
    insertPage(c, 4, page(4, 100, 10), [0]);
    expect(c.pages.has(0)).toBe(true);
    expect(c.pages.has(2)).toBe(false);
    expect(c.pages.size).toBe(3);
  });

  it("serves stale pages until refetched, and lists them to fetch", () => {
    const c = createCache(100, 20);
    insertPage(c, 0, page(0, 250));
    insertPage(c, 1, page(1, 250));
    markStale(c);
    expect(rowAt(c, 3)).toEqual(["r3"]);
    expect(pagesToFetch(c, [0, 1, 2])).toEqual([0, 1, 2]);
    insertPage(c, 0, page(0, 250));
    expect(pagesToFetch(c, [0, 1])).toEqual([1]);
  });

  it("drops pages and trims rows when the total shrinks below a cached page", () => {
    const c = createCache(100, 20);
    for (let p = 0; p < 3; p++) insertPage(c, p, page(p, 250));
    insertPage(c, 0, page(0, 130));
    expect(c.total).toBe(130);
    expect(c.pages.has(2)).toBe(false);
    expect(c.pages.get(1)?.rows.length).toBe(30);
    expect(rowAt(c, 129)).toEqual(["r129"]);
    expect(rowAt(c, 130)).toBeUndefined();
  });
});

describe("epochDelay", () => {
  it("is zero once the gap has passed and counts down before", () => {
    expect(epochDelay(5000, 3000)).toBe(0);
    expect(epochDelay(3400, 3000)).toBe(600);
    expect(epochDelay(1000, 0)).toBe(0);
  });
});
