import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cx } from "../../utils/cx";
import { DEFAULT_MIN, clamp, effectiveMax, sizeFromKey, sizeFromPointer, type SplitFixed, type SplitOrientation } from "./splitModel";

interface Props {
  start: ReactNode;
  end: ReactNode;
  /** CSS width of the start column when `size` is not given. */
  startWidth?: string;
  label?: string;
  className?: string;
  /** Id of the start column, for a toggle's aria-controls. */
  startId?: string;
  /** Element of the start column: "aside" for a sidebar. */
  startAs?: "div" | "aside";
  startLabel?: string;
  /** "row" puts the panes side by side (default), "column" stacks them. */
  orientation?: SplitOrientation;
  /** Which pane keeps the fixed size; the other one flexes. Default "start". */
  fixed?: SplitFixed;
  /** Size of the fixed pane in px (controlled). */
  size?: number;
  /** When given, a draggable divider is drawn and this receives the new size. */
  onSizeChange?: (px: number) => void;
  min?: number;
  max?: number;
  /** Accessible name of the divider. */
  dividerLabel?: string;
}

/** A fixed pane and a flexible pane, each scrolling on its own, with an optional draggable divider. */
export function SplitPane({
  start, end, startWidth = "280px", label, className, startId, startAs: Start = "div", startLabel,
  orientation = "row", fixed = "start", size, onSizeChange, min = DEFAULT_MIN, max, dividerLabel = "Resize panes",
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [length, setLength] = useState(0);
  const [dragging, setDragging] = useState(false);
  const draggable = !!onSizeChange;
  const column = orientation === "column";

  useEffect(() => {
    const el = box.current;
    if (!el || !draggable || typeof ResizeObserver === "undefined") return;
    const measure = () => setLength(column ? el.clientHeight : el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [draggable, column]);

  const hi = effectiveMax(max, length, min);
  const current = size === undefined ? undefined : clamp(size, min, hi);
  const track = current !== undefined ? `${current}px` : column ? "auto" : startWidth;
  const rest = "minmax(0, 1fr)";
  const first = fixed === "start" ? track : rest;
  const last = fixed === "start" ? rest : track;
  const tracks = draggable ? `${first} var(--line-w) ${last}` : `${first} ${last}`;
  const style = column ? { gridTemplateRows: tracks } : { gridTemplateColumns: tracks };

  const move = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const el = box.current;
    if (!el || !onSizeChange) return;
    const r = el.getBoundingClientRect();
    onSizeChange(sizeFromPointer({
      fixed, pointer: column ? e.clientY : e.clientX, origin: column ? r.top : r.left,
      length: column ? r.height : r.width, min, max: effectiveMax(max, column ? r.height : r.width, min),
    }));
  }, [onSizeChange, fixed, column, min, max]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onSizeChange || e.ctrlKey || e.metaKey || e.altKey) return;
    const next = sizeFromKey({ key: e.key, shift: e.shiftKey, orientation, fixed, size: current ?? min, min, max: hi });
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation(); // arrows must not also reach window-level shortcuts
    onSizeChange(next);
  };

  const divider = draggable && (
    <div
      className={cx("split-divider", dragging && "is-dragging")}
      role="separator" tabIndex={0} aria-label={dividerLabel} aria-orientation={column ? "horizontal" : "vertical"}
      aria-valuenow={current === undefined ? undefined : Math.round(current)} aria-valuemin={min} aria-valuemax={Math.round(hi)}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); e.preventDefault(); }}
      onPointerMove={(e) => { if (dragging) move(e); }}
      onPointerUp={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); setDragging(false); }}
      onPointerCancel={() => setDragging(false)}
      onLostPointerCapture={() => setDragging(false)}
    />
  );

  const startPane = <Start className="split-pane-start" id={startId} aria-label={startLabel}>{start}</Start>;
  const endPane = <div className="split-pane-end">{end}</div>;
  return (
    <div ref={box} className={cx("split-pane", column && "is-column", draggable && "has-divider", fixed === "end" && "is-fixed-end", dragging && "is-dragging", className)}
      role="group" aria-label={label} style={style}>
      {startPane}{divider}{endPane}
    </div>
  );
}
