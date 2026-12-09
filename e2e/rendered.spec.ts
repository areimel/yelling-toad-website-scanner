import { expect, gridRow, test, waitStatus } from "./app";

// Rendered mode runs the page's scripts, so it finds /js-only (a link the page injects after load); raw mode does not.
test("raw mode does not find the link that a script adds", async ({ launch, site }) => {
  test.setTimeout(90_000);
  const { page } = await launch("yelling-toad://open/crawler");
  await page.getByRole("textbox", { name: "Web address" }).fill(`${site.url}/js-page`);
  await page.getByRole("button", { name: "Start crawl" }).click();
  await waitStatus(page, "Done");
  await expect(gridRow(page, "/js-page")).toBeVisible();
  await expect(gridRow(page, "/js-only")).toHaveCount(0);
});

test("rendered mode finds /js-only", async ({ launch, site }) => {
  test.setTimeout(90_000);
  const { page } = await launch("yelling-toad://open/crawler");
  await page.getByRole("textbox", { name: "Web address" }).fill(`${site.url}/js-page`);
  await page.getByRole("radio", { name: "Rendered" }).click();
  await page.getByRole("button", { name: "Start crawl" }).click();
  await waitStatus(page, "Done", 60_000);
  await expect(gridRow(page, "/js-only")).toBeVisible();
});
