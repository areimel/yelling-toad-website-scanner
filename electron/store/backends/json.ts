// The JSON backend: one atomic file per collection (`crawls.json` = { version, items }) and `settings.json`
// ({ version, values }) in userData. A damaged file is moved aside before the first write; a newer one is never touched.
import { COLLECTIONS } from "../../../shared/collections";
import { isObject } from "../../../shared/collections/heal";
import { classifySettingsFile } from "../../../shared/settings";
import { log } from "../../features/logger";
import type { StoreBackend } from "../backend";
import { quarantineJson, readJsonFile, removeJson, writeJson } from "../jsonStore";

const SETTINGS_FILE = "settings.json";

/** The parsed file; undefined when there is none; throws when it exists but cannot be read or parsed. */
function readFile(file: string): unknown {
  const r = readJsonFile(file);
  if (r.status === "unreadable") throw r.error;
  return r.status === "ok" ? r.value : undefined;
}

/** Moves an unreadable file aside; a file that is already gone has nothing to protect. */
function quarantine(file: string): void {
  try { log.warn("store", `${file} is unreadable; moved to ${quarantineJson(file)}`); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}

export function createJsonBackend(): StoreBackend {
  return {
    ioFor(spec) {
      const file = `${spec.name}.json`;
      return {
        read: () => readFile(file),
        write: (envelope) => { if (!writeJson(file, envelope)) throw new Error("the file could not be written"); },
        quarantine: () => quarantine(file),
        remove: () => removeJson(file),
      };
    },
    settings: {
      read: () => readFile(SETTINGS_FILE),
      write: (envelope) => { if (!writeJson(SETTINGS_FILE, envelope)) throw new Error("settings.json could not be written"); },
      quarantine: () => quarantine(SETTINGS_FILE),
      clear: () => removeJson(SETTINGS_FILE),
    },
    isNewer(name) {
      if (name === undefined) return false;   // a newer file is detected per file, and a reset just deletes it
      try {
        const raw = readFile(name === "settings" ? SETTINGS_FILE : `${name}.json`);
        if (name === "settings") return classifySettingsFile(raw) === "newer";
        const spec = (COLLECTIONS as Record<string, { version: number } | undefined>)[name];
        return spec !== undefined && isObject(raw) && typeof raw.version === "number" && raw.version > spec.version;
      } catch { return false; }
    },
    resetNewer() { /* nothing to move: clear() on each collection and on the settings removes the files */ },
    close() { /* every write is already on disk */ },
  };
}
