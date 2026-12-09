import { app } from "electron";
import { quarantineJsonIn, readJsonFileIn, removeJsonIn, writeJsonIn } from "./jsonStoreCore";
import type { JsonRead } from "./jsonStoreCore";

export type { JsonRead };

const dir = (): string => app.getPath("userData");

/**
 * Reads `userData/<name>` and passes the parsed value (or undefined when the file is missing or not
 * JSON) through `heal`, so callers always get a well-formed value even from a hand-edited or stale file.
 */
export function readJson<T>(name: string, heal: (raw: unknown) => T): T {
  let raw: unknown;
  try {
    const read = readJsonFileIn(dir(), name);
    raw = read.status === "ok" ? read.value : undefined;
  } catch {
    raw = undefined; // the original swallowed a bad name here too
  }
  return heal(raw);
}

/** Like readJson but says why there is nothing: no file, a file that cannot be read or parsed, or its parsed value. */
export function readJsonFile(name: string): JsonRead {
  return readJsonFileIn(dir(), name);
}

/** Moves a file that cannot be understood aside (`<name>.unreadable-<timestamp>`) so a write never destroys it. Returns the new path. */
export function quarantineJson(name: string, now: number = Date.now()): string {
  return quarantineJsonIn(dir(), name, now);
}

/** Deletes `userData/<name>`; a missing file is fine. */
export function removeJson(name: string): void {
  removeJsonIn(dir(), name);
}

/**
 * Writes atomically (temp file + rename) so a crash mid-write never leaves a truncated file behind.
 * Persistence is non-fatal everywhere it is used: returns false instead of throwing.
 */
export function writeJson(name: string, value: unknown): boolean {
  return writeJsonIn(dir(), name, value);
}
