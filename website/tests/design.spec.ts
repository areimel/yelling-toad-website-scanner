import { expect, test } from "@playwright/test";
import { home, navigation, themeToggleName } from "./helpers.ts";

test("theme toggle switches data-theme and persists across reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("./");
  const html = page.locator("html");
  const toggle = page.getByRole("button", { name: themeToggleName });
  await expect(toggle).toHaveAccessibleName(/dark/);
  await toggle.click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveAccessibleName(/light/);
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.goto("docs/");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: themeToggleName }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("dark colour scheme changes the page background", async ({ page }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("./");
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await background();
  expect(dark).not.toBe(light);
});

test.describe("title block", () => {
  navigation.forEach((route, index) => {
    test(`${route.label} shows its sheet number`, async ({ page }) => {
      await page.goto(route.path || "./");
      const footer = page.locator("footer");
      await expect(footer.locator("dt", { hasText: /^Sheet$/ })).toHaveCount(1);
      await expect(footer.getByText(`${index + 1} of ${navigation.length}`, { exact: true })).toBeVisible();
    });
  });

  test("the 404 page has no sheet cell", async ({ page }) => {
    await page.goto("not-a-page/");
    await expect(page.locator("footer dt", { hasText: /^Sheet$/ })).toHaveCount(0);
  });
});

test("the hero replicas are labelled images with nothing focusable inside", async ({ page }) => {
  await page.goto("./");
  const replicas = page.locator('.app-replica[role="img"]');
  expect(await replicas.count()).toBeGreaterThanOrEqual(2);
  for (const replica of await replicas.all()) {
    expect(((await replica.getAttribute("aria-label")) ?? "").trim().length).toBeGreaterThan(0);
    await expect(replica).not.toHaveAccessibleName("");
    const focusable = replica.locator('a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable]');
    await expect(focusable).toHaveCount(0);
  }
});

test("the comparison table has one row per entry in the copy", async ({ page }) => {
  await page.goto("./");
  const rows = page.locator("table.compare tbody tr");
  await expect(rows).toHaveCount(home.compare.rows.length);
  for (const [i, row] of home.compare.rows.entries()) {
    await expect(rows.nth(i).locator("th")).toHaveText(row.feature);
  }
});

test("no text is transformed to upper case", async ({ page }) => {
  for (const route of navigation) {
    await page.goto(route.path || "./");
    const offenders = await page.evaluate(() =>
      [...document.querySelectorAll("header *, main *, footer *")]
        .filter((el) => getComputedStyle(el).textTransform === "uppercase")
        .map((el) => el.tagName.toLowerCase() + (el.className ? `.${el.className}` : "")),
    );
    expect(offenders, route.label).toEqual([]);
  }
});
