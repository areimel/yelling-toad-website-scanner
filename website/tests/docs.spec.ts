import { expect, test } from "@playwright/test";
import { docs, docsRoutes, expectNoOverflow, generatedPage, ISSUES, product } from "./helpers.ts";

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test.describe(`docs at ${viewport.width}px`, () => {
    test.use({ viewport });
    for (const route of docsRoutes) {
      test(`${route} loads, has one h1, marks itself in the nav, and does not overflow`, async ({ page }) => {
        const response = await page.goto(route);
        expect(response?.status()).toBe(200);
        await expect(page).toHaveTitle(new RegExp(product.name));
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        const current = page.getByRole("navigation", { name: docs.navLabel }).locator('[aria-current="page"]');
        if (route === "docs/") {
          await expect(current).toHaveCount(0);
        } else {
          await expect(current).toHaveCount(1);
          expect(await current.getAttribute("href")).toMatch(new RegExp(`/${route}$`));
        }
        await expectNoOverflow(page);
      });
    }
  });
}

test("the issue checks page lists every check in the app", async ({ page }) => {
  await page.goto(`docs/${generatedPage.slug}/`);
  await expect(page.locator("main table tbody tr")).toHaveCount(ISSUES.length);
});
