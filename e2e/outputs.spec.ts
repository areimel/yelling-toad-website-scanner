import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, invokeIn, test, type Backend } from "./app";

interface CrawlRecord { id: string; status: string }

// A crawl makes its sitemap and report by itself; the Reports sheet lists them, reads them and deletes them (both storage backends).
for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("a crawl makes a sitemap and a report that the Reports sheet reads and deletes", async ({ launch, relaunch, profile, site }) => {
      test.setTimeout(240_000);
      // The seeded settings.json gets the output settings on before the app starts.
      const settingsFile = join(profile, "settings.json");
      const settings = JSON.parse(readFileSync(settingsFile, "utf8")) as { values: Record<string, unknown> };
      Object.assign(settings.values, { outputReportMd: true, outputReportPdf: true, outputSitemap: true, outputSitemapFormats: "xml, md", outputSitemapAll: false });
      writeFileSync(settingsFile, JSON.stringify(settings) + "\n");

      // Crawl from Home through the start form.
      let { page } = await launch();
      await page.getByRole("textbox", { name: "Web address" }).fill(`${site.url}/`);
      await page.getByRole("button", { name: "Start crawl" }).click();
      await expect.poll(async () => {
        const list = await invokeIn<CrawlRecord[]>(page, "data:list", "crawls");
        return list[0]?.status;
      }, { timeout: 60_000 }).toBe("done");
      const id = (await invokeIn<CrawlRecord[]>(page, "data:list", "crawls"))[0]!.id;

      // The files appear in the outputs folder (the PDF takes a few seconds to print).
      const dir = join(profile, "outputs", id);
      for (const name of ["sitemap.xml", "sitemap.md", "report.md", "report.pdf"]) {
        await expect.poll(() => existsSync(join(dir, name)), { timeout: 90_000, message: `${name} exists` }).toBe(true);
      }
      expect(readFileSync(join(dir, "report.pdf")).subarray(0, 5).toString("latin1")).toBe("%PDF-");
      expect(readFileSync(join(dir, "sitemap.xml"), "utf8")).toContain("/about");

      // Open the Reports sheet: both entries, none still being made.
      ({ page } = await relaunch("yelling-toad://open/reports"));
      const list = page.getByRole("navigation", { name: "Outputs" });
      const report = list.locator(".reports-entry").filter({ hasText: "Report" });
      const sitemap = list.locator(".reports-entry").filter({ hasText: "Sitemap" });
      await expect(report).toHaveCount(1, { timeout: 30_000 });
      await expect(sitemap).toHaveCount(1);
      await expect(list.getByText("Being made")).toHaveCount(0);
      await expect(list.getByText("Failed")).toHaveCount(0);

      // The sitemap's tree shows the about page.
      await sitemap.click();
      const tree = page.getByRole("tree", { name: "Sitemap tree" });
      await expect(tree.getByRole("treeitem").filter({ hasText: /^about\b/ }).first()).toBeVisible({ timeout: 30_000 });

      // The report shows its sections.
      await report.click();
      await expect(page.getByRole("heading", { name: "Summary" })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("heading", { name: "Issues" })).toBeVisible();

      // Delete the report (confirm): the entry and its files go, the sitemap stays.
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
      await expect(report).toHaveCount(0, { timeout: 15_000 });
      await expect.poll(() => existsSync(join(dir, "report.md")) || existsSync(join(dir, "report.pdf"))).toBe(false);
      expect(existsSync(join(dir, "sitemap.xml"))).toBe(true);

      // Delete the sitemap: nothing is left of it.
      await sitemap.click();
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
      await expect(sitemap).toHaveCount(0, { timeout: 15_000 });
      await expect.poll(() => (existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith("sitemap")) : [])).toEqual([]);
    });
  });
}
