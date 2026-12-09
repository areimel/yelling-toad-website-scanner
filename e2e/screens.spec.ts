import { DEMOS, expect, expectNoErrorSheet, expectText, openApp, test } from "./app";

// Every screen opens on the real app without the shell's error sheet. The demos are gone, so DEMOS is empty
// until the crawler's screens exist; the loop then covers them.
test("home lists the sheets", async ({ launch }) => {
  const { page } = await launch();
  await expect(page.getByRole("list", { name: "Sheet index" })).toBeVisible();
  for (const name of DEMOS) await expect(page.locator(".sheet-name", { hasText: new RegExp(`^${name}$`) })).toBeVisible();
  await expectNoErrorSheet(page);
});

for (const name of DEMOS) {
  test(`${name} opens without an error sheet`, async ({ launch }) => {
    const { page } = await launch();
    await openApp(page, name.toLowerCase());
    await expect(page.locator(".app-root").first()).toBeVisible();
    await expectNoErrorSheet(page);
  });
}

test("Settings opens from a deep link", async ({ launch }) => {
  const { page } = await launch("yelling-toad://settings");
  await expectText(page, "Appearance", "Export data", "Reset all data");
  await expectNoErrorSheet(page);
});

test.describe("light mode seed", () => {
  test.use({ seed: "light" });

  test("the page follows the seeded mode", async ({ launch }) => {
    const { page } = await launch();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
    await expectNoErrorSheet(page);
  });
});
