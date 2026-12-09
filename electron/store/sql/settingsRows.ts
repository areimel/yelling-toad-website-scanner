// Settings as rows of the `settings` table plus meta.settings_version. Pure SQL, takes a DatabaseSync, never imports electron.
// The rows hold the raw values, whatever keys the app has; shared/settings.ts (classifySettingsFile, healSettings) decides what they mean.
import type { DatabaseSync } from "node:sqlite";
import { getMeta, setMeta, transaction } from "./dbCore";

const VERSION_KEY = "settings_version";

/** The stored settings and their version, or undefined when neither a settings row nor the version exists. */
export function readSettingsRows(db: DatabaseSync): { version: number; values: Record<string, unknown> } | undefined {
  const rows = db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const stored = getMeta(db, VERSION_KEY);
  if (rows.length === 0 && stored === null) return undefined;
  const values: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      values[row.key] = JSON.parse(row.value);
    } catch {
      // a row whose JSON does not parse is skipped; the key then heals to its default
    }
  }
  const parsed = stored === null ? NaN : Number(stored);
  return { version: Number.isInteger(parsed) ? parsed : 0, values };
}

/** Replaces every settings row with one row per key (value is JSON) and records the version, in one transaction. */
export function writeSettingsRows(db: DatabaseSync, values: Record<string, unknown>, version: number): void {
  transaction(db, () => {
    db.exec("DELETE FROM settings");
    const insert = db.prepare("INSERT INTO settings(key, value) VALUES (?, ?)");
    for (const [key, value] of Object.entries(values)) insert.run(key, JSON.stringify(value));
    setMeta(db, VERSION_KEY, String(version));
  });
}

/** Deletes every settings row and the settings_version meta row. */
export function clearSettingsRows(db: DatabaseSync): void {
  transaction(db, () => {
    db.exec("DELETE FROM settings");
    db.prepare("DELETE FROM meta WHERE key = ?").run(VERSION_KEY);
  });
}
