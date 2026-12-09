/** Pure maths for a draggable split: clamping, pointer position to size, key steps. */
export type SplitOrientation = "row" | "column";
export type SplitFixed = "start" | "end";

export const KEY_STEP = 16;
export const KEY_STEP_BIG = 64;
/** Room kept for the flexible pane when no max is given. */
export const MIN_REST = 80;
export const DEFAULT_MIN = 80;

export function clamp(value: number, min: number, max: number): number {
  const hi = Math.max(min, max);
  if (!Number.isFinite(value)) return min;
  return Math.min(hi, Math.max(min, value));
}

/** The largest size allowed: the given max, else what leaves MIN_REST for the other pane. */
export function effectiveMax(max: number | undefined, container: number, min: number): number {
  const room = container > 0 ? container - MIN_REST : Number.POSITIVE_INFINITY;
  const hi = max === undefined ? room : Math.min(max, Math.max(room, min));
  return Math.max(min, hi);
}

export interface PointerInput {
  fixed: SplitFixed;
  /** Pointer coordinate along the split axis (clientX for row, clientY for column). */
  pointer: number;
  /** The container's edge (left or top) and length along the same axis. */
  origin: number;
  length: number;
  min: number;
  max: number;
}

/** The fixed pane's size when the divider sits under the pointer. */
export function sizeFromPointer(i: PointerInput): number {
  const raw = i.fixed === "start" ? i.pointer - i.origin : i.origin + i.length - i.pointer;
  return clamp(raw, i.min, i.max);
}

export interface KeyInput {
  key: string;
  shift?: boolean;
  orientation: SplitOrientation;
  fixed: SplitFixed;
  size: number;
  min: number;
  max: number;
}

/** The new size for a key press, or null when the key does nothing. */
export function sizeFromKey(i: KeyInput): number | null {
  if (i.key === "Home") return i.min;
  if (i.key === "End") return i.max;
  const grows = i.orientation === "row" ? "ArrowRight" : "ArrowDown";
  const shrinks = i.orientation === "row" ? "ArrowLeft" : "ArrowUp";
  if (i.key !== grows && i.key !== shrinks) return null;
  // The divider moves toward "grows"; that enlarges the start pane and shrinks the end pane.
  const towardEnd = i.key === grows;
  const sign = towardEnd === (i.fixed === "start") ? 1 : -1;
  const step = i.shift ? KEY_STEP_BIG : KEY_STEP;
  return clamp(i.size + sign * step, i.min, i.max);
}
