/** Small helpers for `heal()` functions: each takes `unknown` and returns a valid value. */

export const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * A string without NUL characters, cut to `max` characters; anything else becomes `fallback`. NUL is dropped because
 * SQLite text ends at it (the SQLite backend would read back a shorter value than was healed).
 */
export function str(x: unknown, max: number, fallback = ""): string {
  return typeof x === "string" ? x.replace(/\u0000/g, "").slice(0, max) : fallback;
}

export const bool = (x: unknown, fallback: boolean): boolean => (typeof x === "boolean" ? x : fallback);

/** A real calendar date `YYYY-MM-DD`, or null. */
export function isoDate(x: unknown): string | null {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return null;
  const d = new Date(`${x}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== x ? null : x;
}

/** A finite number as a whole number >= 0; anything else is `fallback`. */
export function count(x: unknown, fallback = 0): number {
  return typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.floor(x)) : fallback;
}

/** `x` when it is one of `list`, else null. */
export const oneOf = <T extends string>(list: readonly T[], x: unknown): T | null =>
  (list as readonly unknown[]).includes(x) ? (x as T) : null;

/** A time in ms since epoch (a finite number >= 0, floored), or null. */
export const timeOrNull = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : null;

/** A 24-hour wall-clock time `HH:MM`, or null. */
export const clockTime = (x: unknown): string | null =>
  typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : null;
