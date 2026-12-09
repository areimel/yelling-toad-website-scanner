import { describe, expect, it } from "vitest";
import { classifySettingsFile, defaultSettings, healSettings } from "../../shared/settings";
import { clearSettingsRows, readSettingsRows, writeSettingsRows } from "../../electron/store/sql/settingsRows";
import { memoryDb } from "./sqlHelpers";

describe("settings rows", () => {
  it("nothing stored reads as undefined", () => {
    expect(readSettingsRows(memoryDb())).toBeUndefined();
  });

  it("round-trips whatever values it is given, and rewrites them as a whole", () => {
    const db = memoryDb();
    writeSettingsRows(db, { a: 1, b: "two", c: null, d: [1, 2], e: { x: true } }, 1);
    expect(readSettingsRows(db)).toEqual({ version: 1, values: { a: 1, b: "two", c: null, d: [1, 2], e: { x: true } } });
    writeSettingsRows(db, { a: 2 }, 1);
    expect(readSettingsRows(db)).toEqual({ version: 1, values: { a: 2 } });
  });

  it("feeds shared/settings: the stored envelope heals and classifies like a file", () => {
    const db = memoryDb();
    const values = { ...defaultSettings(), mode: "dark", accent: "#aabbcc" };
    writeSettingsRows(db, values, 1);
    const stored = readSettingsRows(db);
    expect(classifySettingsFile(stored)).toBe("ok");
    expect(healSettings(stored)).toEqual(values);
    writeSettingsRows(db, values, 99);
    expect(classifySettingsFile(readSettingsRows(db))).toBe("newer");
  });

  it("skips a row whose JSON does not parse, so that key heals to its default", () => {
    const db = memoryDb();
    writeSettingsRows(db, { mode: "dark" }, 1);
    db.exec("INSERT INTO settings(key, value) VALUES ('lightTheme', '{broken')");
    const stored = readSettingsRows(db);
    expect(stored?.values).toEqual({ mode: "dark" });
    expect(healSettings(stored).lightTheme).toBe(defaultSettings().lightTheme);
  });

  it("clear removes the rows and the version", () => {
    const db = memoryDb();
    writeSettingsRows(db, { a: 1 }, 1);
    clearSettingsRows(db);
    expect(readSettingsRows(db)).toBeUndefined();
  });
});
