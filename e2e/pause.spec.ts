import { crawlRow, crawlThroughIpc, expect, invokeIn, progress, startCrawl, test, waitStatus } from "./app";

interface Overview { views: Record<string, number> }

// Pause keeps the queue; the paused crawl is still there after a relaunch and resumes to the same result.
test("pause, relaunch, resume finishes with the same Internal count", async ({ launch, relaunch, site, slowSite }) => {
  test.setTimeout(150_000);
  let { page } = await launch("yelling-toad://open/crawler");

  // The reference: the same site crawled without interruption.
  const reference = await crawlThroughIpc(page, `${site.url}/`);
  const expected = (await invokeIn<Overview>(page, "crawl:overview", reference)).views.internal;
  expect(expected).toBeGreaterThan(30);
  await invokeIn(page, "crawl:delete", reference);

  // /slow holds the crawl open for 6 s, so it is still running when Pause is pressed.
  ({ page } = await relaunch("yelling-toad://open/crawler"));
  await startCrawl(page, `${slowSite.url}/`);
  await waitStatus(page, "Running");
  await page.getByRole("button", { name: "Pause" }).click();
  await waitStatus(page, "Paused", 30_000);

  ({ page } = await relaunch("yelling-toad://open/crawls"));
  const row = crawlRow(page, "127.0.0.1");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Paused");

  await row.getByRole("button", { name: "Resume" }).click();
  await waitStatus(page, "Done", 60_000);
  await expect(progress(page)).toBeVisible();
  const id = (await invokeIn<{ id: string }[]>(page, "data:list", "crawls"))[0].id;
  expect((await invokeIn<Overview>(page, "crawl:overview", id)).views.internal).toBe(expected);
});
