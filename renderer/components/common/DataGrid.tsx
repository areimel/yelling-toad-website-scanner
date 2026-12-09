import {
  memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent, type PointerEvent, type ReactNode,
} from "react";
import type { Cell } from "../../../shared/crawl/types";
import { cx } from "../../utils/cx";
import { Icon } from "./Icon";
import {
  DEFAULT_ROW_H, EMPTY_WINDOW, clampWidth, isNavKey, mergeWidths, nextIndex, pageSize,
  sameWindow, scrollTopToReveal, totalWidth, visibleWindow, type RowWindow,
} from "./gridModel";

export interface GridColumn {
  id: string;
  label: string;
  width: number;
  align?: "start" | "end";
  sortable?: boolean;
}

export interface DataGridProps {
  ariaLabel: string;
  columns: readonly GridColumn[];
  rowCount: number;
  /** Undefined means the row is not loaded yet: a placeholder row is drawn. */
  rowAt(index: number): readonly Cell[] | undefined;
  /** The rows in or near view changed (first and last drawn row, inclusive). */
  onRange?(first: number, last: number): void;
  selectedIndex: number | null;
  onSelect(index: number): void;
  onActivate?(index: number): void;
  sort: { column: string; dir: "asc" | "desc" } | null;
  onSort(column: string): void;
  renderCell?(columnId: string, value: Cell, rowIndex: number): ReactNode;
  empty?: ReactNode;
  className?: string;
}

function readRowHeight(el: HTMLElement): number {
  const px = parseFloat(getComputedStyle(el).getPropertyValue("--row-h"));
  return Number.isFinite(px) && px > 0 ? px : DEFAULT_ROW_H;
}

interface RowProps {
  index: number;
  id: string;
  cells: readonly Cell[] | undefined;
  columns: readonly GridColumn[];
  widths: Readonly<Record<string, number>>;
  selected: boolean;
  top: number;
  height: number;
  renderCell?: DataGridProps["renderCell"];
  onSelect(index: number): void;
  onActivate?(index: number): void;
}

const GridRow = memo(function GridRow(p: RowProps) {
  const { index, cells } = p;
  return (
    <div
      id={p.id}
      role="row"
      aria-rowindex={index + 2}
      aria-selected={p.selected}
      aria-busy={cells ? undefined : true}
      className={cx("grid-row", p.selected && "is-selected", !cells && "is-loading")}
      style={{ top: p.top, height: p.height }}
      onClick={() => p.onSelect(index)}
      onDoubleClick={p.onActivate ? () => p.onActivate?.(index) : undefined}
    >
      {p.columns.map((c, i) => {
        const value = cells ? cells[i] ?? null : null;
        return (
          <div
            key={c.id}
            role="gridcell"
            aria-colindex={i + 1}
            className={cx("grid-cell", c.align === "end" && "is-end")}
            style={{ width: p.widths[c.id] }}
            title={typeof value === "string" ? value : undefined}
          >
            {!cells
              ? <span className="grid-skeleton" aria-hidden="true" />
              : p.renderCell ? p.renderCell(c.id, value, index) : value}
          </div>
        );
      })}
    </div>
  );
});

interface HeaderProps {
  columns: readonly GridColumn[];
  widths: Readonly<Record<string, number>>;
  sort: DataGridProps["sort"];
  onSort(column: string): void;
  onResize(id: string, width: number): void;
  onReset(id: string): void;
  rowH: number;
}

function GridHeader({ columns, widths, sort, onSort, onResize, onReset, rowH }: HeaderProps) {
  const drag = useRef<{ id: string; x: number; w: number } | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, x: e.clientX, w: widths[id] };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d) onResize(d.id, clampWidth(d.w + e.clientX - d.x));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  return (
    <div role="row" aria-rowindex={1} className="grid-header" style={{ height: rowH }}>
      {columns.map((c, i) => {
        const active = sort?.column === c.id ? sort : null;
        return (
          <div
            key={c.id}
            role="columnheader"
            aria-colindex={i + 1}
            aria-sort={active ? (active.dir === "asc" ? "ascending" : "descending") : c.sortable ? "none" : undefined}
            className={cx("grid-head", c.align === "end" && "is-end", c.sortable && "is-sortable", active && "is-sorted")}
            style={{ width: widths[c.id] }}
            onClick={c.sortable ? () => onSort(c.id) : undefined}
          >
            <span className="grid-head-label">{c.label}</span>
            {active && <Icon name={active.dir === "asc" ? "sortAsc" : "sortDesc"} size={14} />}
            <div
              className="grid-resize"
              aria-hidden="true"
              onPointerDown={(e) => down(e, c.id)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => { e.stopPropagation(); onReset(c.id); }}
            />
          </div>
        );
      })}
    </div>
  );
}

/** A virtualized table for very many rows: fixed row height, only the rows in view are in the DOM. */
export function DataGrid(props: DataGridProps) {
  const { columns, rowCount, rowAt, onRange, selectedIndex, onSelect, onActivate, sort, onSort, renderCell } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const uid = useId();
  const [rowH, setRowH] = useState(DEFAULT_ROW_H);
  const [win, setWin] = useState<RowWindow>(EMPTY_WINDOW);
  const [saved, setSaved] = useState<Record<string, number>>({});
  const widths = useMemo(() => mergeWidths(saved, columns), [saved, columns]);
  const inner = totalWidth(widths, columns);
  const raf = useRef(0);
  const latest = useRef({ rowCount, rowH });
  latest.current = { rowCount, rowH };

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const { rowCount: n, rowH: h } = latest.current;
    const next = visibleWindow({ scrollTop: el.scrollTop, viewportH: el.clientHeight - h, rowH: h, rowCount: n });
    setWin((prev) => (sameWindow(prev, next) ? prev : next));
  }, []);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    setRowH(readRowHeight(el));
  }, []);
  useLayoutEffect(() => { measure(); }, [measure, rowCount, rowH]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf.current); };
  }, [measure]);

  const lastRange = useRef("");
  useEffect(() => {
    if (win.end < win.start) return;
    const key = `${win.start}:${win.end}`;
    if (key === lastRange.current) return;
    lastRange.current = key;
    onRange?.(win.start, win.end);
  }, [win, onRange]);

  const onScroll = () => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => { raf.current = 0; measure(); });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Enter") {
      if (selectedIndex != null && selectedIndex < rowCount) { e.preventDefault(); onActivate?.(selectedIndex); }
      return;
    }
    if (!isNavKey(e.key)) return;
    const el = scroller.current;
    if (!el) return;
    e.preventDefault();
    const viewportH = Math.max(0, el.clientHeight - rowH);
    const next = nextIndex(e.key, selectedIndex, rowCount, pageSize(viewportH, rowH));
    if (next == null) return;
    el.scrollTop = scrollTopToReveal({ index: next, scrollTop: el.scrollTop, viewportH, rowH, rowCount });
    if (next !== selectedIndex) onSelect(next);
  };

  const resize = useCallback((id: string, w: number) => setSaved((s) => (s[id] === w ? s : { ...s, [id]: w })), []);
  const reset = useCallback((id: string) => setSaved((s) => {
    if (!(id in s)) return s;
    const { [id]: _drop, ...rest } = s;
    return rest;
  }), []);

  const rows: ReactNode[] = [];
  for (let i = win.start; i <= win.end; i++) {
    rows.push(
      <GridRow
        key={i} index={i} id={`${uid}-r${i}`} cells={rowAt(i)} columns={columns} widths={widths}
        selected={i === selectedIndex} top={i * rowH} height={rowH}
        renderCell={renderCell} onSelect={onSelect} onActivate={onActivate}
      />,
    );
  }

  const active = selectedIndex != null && selectedIndex >= win.start && selectedIndex <= win.end ? `${uid}-r${selectedIndex}` : undefined;

  return (
    <div
      ref={scroller}
      role="grid"
      aria-label={props.ariaLabel}
      aria-rowcount={rowCount + 1}
      aria-colcount={columns.length}
      aria-activedescendant={active}
      tabIndex={0}
      className={cx("grid", props.className)}
      onScroll={onScroll}
      onKeyDown={onKeyDown}
    >
      <div className="grid-inner" style={{ width: inner, minWidth: "100%" }}>
        <GridHeader columns={columns} widths={widths} sort={sort} onSort={onSort} onResize={resize} onReset={reset} rowH={rowH} />
        {rowCount === 0 ? (
          <div className="grid-empty" role="row"><div role="gridcell">{props.empty}</div></div>
        ) : (
          <div role="rowgroup" className="grid-body" style={{ height: rowCount * rowH }}>{rows}</div>
        )}
      </div>
    </div>
  );
}
