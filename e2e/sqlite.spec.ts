import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brand } from "../shared/brand";
import { countOf, expect, expectText, test } from "./app";

// The SQLite backend (dev override APP_STORE_BACKEND=sqlite): JSON import on first open, and a damaged database.
const DB = `${brand.packageName}.db`;   // electron/store/backends/sqlite.ts
const COLLECTIONS = ["notes", "tasks", "snippets"];
const names = (dir: string): string[] => readdirSync(dir);
const migrated = (dir: string): string[] => names(dir).filter((n) => /\.json\.migrated-\d+$/.test(n)).sort();

test.describe("seeded JSON profile", () => {
  test.use({ backend: "sqlite" });

  test("first launch imports the JSON files", async ({ launch, profile }) => {
    for (const c of COLLECTIONS) expect(names(profile)).toContain(`${c}.json`);
    const { page } = await launch("app-template://open/notes");
    await expectText(page, "Shopping list", "Meeting notes");
    await expect.poll(() => existsSync(join(profile, DB))).toBe(true);
    const after = names(profile);
    for (const c of COLLECTIONS) {
      expect(after).not.toContain(`${c}.json`);
      expect(after.some((f) => f.startsWith(`${c}.json.migrated-`))).toBe(true);
    }
    expect(await countOf(page, "notes")).toBe(5);
    expect(await countOf(page, "tasks")).toBe(6);
    expect(await countOf(page, "snippets")).toBe(3);
  });

  test("second launch shows the same data and imports nothing", async ({ launch, relaunch, profile }) => {
    let { page } = await launch();
    await expect.poll(() => countOf(page, "notes")).toBe(5);
    const files = migrated(profile);
    expect(files).toHaveLength(COLLECTIONS.length);
    const mtimes = files.map((f) => statSync(join(profile, f)).mtimeMs);

    ({ page } = await relaunch("app-template://open/notes"));
    await expectText(page, "Shopping list");
    expect(await countOf(page, "notes")).toBe(5);
    expect(await countOf(page, "tasks")).toBe(6);
    expect(migrated(profile)).toEqual(files);
    expect(migrated(profile).map((f) => statSync(join(profile, f)).mtimeMs)).toEqual(mtimes);
  });
});

test.describe("garbage database", () => {
  test.use({ backend: "sqlite", seed: "empty" });

  test("is moved aside and the app opens empty", async ({ launch, profile }) => {
    writeFileSync(join(profile, DB), "garbage");
    const { page } = await launch("app-template://open/notes");
    await expectText(page, "Write your first note");
    expect(await countOf(page, "notes")).toBe(0);
    const aside = names(profile).filter((n) => n.startsWith(`${DB}.unreadable-`));
    expect(aside).toHaveLength(1);
    expect(readFileSync(join(profile, aside[0]), "utf8")).toBe("garbage");
    expect(statSync(join(profile, DB)).size).toBeGreaterThan(0);
  });
});
