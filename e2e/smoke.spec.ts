import { expect, expectNoErrorSheet, test, type Backend } from "./app";

// The real app starts and its main screens open, on both storage backends.
for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("opens on Crawls with the empty state, and New crawl opens the crawler", async ({ launch }) => {
      const { page } = await launch();
      await expect(page.getByText("Crawl a website", { exact: true })).toBeVisible();
      await expectNoErrorSheet(page);
      await page.getByRole("button", { name: "New crawl" }).click();
      await expect(page.getByRole("textbox", { name: "Web address" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Start crawl" })).toBeVisible();
      await expectNoErrorSheet(page);
    });

    test("the Settings deep link shows the Crawling section", async ({ launch }) => {
      const { page } = await launch("yelling-toad://settings");
      await expect(page.getByRole("heading", { name: "Crawling" })).toBeVisible();
      await expect(page.getByText("Respect robots.txt", { exact: true }).first()).toBeVisible();
      await expectNoErrorSheet(page);
    });

    test("the sheet index lists Crawls and Crawler", async ({ launch }) => {
      const { page } = await launch("yelling-toad://home");
      const index = page.getByRole("list", { name: "Sheet index" });
      await expect(index).toBeVisible();
      await expect(index.getByText("Crawls", { exact: true })).toBeVisible();
      await expect(index.getByText("Crawler", { exact: true })).toBeVisible();
      await expectNoErrorSheet(page);
    });
  });
}

test.describe("light mode seed", () => {
  test.use({ seed: "light" });

  test("the page follows the seeded mode", async ({ launch }) => {
    const { page } = await launch();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
    await expectNoErrorSheet(page);
  });
});
