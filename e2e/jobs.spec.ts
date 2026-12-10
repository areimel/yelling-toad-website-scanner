import type { Page } from "@playwright/test";
import { expect, expectText, invokeIn, startCrawl, test, waitStatus, type Backend } from "./app";

interface CrawlRecord { id: string; name: string; startUrl: string; status: string; startedAt: number }
interface JobRecord { id: string; startUrl: string }

const crawlsOf = (page: Page) => invokeIn<CrawlRecord[]>(page, "data:list", "crawls");
const jobsOf = (page: Page) => invokeIn<JobRecord[]>(page, "data:list", "jobs");
const jobList = (page: Page) => page.getByRole("list", { name: "Waiting jobs, in run order" });

/** On Home (the crawler sheet shows no form while a crawl runs), types an address into the start form and presses its
 *  button, which reads "Add to queue" while a crawl runs. */
async function queueFromForm(page: Page, address: string): Promise<void> {
  if (!(await page.getByRole("button", { name: "Add to queue" }).isVisible())) await page.getByRole("button", { name: /^Go to home/ }).click();
  await page.getByRole("textbox", { name: "Web address" }).fill(address);
  await page.getByRole("button", { name: "Add to queue" }).click();
}

// The job queue and scheduled crawls, on both storage backends.
for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("jobs run in the order they were queued", async ({ launch, longSite }) => {
      test.setTimeout(120_000);
      const { page } = await launch("yelling-toad://open/crawler");
      const first = `${longSite.url}/`;
      const second = `${longSite.url}/about`;
      const third = `${longSite.external}/`;
      await startCrawl(page, first);
      await waitStatus(page, "Running");

      await queueFromForm(page, second);
      await expect.poll(async () => (await jobsOf(page)).length).toBe(1);
      await queueFromForm(page, third);
      await expect.poll(async () => (await jobsOf(page)).map((j) => j.startUrl)).toEqual([second, third]);

      await expectText(page, "up next");
      await page.getByRole("button", { name: "Open queue" }).last().click();
      const rows = jobList(page).getByRole("listitem");
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0)).toContainText(second);
      await expect(rows.nth(0)).toContainText("1");
      await expect(rows.nth(1)).toContainText(third);
      await expect(rows.nth(1)).toContainText("2");

      await expect.poll(async () => (await jobsOf(page)).length, { timeout: 90_000 }).toBe(0);
      await expect.poll(async () => {
        const all = await crawlsOf(page);
        return all.length === 3 && all.every((c) => c.status === "done");
      }, { timeout: 90_000 }).toBe(true);
      const byStart = (await crawlsOf(page)).sort((a, b) => a.startedAt - b.startedAt).map((c) => c.startUrl);
      expect(byStart).toEqual([first, second, third]);
    });

    test("pausing a crawl holds the queue until it is continued", async ({ launch, longSite }) => {
      test.setTimeout(120_000);
      const { page } = await launch("yelling-toad://open/crawler");
      await startCrawl(page, `${longSite.url}/`);
      await waitStatus(page, "Running");
      await queueFromForm(page, `${longSite.url}/about`);
      await expect.poll(async () => (await jobsOf(page)).length).toBe(1);

      await page.getByRole("button", { name: "Open", exact: true }).click();   // Home's running strip: back to the crawl
      await page.getByRole("button", { name: "Pause" }).click();
      await waitStatus(page, "Paused", 30_000);

      await page.getByRole("button", { name: /^Go to Jobs/ }).click();
      await expectText(page, "on hold because you paused a crawl");
      await page.waitForTimeout(4000);
      expect(await jobsOf(page)).toHaveLength(1);
      expect(await crawlsOf(page)).toHaveLength(1);

      await page.getByRole("button", { name: "Continue queue" }).click();
      await expect.poll(async () => (await jobsOf(page)).length).toBe(0);
      await expect.poll(async () => (await crawlsOf(page)).length).toBe(2);
    });

    test("jobs left from the last run are held at launch", async ({ launch, relaunch, longSite }) => {
      test.setTimeout(120_000);
      let { page } = await launch("yelling-toad://open/crawler");
      await startCrawl(page, `${longSite.url}/`);
      await waitStatus(page, "Running");
      await queueFromForm(page, `${longSite.url}/about`);
      await expect.poll(async () => (await jobsOf(page)).length).toBe(1);

      ({ page } = await relaunch("yelling-toad://open/jobs"));
      await expectText(page, "were waiting when the app last closed");
      await expect(page.getByRole("button", { name: "Continue queue" })).toBeVisible();
      await expect(jobList(page).getByRole("listitem")).toHaveCount(1);
      await page.waitForTimeout(4000);
      expect(await jobsOf(page)).toHaveLength(1);
      expect(await crawlsOf(page)).toHaveLength(1);
    });

    test("a weekly schedule shows its rule and Run now starts a crawl", async ({ launch, site }) => {
      test.setTimeout(120_000);
      const { page } = await launch("yelling-toad://open/jobs");
      await page.getByRole("tab", { name: /^Schedules/ }).click();
      await page.getByRole("button", { name: "New schedule" }).first().click();
      const dialog = page.getByRole("dialog", { name: "New schedule" });
      await dialog.getByRole("textbox", { name: "Address" }).fill(`${site.url}/about`);
      await dialog.getByRole("button", { name: "Repeat" }).click();
      await page.getByRole("option", { name: "Weekly" }).click();
      await dialog.getByRole("button", { name: "Save schedule" }).click();
      await expect(dialog).toHaveCount(0);

      const list = page.getByRole("list", { name: "Schedules" });
      const row = list.getByRole("listitem").first();
      await expect(row).toContainText("Every week on");
      await expect(row).toContainText("Next:");

      expect(await crawlsOf(page)).toHaveLength(0);
      await row.getByRole("button", { name: /^Run .* now$/ }).click();
      await expect.poll(async () => (await crawlsOf(page)).map((c) => c.startUrl)).toEqual([`${site.url}/about`]);
      await expect.poll(async () => (await crawlsOf(page))[0]?.status, { timeout: 45_000 }).toBe("done");
    });
  });
}
