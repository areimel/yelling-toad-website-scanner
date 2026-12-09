import { describe, expect, it } from "vitest";
import {
  EMPTY_WINDOW, MAX_COL_WIDTH, MIN_COL_WIDTH, clampWidth, isNavKey, mergeWidths, nextIndex, pageSize,
  sameWindow, scrollTopToReveal, totalWidth, visibleWindow,
} from "../../renderer/components/common/gridModel";

const win = (scrollTop: number, viewportH = 280, rowCount = 1000, overscan = 8) =>
  visibleWindow({ scrollTop, viewportH, rowH: 28, rowCount, overscan });

describe("visibleWindow", () => {
  it("is empty without rows or a viewport", () => {
    expect(win(0, 280, 0)).toEqual(EMPTY_WINDOW);
    expect(win(0, 0)).toEqual(EMPTY_WINDOW);
  });
  it("starts at the top with overscan only below", () => {
    expect(win(0)).toEqual({ first: 0, last: 9, start: 0, end: 17 });
  });
  it("includes a partly visible row", () => {
    const w = win(14);
    expect(w.first).toBe(0);
    expect(w.last).toBe(10);
  });
  it("adds overscan on both sides in the middle", () => {
    expect(win(2800)).toEqual({ first: 100, last: 109, start: 92, end: 117 });
  });
  it("clamps at the end, with a last partial row", () => {
    const w = visibleWindow({ scrollTop: 1e9, viewportH: 100, rowH: 28, rowCount: 50, overscan: 8 });
    expect(w.last).toBe(49);
    expect(w.end).toBe(49);
    expect(w.first).toBe(46);
  });
  it("covers every row when the content is shorter than the viewport", () => {
    expect(win(0, 1000, 5)).toEqual({ first: 0, last: 4, start: 0, end: 4 });
    expect(win(500, 1000, 5).first).toBe(0);
  });
  it("treats a negative scrollTop as the top", () => {
    expect(win(-50).first).toBe(0);
  });
  it("handles one row", () => {
    expect(win(0, 280, 1)).toEqual({ first: 0, last: 0, start: 0, end: 0 });
  });
  it("stays small for hundreds of thousands of rows", () => {
    const w = win(28 * 250000, 560, 500000);
    expect(w.end - w.start).toBeLessThan(40);
    expect(w.first).toBe(250000);
  });
  it("sameWindow compares all four numbers", () => {
    expect(sameWindow(win(0), win(0))).toBe(true);
    expect(sameWindow(win(0), win(28))).toBe(false);
  });
});

describe("pageSize", () => {
  it("counts whole rows, at least one", () => {
    expect(pageSize(280, 28)).toBe(10);
    expect(pageSize(300, 28)).toBe(10);
    expect(pageSize(10, 28)).toBe(1);
    expect(pageSize(100, 0)).toBe(1);
  });
});

describe("nextIndex", () => {
  it("does nothing without rows", () => {
    expect(nextIndex("ArrowDown", null, 0, 10)).toBeNull();
  });
  it("selects the first row from no selection", () => {
    expect(nextIndex("ArrowDown", null, 5, 10)).toBe(0);
    expect(nextIndex("ArrowUp", null, 5, 10)).toBe(0);
    expect(nextIndex("PageDown", null, 100, 10)).toBe(9);
    expect(nextIndex("PageUp", null, 100, 10)).toBe(0);
  });
  it("moves by one and clamps", () => {
    expect(nextIndex("ArrowDown", 3, 5, 10)).toBe(4);
    expect(nextIndex("ArrowDown", 4, 5, 10)).toBe(4);
    expect(nextIndex("ArrowUp", 0, 5, 10)).toBe(0);
    expect(nextIndex("ArrowUp", 3, 5, 10)).toBe(2);
  });
  it("moves by a page and clamps", () => {
    expect(nextIndex("PageDown", 5, 100, 10)).toBe(15);
    expect(nextIndex("PageDown", 95, 100, 10)).toBe(99);
    expect(nextIndex("PageUp", 5, 100, 10)).toBe(0);
    expect(nextIndex("PageUp", 50, 100, 0)).toBe(49);
  });
  it("jumps to the ends", () => {
    expect(nextIndex("Home", 40, 100, 10)).toBe(0);
    expect(nextIndex("End", null, 100, 10)).toBe(99);
  });
  it("treats an out of range selection as none", () => {
    expect(nextIndex("ArrowDown", 500, 5, 10)).toBe(0);
  });
  it("recognises its keys", () => {
    expect(isNavKey("Home")).toBe(true);
    expect(isNavKey("a")).toBe(false);
  });
});

describe("scrollTopToReveal", () => {
  const r = (index: number, scrollTop: number, rowCount = 100) =>
    scrollTopToReveal({ index, scrollTop, viewportH: 280, rowH: 28, rowCount });
  it("keeps the scroll when the row is in view", () => {
    expect(r(5, 0)).toBe(0);
    expect(r(9, 0)).toBe(0);
  });
  it("scrolls up to a row above", () => {
    expect(r(2, 560)).toBe(56);
  });
  it("scrolls down so the row is the last one", () => {
    expect(r(10, 0)).toBe(28);
    expect(r(50, 0)).toBe(51 * 28 - 280);
  });
  it("never goes past the content", () => {
    expect(r(99, 0)).toBe(100 * 28 - 280);
    expect(r(0, 9999)).toBe(0);
  });
  it("is zero when the content is shorter than the viewport", () => {
    expect(r(2, 40, 5)).toBe(0);
  });
  it("ignores an index out of range", () => {
    expect(r(-1, 56)).toBe(56);
    expect(r(100, 56)).toBe(56);
  });
});

describe("widths", () => {
  it("clamps", () => {
    expect(clampWidth(10)).toBe(MIN_COL_WIDTH);
    expect(clampWidth(5000)).toBe(MAX_COL_WIDTH);
    expect(clampWidth(100.4)).toBe(100);
    expect(clampWidth(Number.NaN)).toBe(MIN_COL_WIDTH);
  });
  it("merges saved widths into a new column list", () => {
    const cols = [{ id: "a", width: 100 }, { id: "b", width: 200 }, { id: "c", width: 300 }];
    const merged = mergeWidths({ b: 250, gone: 90 }, cols);
    expect(merged).toEqual({ a: 100, b: 250, c: 300 });
  });
  it("clamps saved and default widths", () => {
    expect(mergeWidths({ a: 5 }, [{ id: "a", width: 100 }, { id: "b", width: 9000 }])).toEqual({ a: MIN_COL_WIDTH, b: MAX_COL_WIDTH });
  });
  it("sums", () => {
    expect(totalWidth({ a: 100, b: 50 }, [{ id: "a" }, { id: "b" }, { id: "c" }])).toBe(150);
    expect(totalWidth({}, [])).toBe(0);
  });
});
