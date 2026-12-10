import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, gridRow, startCrawl, stubDialogs, test, waitStatus } from "./app";

// One full crawl of the local test site through the real UI, then the table, the Issues panel, the detail pane and CSV export.
test("crawl the test site and read the results", async ({ launch, profile, site }) => {
  test.setTimeout(120_000);
  const { app, page } = await launch("yelling-toad://open/crawler");
  const csv = join(profile, "internal.csv");
  await stubDialogs(app, { save: csv });

  await startCrawl(page, `${site.url}/`);
  await waitStatus(page, "Done");

  // The Internal tab counts the pages and the grid lists them (addresses on the start site show as paths).
  const tabs = page.getByRole("tablist", { name: "Views" });
  await expect(tabs.getByRole("tab", { name: /^Internal\s*\d+/ })).toBeVisible();
  const internal = Number(/(\d+)/.exec((await tabs.getByRole("tab", { name: /^Internal/ }).innerText()).replace(/,/g, ""))?.[1]);
  expect(internal).toBeGreaterThan(30);
  await expect(gridRow(page, "/about")).toBeVisible();

  // Response codes, Client error filter: the 404 page.
  await tabs.getByRole("tab", { name: /^Response codes/ }).click();
  await page.getByRole("button", { name: "Filter rows" }).click();
  await page.getByRole("option", { name: /^Client error \(4xx\)/ }).click();
  await expect(gridRow(page, "/gone")).toBeVisible();

  // An issue switches the table to the view that shows it.
  await page.getByRole("button", { name: /^Title missing/ }).click();
  await expect(tabs.getByRole("tab", { name: /^Page titles/ })).toHaveAttribute("aria-selected", "true");
  await expect(gridRow(page, "/no-title")).toBeVisible();

  // Selecting the row fills the detail pane.
  await gridRow(page, "/no-title").click();
  const detail = page.getByRole("region", { name: "URL details" });
  await expect(detail.getByText(`${site.url}/no-title`).first()).toBeVisible();
  await detail.getByRole("tab", { name: /^Inlinks/ }).click();
  await expect(detail.getByRole("grid", { name: "Inlinks" }).getByRole("row").filter({ hasText: "/" }).first()).toBeVisible();
  await expect(detail.getByRole("grid", { name: "Inlinks" })).toContainText(`${site.url}/`);

  // Search narrows the Internal table.
  await tabs.getByRole("tab", { name: /^Internal/ }).click();
  const grid = page.getByRole("grid", { name: "Crawled URLs" });
  const rowCount = async () => Number(await grid.getAttribute("aria-rowcount"));
  await expect.poll(rowCount).toBeGreaterThan(30);
  const rowsBefore = await rowCount();
  await page.getByRole("searchbox", { name: "Search this table" }).fill("about");
  await expect.poll(rowCount).toBeLessThan(rowsBefore);
  await expect.poll(rowCount).toBeGreaterThan(2);
  await expect(gridRow(page, "/about-copy")).toBeVisible();

  // Export CSV (save dialog stubbed): BOM, header, one line per row of the narrowed table.
  const dataRows = (await rowCount()) - 1;
  expect(dataRows).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Export CSV" }).click();
  await expect(page.getByText(/^Exported \d+ rows?$/)).toBeVisible();
  const text = readFileSync(csv, "utf8");
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).split(/\r?\n/).filter(Boolean);
  expect(lines[0]).toMatch(/Address/i);
  expect(lines.length - 1).toBe(dataRows);
  expect(lines.slice(1).every((l) => l.includes("about"))).toBe(true);
});

// Images is off by default; ticking it before the start makes the crawl fetch the image files, so /big.png is listed.
test("a crawl with Images ticked fetches and lists the images", async ({ launch, site }) => {
  test.setTimeout(120_000);
  const { page } = await launch("yelling-toad://open/crawler");

  const images = page.getByRole("checkbox", { name: "Images", exact: true });
  await images.check({ force: true });   // the drawn box covers the input; a click on it still toggles
  await expect(images).toBeChecked();

  await startCrawl(page, `${site.url}/`);
  await waitStatus(page, "Done");

  const tabs = page.getByRole("tablist", { name: "Views" });
  await tabs.getByRole("tab", { name: /^Images/ }).click();
  await expect(tabs.getByRole("tab", { name: /^Images/ })).toHaveAttribute("aria-selected", "true");
  await expect(gridRow(page, "/big.png")).toBeVisible();
  await expect(gridRow(page, "/big.png")).toContainText("200");   // fetched, not only found
});
