import { countOf, expect, expectText, invokeIn, openApp, test, type Backend } from "./app";

const NOTE_TITLE = "E2E persisted note";
const NOTE_BODY = "Written by the end-to-end test.";
const TASK = "E2E persisted task";

// What the owner changes survives a relaunch, on both storage backends.
for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("notes, tasks and settings survive a relaunch", async ({ launch, relaunch }) => {
      let { page } = await launch("app-template://open/notes");
      await expectText(page, "Shopping list");

      // A note, through the editor.
      await page.locator(".notes-new").getByRole("button", { name: "New note" }).click();
      await page.getByLabel("Title", { exact: true }).fill(NOTE_TITLE);
      await page.getByLabel("Note", { exact: true }).fill(NOTE_BODY);
      await expect.poll(async () => (await invokeIn<{ title: string; body: string }[]>(page, "data:list", "notes"))
        .some((n) => n.title === NOTE_TITLE && n.body === NOTE_BODY)).toBe(true);

      // A task, finished.
      await openApp(page, "tasks");
      await page.getByLabel("New task").fill(TASK);
      await page.getByRole("button", { name: "Add task" }).click();
      const done = page.getByRole("checkbox", { name: `Done: ${TASK}` });
      await expect(done).toBeVisible();
      await done.check({ force: true });
      await expect(done).toBeChecked();

      // A setting, through the same IPC the Settings sheet uses.
      await invokeIn(page, "settings:set", { mode: "light", accent: "#aa3300" });
      await expect(page.locator("html")).toHaveAttribute("data-mode", "light");

      ({ page } = await relaunch("app-template://open/notes"));
      await expectText(page, NOTE_TITLE, "Shopping list");
      expect(await countOf(page, "notes")).toBe(6);
      await openApp(page, "tasks");
      await expect(page.getByRole("checkbox", { name: `Done: ${TASK}` })).toBeChecked();
      expect(await countOf(page, "tasks")).toBe(7);
      await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
      expect(await invokeIn<{ mode: string; accent: string }>(page, "settings:get")).toMatchObject({ mode: "light", accent: "#aa3300" });
    });
  });
}
