import { existsSync } from "node:fs";
import { join } from "node:path";
import { crawlRow, crawlThroughIpc, crawlsDir, expect, gridRow, invokeIn, test, waitStatus, type Backend } from "./app";

interface CrawlRecord { id: string; name: string; status: string; urlCount: number }

// A crawl, its name and its deletion survive relaunches, on both storage backends.
for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("a crawl is listed after a relaunch, opens, renames and deletes", async ({ launch, relaunch, profile, site }) => {
      test.setTimeout(120_000);
      let { page } = await launch("yelling-toad://open/crawls");
      const id = await crawlThroughIpc(page, `${site.url}/`);
      const before = (await invokeIn<CrawlRecord[]>(page, "data:list", "crawls")).find((c) => c.id === id);
      expect(before).toMatchObject({ status: "done" });
      expect(before!.urlCount).toBeGreaterThan(30);
      const dbFile = join(crawlsDir(profile), `${id}.db`);
      expect(existsSync(dbFile)).toBe(true);

      // Relaunch: listed as Done with its count.
      ({ page } = await relaunch("yelling-toad://open/crawls"));
      let row = crawlRow(page, "127.0.0.1");
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Done");
      await expect(row).toContainText(before!.urlCount.toLocaleString());

      // Open it: the rows load.
      await row.getByRole("button", { name: /^127\.0\.0\.1/ }).click();
      await waitStatus(page, "Done");
      await expect(gridRow(page, "/about")).toBeVisible();

      // Rename it; the name survives another relaunch.
      ({ page } = await relaunch("yelling-toad://open/crawls"));
      row = crawlRow(page, "127.0.0.1");
      await row.getByRole("button", { name: "Rename" }).click();
      const dialog = page.getByRole("dialog", { name: "Rename crawl" });
      await dialog.getByRole("textbox", { name: "Name" }).fill("Fixture audit");
      await dialog.getByRole("button", { name: "Save name" }).click();
      await expect(crawlRow(page, "Fixture audit")).toHaveCount(1);
      ({ page } = await relaunch("yelling-toad://open/crawls"));
      await expect(crawlRow(page, "Fixture audit")).toHaveCount(1);

      // Delete it (confirm dialog): the row and the crawl's database are gone.
      await crawlRow(page, "Fixture audit").getByRole("button", { name: "Delete" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete crawl" }).click();
      await expect(page.getByText("Crawl a website", { exact: true })).toBeVisible();
      await expect.poll(() => existsSync(dbFile)).toBe(false);
      expect(await invokeIn<unknown[]>(page, "data:list", "crawls")).toHaveLength(0);
    });
  });
}
