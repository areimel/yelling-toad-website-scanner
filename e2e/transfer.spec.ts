import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { countOf, crawlThroughIpc, crawlsDir, dataAction, expect, expectText, invokeIn, stubDialogs, test, type Backend } from "./app";

// Crawls are not part of an export or an import (their database files are not in a bundle); reset still removes them.
for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("export, reset and import round-trip settings and leave crawls out", async ({ launch, profile, site }) => {
      test.setTimeout(120_000);
      const { app, page } = await launch("yelling-toad://settings");
      const file = join(profile, "export.json");
      await stubDialogs(app, { save: file, open: file });
      const id = await crawlThroughIpc(page, `${site.url}/`);
      const dbFile = join(crawlsDir(profile), `${id}.db`);
      expect(existsSync(dbFile)).toBe(true);
      await invokeIn(page, "settings:set", { mode: "light", accent: "#aa3300" });

      await dataAction(page, "Export data");
      await expectText(page, "data exported");
      expect(existsSync(file)).toBe(true);
      const bundle = JSON.parse(readFileSync(file, "utf8")) as { version: number; collections: Record<string, unknown>; settings: unknown };
      expect(bundle.version).toBe(1);
      expect(Object.keys(bundle.collections)).not.toContain("crawls");
      expect(bundle.settings).toBeTruthy();

      await dataAction(page, "Reset all data", "Reset all data");
      await expectText(page, "data reset");
      expect(await countOf(page, "crawls")).toBe(0);
      expect(existsSync(dbFile)).toBe(false);
      expect(await invokeIn<{ accent: string | null }>(page, "settings:get")).toMatchObject({ accent: null });

      await dataAction(page, "Import data", "Choose file");
      await expectText(page, "data imported");
      expect(await invokeIn<{ mode: string; accent: string }>(page, "settings:get")).toMatchObject({ mode: "light", accent: "#aa3300" });
      expect(await countOf(page, "crawls")).toBe(0);
    });

    test("the page cannot create or remove crawl records, only rename them", async ({ launch, site }) => {
      test.setTimeout(120_000);
      const { page } = await launch("yelling-toad://settings");
      const id = await crawlThroughIpc(page, `${site.url}/`);
      await expect(invokeIn(page, "data:create", "crawls", { name: "x", startUrl: "https://x.test/", mode: "raw", status: "done" })).rejects.toThrow();
      await expect(invokeIn(page, "data:remove", "crawls", id)).rejects.toThrow();
      await expect(invokeIn(page, "data:update", "crawls", id, { status: "failed" })).rejects.toThrow();
      await invokeIn(page, "data:update", "crawls", id, { name: "Renamed" });
      const list = await invokeIn<{ id: string; name: string; status: string }[]>(page, "data:list", "crawls");
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id, name: "Renamed", status: "done" });
    });
  });
}
