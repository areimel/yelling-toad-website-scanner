import { randomBytes } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// The JSON store's file helpers, with the directory passed in. No electron import, so the CLI can use them.

/** Store names are fixed strings in this codebase; the pattern keeps a typo from escaping the data folder. */
const NAME = /^[a-z0-9-]+\.json$/;

export type JsonRead = { status: "missing" } | { status: "unreadable"; error: unknown } | { status: "ok"; value: unknown };

export type Warn = (msg: string, extra?: unknown) => void;

/** The path of `<dir>/<name>`; throws on a name that does not match the store pattern. */
export function jsonPath(dir: string, name: string): string {
  if (!NAME.test(name)) throw new Error(`Bad store name: ${name}`);
  return join(dir, name);
}

/** Reads `<dir>/<name>` and says why there is nothing: no file, a file that cannot be read or parsed, or its parsed value. */
export function readJsonFileIn(dir: string, name: string): JsonRead {
  let text: string;
  try {
    text = readFileSync(jsonPath(dir, name), "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? { status: "missing" } : { status: "unreadable", error };
  }
  try {
    return { status: "ok", value: JSON.parse(text) };
  } catch (error) {
    return { status: "unreadable", error };
  }
}

/** Moves a file that cannot be understood aside (`<name>.unreadable-<timestamp>`). Returns the new path. */
export function quarantineJsonIn(dir: string, name: string, now: number = Date.now(), warn?: Warn): string {
  const from = jsonPath(dir, name);
  const to = `${from}.unreadable-${now}`;
  renameSync(from, to);
  warn?.(`Moved unreadable ${name} aside`, { to });
  return to;
}

/** Deletes `<dir>/<name>`; a missing file is fine. */
export function removeJsonIn(dir: string, name: string): void {
  rmSync(jsonPath(dir, name), { force: true });
}

/** Writes atomically (temp file + rename). Returns false instead of throwing on an I/O failure; a bad name still throws. */
export function writeJsonIn(dir: string, name: string, value: unknown, warn?: Warn): boolean {
  const target = jsonPath(dir, name);
  const tmp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(value));
    renameSync(tmp, target);
    return true;
  } catch (error) {
    warn?.(`Could not write ${name}`, error);
    try { rmSync(tmp, { force: true }); } catch { /* leave the temp file; never let cleanup throw */ }
    return false;
  }
}
