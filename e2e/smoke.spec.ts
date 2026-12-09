import { DEMOS, expect, expectText, openApp, test } from "./app";

// Smoke test: the real app starts on a seeded profile, shows the sheet index and opens a deep link.
test("home lists every demo", async ({ launch }) => {
  const { page } = await launch();
  await expect(page.getByRole("list", { name: "Sheet index" })).toBeVisible();
  for (const name of DEMOS) await expect(page.locator(".sheet-name", { hasText: new RegExp(`^${name}$`) })).toBeVisible();
});

test("a deep link opens Notes with the seeded notes", async ({ launch }) => {
  const { page } = await launch("app-template://open/notes");
  await expectText(page, "Shopping list", "Meeting notes");
});

test("openApp goes from home to a demo", async ({ launch }) => {
  const { page } = await launch();
  await openApp(page, "tasks");
  await expectText(page, "Review the pull request");
});
