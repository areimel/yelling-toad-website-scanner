import { expect, expectNoErrorSheet, expectText, test } from "./app";

// Smoke test: the real app starts, shows the home sheet and opens a deep link.
test("the app starts on the home sheet", async ({ launch }) => {
  const { page } = await launch();
  await expect(page.getByRole("list", { name: "Sheet index" })).toBeVisible();
  await expectNoErrorSheet(page);
});

test("a deep link opens Settings", async ({ launch }) => {
  const { page } = await launch("yelling-toad://settings");
  await expectText(page, "Appearance");
});
