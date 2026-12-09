import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brand } from "../shared/brand";
import { countOf, test, expect } from "./app";

// The SQLite backend (dev override APP_STORE_BACKEND=sqlite): JSON import on first open, and a damaged database.
const DB = `${brand.packageName}.db`;   // electron/store/backends/sqlite.ts
const names = (dir: string): string[] => readdirSync(dir);
const migrated = (dir: string): string[] => names(dir).filter((n) => /\.json\.migrated-\d+$/.test(n)).sort();
const RECORD = { id: "0123456789abcdef", createdAt: 1, updatedAt: 2, name: "Old JSON crawl", startUrl: "", mode: "raw", status: "done", urlCount: 0, issueCount: 0, startedAt: 1, finishedAt: 2 };

test.describe("JSON profile", () => {
  test.use({ backend: "sqlite" });

  test("first launch imports the JSON file, a second one imports nothing", async ({ launch, relaunch, profile }) => {
    writeFileSync(join(profile, "crawls.json"), JSON.stringify({ version: 1, items: [RECORD] }));
    let { page } = await launch("app-template://settings");
    await expect.poll(() => existsSync(join(profile, DB))).toBe(true);
    expect(names(profile)).not.toContain("crawls.json");
    expect(names(profile).some((f) => f.startsWith("crawls.json.migrated-"))).toBe(true);
    await expect.poll(() => countOf(page, "crawls")).toBe(1);

    const files = migrated(profile);
    const mtimes = files.map((f) => statSync(join(profile, f)).mtimeMs);
    ({ page } = await relaunch("app-template://settings"));
    expect(await countOf(page, "crawls")).toBe(1);
    expect(migrated(profile)).toEqual(files);
    expect(migrated(profile).map((f) => statSync(join(profile, f)).mtimeMs)).toEqual(mtimes);
  });
});

test.describe("garbage database", () => {
  test.use({ backend: "sqlite", seed: "empty" });

  test("is moved aside and the app opens empty", async ({ launch, profile }) => {
    writeFileSync(join(profile, DB), "garbage");
    const { page } = await launch("app-template://settings");
    expect(await countOf(page, "crawls")).toBe(0);
    const aside = names(profile).filter((n) => n.startsWith(`${DB}.unreadable-`));
    expect(aside).toHaveLength(1);
    expect(readFileSync(join(profile, aside[0]), "utf8")).toBe("garbage");
    expect(statSync(join(profile, DB)).size).toBeGreaterThan(0);
  });
});
