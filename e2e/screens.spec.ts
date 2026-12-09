import { DEMOS, bodyText, expect, expectNoErrorSheet, expectText, openApp, test } from "./app";

// Every screen opens on the real app without the shell's error sheet. Per-demo text comes from the seeded profile.
const SEEDED_TEXT: Record<string, string> = {
  Notes: "Shopping list",
  Tasks: "Review the pull request",
  Clipboard: "Email sign-off",
};

test("home lists the eight demos", async ({ launch }) => {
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
    const text = SEEDED_TEXT[name];
    if (text) await expectText(page, text);
    // News needs the network: whatever state it settles in (stories, offline, error), the sheet itself renders.
    if (name === "News") expect(await bodyText(page)).toContain("news");
  });
}

test("Settings opens from a deep link", async ({ launch }) => {
  const { page } = await launch("app-template://settings");
  await expectText(page, "Appearance", "Export data", "Reset all data");
  await expectNoErrorSheet(page);
});

test.describe("empty profile", () => {
  test.use({ seed: "empty" });

  test("Notes and Tasks show their empty states", async ({ launch }) => {
    const { page } = await launch("app-template://open/notes");
    await expectText(page, "Write your first note");
    await openApp(page, "tasks");
    await expect(page.getByLabel("New task")).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expectNoErrorSheet(page);
  });
});

test.describe("light mode seed", () => {
  test.use({ seed: "light" });

  test("the page follows the seeded mode", async ({ launch }) => {
    const { page } = await launch();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
    await expectNoErrorSheet(page);
  });
});
