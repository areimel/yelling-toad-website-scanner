import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { countOf, dataAction, expect, expectText, invokeIn, stubDialogs, test, type Backend } from "./app";

const COUNTS = { notes: 5, tasks: 6, snippets: 3 };
const counts = async (page: import("@playwright/test").Page) => ({
  notes: await countOf(page, "notes"), tasks: await countOf(page, "tasks"), snippets: await countOf(page, "snippets"),
});

for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("export, reset and import round-trip collections and settings", async ({ launch, profile }) => {
      const { app, page } = await launch("app-template://settings");
      const file = join(profile, "export.json");
      await stubDialogs(app, { save: file, open: file });
      await invokeIn(page, "settings:set", { mode: "light", accent: "#aa3300" });
      await expect.poll(() => counts(page)).toEqual(COUNTS);

      await dataAction(page, "Export data");
      await expectText(page, "data exported");
      expect(existsSync(file)).toBe(true);
      const bundle = JSON.parse(readFileSync(file, "utf8")) as { version: number; collections: Record<string, unknown>; settings: unknown };
      expect(bundle.version).toBe(1);
      expect(Object.keys(bundle.collections)).toEqual(expect.arrayContaining(["notes", "tasks", "snippets"]));
      expect(bundle.settings).toBeTruthy();

      await dataAction(page, "Reset all data", "Reset all data");
      await expectText(page, "data reset");
      expect(await counts(page)).toEqual({ notes: 0, tasks: 0, snippets: 0 });
      expect(await invokeIn<{ accent: string | null }>(page, "settings:get")).toMatchObject({ accent: null });

      await dataAction(page, "Import data", "Choose file");
      await expectText(page, "data imported");
      await expect.poll(() => counts(page)).toEqual(COUNTS);
      expect(await invokeIn<{ mode: string; accent: string }>(page, "settings:get")).toMatchObject({ mode: "light", accent: "#aa3300" });
      const titles = (await invokeIn<{ title: string }[]>(page, "data:list", "notes")).map((n) => n.title);
      expect(titles).toContain("Shopping list");
    });
  });
}
