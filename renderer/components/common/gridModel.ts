// The maths of the DataGrid, pure. Rows have a fixed height, so everything is arithmetic on pixels.

export const MIN_COL_WIDTH = 60;
export const MAX_COL_WIDTH = 1200;
export const OVERSCAN = 8;
export const DEFAULT_ROW_H = 28;

export interface RowWindow {
  /** First and last row that is at least partly in view; -1 and -1 when there is none. */
  first: number;
  last: number;
  /** The rows to draw: the visible ones plus the overscan, clamped to the data. */
  start: number;
  end: number;
}

export const EMPTY_WINDOW: RowWindow = { first: -1, last: -1, start: 0, end: -1 };

/** The rows in view for a body that is scrolled by `scrollTop` and `viewportH` tall. `end` is inclusive. */
export function visibleWindow(o: { scrollTop: number; viewportH: number; rowH: number; rowCount: number; overscan?: number }): RowWindow {
  const { rowH, rowCount } = o;
  const overscan = Math.max(0, o.overscan ?? OVERSCAN);
  if (rowCount <= 0 || rowH <= 0 || o.viewportH <= 0) return EMPTY_WINDOW;
  const maxTop = Math.max(0, rowCount * rowH - o.viewportH);
  const top = Math.min(Math.max(0, o.scrollTop), maxTop);
  const first = Math.min(rowCount - 1, Math.floor(top / rowH));
  const last = Math.min(rowCount - 1, Math.max(first, Math.ceil((top + o.viewportH) / rowH) - 1));
  return { first, last, start: Math.max(0, first - overscan), end: Math.min(rowCount - 1, last + overscan) };
}

export function sameWindow(a: RowWindow, b: RowWindow): boolean {
  return a.start === b.start && a.end === b.end && a.first === b.first && a.last === b.last;
}

/** How many whole rows fit in the viewport (at least 1), the step of PageUp and PageDown. */
export function pageSize(viewportH: number, rowH: number): number {
  if (rowH <= 0) return 1;
  return Math.max(1, Math.floor(viewportH / rowH));
}

export type NavKey = "ArrowUp" | "ArrowDown" | "PageUp" | "PageDown" | "Home" | "End";

export function isNavKey(key: string): key is NavKey {
  return key === "ArrowUp" || key === "ArrowDown" || key === "PageUp" || key === "PageDown" || key === "Home" || key === "End";
}

/** The index a key moves the selection to, or null when nothing moves (no rows). With no selection, a downward key picks the first row. */
export function nextIndex(key: NavKey, current: number | null, rowCount: number, page: number): number | null {
  if (rowCount <= 0) return null;
  const last = rowCount - 1;
  const has = current != null && current >= 0 && current <= last;
  const step = Math.max(1, page);
  switch (key) {
    case "Home": return 0;
    case "End": return last;
    case "ArrowDown": return has ? Math.min(last, current + 1) : 0;
    case "ArrowUp": return has ? Math.max(0, current - 1) : 0;
    case "PageDown": return has ? Math.min(last, current + step) : Math.min(last, step - 1);
    case "PageUp": return has ? Math.max(0, current - step) : 0;
  }
}

/** The scrollTop that brings row `index` fully into view with the least movement; unchanged when it already is. */
export function scrollTopToReveal(o: { index: number; scrollTop: number; viewportH: number; rowH: number; rowCount: number }): number {
  const { index, viewportH, rowH, rowCount } = o;
  const maxTop = Math.max(0, rowCount * rowH - viewportH);
  const clampTop = (v: number) => Math.min(Math.max(0, v), maxTop);
  if (rowCount <= 0 || index < 0 || index >= rowCount) return clampTop(o.scrollTop);
  const top = index * rowH;
  const bottom = top + rowH;
  const cur = clampTop(o.scrollTop);
  if (top < cur) return clampTop(top);
  if (bottom > cur + viewportH) return clampTop(bottom - viewportH);
  return cur;
}

export function clampWidth(w: number): number {
  if (!Number.isFinite(w)) return MIN_COL_WIDTH;
  return Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, Math.round(w)));
}

/** The width of each column: the saved one when the user resized it, else the column's own. Unknown saved ids are dropped. */
export function mergeWidths(saved: Readonly<Record<string, number>>, columns: readonly { id: string; width: number }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of columns) {
    const s = saved[c.id];
    out[c.id] = clampWidth(s !== undefined ? s : c.width);
  }
  return out;
}

export function totalWidth(widths: Readonly<Record<string, number>>, columns: readonly { id: string }[]): number {
  let sum = 0;
  for (const c of columns) sum += widths[c.id] ?? 0;
  return sum;
}
