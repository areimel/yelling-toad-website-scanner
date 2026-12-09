import { countOf, expect, invokeIn, test, type Backend } from "./app";

const CRAWL = { name: "E2E persisted crawl", startUrl: "https://example.com/", mode: "raw", status: "done", urlCount: 4, issueCount: 1, startedAt: 1, finishedAt: 2 };

// What the owner changes survives a relaunch, on both storage backends.
for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("a crawl record and settings survive a relaunch", async ({ launch, relaunch }) => {
      let { page } = await launch("yelling-toad://settings");
      await invokeIn(page, "data:create", "crawls", CRAWL);

      // A setting, through the same IPC the Settings sheet uses.
      await invokeIn(page, "settings:set", { mode: "light", accent: "#aa3300" });
      await expect(page.locator("html")).toHaveAttribute("data-mode", "light");

      ({ page } = await relaunch("yelling-toad://settings"));
      expect(await countOf(page, "crawls")).toBe(1);
      expect((await invokeIn<{ name: string }[]>(page, "data:list", "crawls"))[0].name).toBe(CRAWL.name);
      await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
      expect(await invokeIn<{ mode: string; accent: string }>(page, "settings:get")).toMatchObject({ mode: "light", accent: "#aa3300" });
    });
  });
}
