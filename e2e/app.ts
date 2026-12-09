import { _electron as electron, test as base, type ElectronApplication, type Page } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DISPLAY_NUM, PREFIX, displayEnv, dropLock, ensureDisplay, takeLock } from "../scripts/lib/display.mjs";
import { seedProfile } from "../scripts/lib/seed.mjs";

const ROOT = resolve(__dirname, "..");

export type SeedKind = "empty" | "seeded" | "light";
export type Backend = "json" | "sqlite";
export interface Running { app: ElectronApplication; page: Page }

interface Fixtures {
  seed: SeedKind;
  backend: Backend;
  profile: string;
  launch(link?: string): Promise<Running>;
  relaunch(link?: string): Promise<Running>;
}

/** Replaces the save and open dialogs in main: the real ones cannot be clicked in an unattended run. */
export async function stubDialogs(app: ElectronApplication, paths: { save?: string; open?: string }): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => (p.save ? { canceled: false, filePath: p.save } : { canceled: true, filePath: "" })) as typeof dialog.showSaveDialog;
    dialog.showOpenDialog = (async () => (p.open ? { canceled: false, filePaths: [p.open] } : { canceled: true, filePaths: [] })) as typeof dialog.showOpenDialog;
  }, paths);
}

export const test = base.extend<Fixtures, { display: void }>({
  // Windows only ever open on the nested Xephyr display, and one test run at a time holds it.
  display: [async ({}, use) => {
    await takeLock();   // before starting the display, so two cold starts cannot stop each other's server
    try {
      await ensureDisplay();
      await use();
    } finally { dropLock(); }
  }, { scope: "worker", auto: true }],

  seed: ["seeded", { option: true }],
  // Which store backend the app runs with (dev-only override APP_STORE_BACKEND, see electron/store/config.ts).
  backend: ["json", { option: true }],

  profile: async ({ seed }, use) => {
    const dir = mkdtempSync(join(tmpdir(), `${PREFIX}-e2e-`));
    if (seed !== "empty") seedProfile(dir, { light: seed === "light" });
    await use(dir);
    rmSync(dir, { recursive: true, force: true });
  },

  launch: async ({ profile, backend }, use) => {
    const held: { app: ElectronApplication | null } = { app: null };
    const start = async (link?: string): Promise<Running> => {
      await held.app?.close().catch(() => undefined);
      const env = { ...process.env, ...displayEnv(), APP_WINDOW_BOUNDS: "1280x800", APP_STORE_BACKEND: backend } as Record<string, string>;
      delete env.WAYLAND_DISPLAY;
      const app = await electron.launch({
        executablePath: require("electron") as string,
        args: ["--no-sandbox", "--ozone-platform=x11", `--user-data-dir=${profile}`, ROOT, ...(link ? [link] : [])],
        cwd: ROOT,
        env,
      });
      held.app = app;
      const page = await app.firstWindow();
      await page.waitForLoadState("domcontentloaded");
      return { app, page };
    };
    await use(start);
    await held.app?.close().catch(() => undefined);
  },

  relaunch: async ({ launch }, use) => {
    await use((link) => launch(link));
  },
});

export { expect } from "@playwright/test";

/** The page's visible text in one lower-case line: labels are upper-cased by CSS, so compare case-insensitively. */
export const bodyText = (page: Page): Promise<string> =>
  page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").toLowerCase());

/** Polls until the page text contains every fragment (case-insensitive). */
export async function expectText(page: Page, ...fragments: string[]): Promise<void> {
  const { expect } = await import("@playwright/test");
  for (const f of fragments) await expect.poll(() => bodyText(page), { message: `page text has "${f}"` }).toContain(f.toLowerCase());
}

export type Invoke = (channel: string, ...args: unknown[]) => Promise<unknown>;
/** Calls an IPC channel from the page, the way the app does. */
export const invokeIn = <T = unknown>(page: Page, channel: string, ...args: unknown[]): Promise<T> =>
  page.evaluate(([c, a]) => (window as unknown as { app: { invoke: Invoke } }).app.invoke(c as string, ...(a as unknown[])), [channel, args] as const) as Promise<T>;

/** Names of the demos, as shown on the sheet index (the registry names are the capitalised ids). */
export const DEMOS = ["Notes", "Tasks", "Editor", "Clipboard", "Timer", "System", "News", "Player"] as const;

/** Fails when the shell shows an error sheet ("This sheet stopped working") instead of the app. */
export async function expectNoErrorSheet(page: Page): Promise<void> {
  const { expect } = await import("@playwright/test");
  await expect(page.locator(".error-sheet")).toHaveCount(0);
}

/** In Settings > Data: clicks a button and, when `confirmLabel` is given, the button of the confirm dialog it opens. */
export async function dataAction(page: Page, button: string, confirmLabel?: string): Promise<void> {
  await page.getByRole("button", { name: button, exact: true }).click();
  if (confirmLabel) await page.getByRole("dialog").getByRole("button", { name: confirmLabel, exact: true }).click();
}

/** Number of records in a collection, read through the same IPC the page uses. */
export const countOf = async (page: Page, collection: string): Promise<number> =>
  ((await invokeIn<unknown[]>(page, "data:list", collection)) ?? []).length;

/** Opens a demo by its registry id ("notes"): goes home if needed, then clicks its sheet-index row. */
export async function openApp(page: Page, appId: string): Promise<void> {
  const name = appId.charAt(0).toUpperCase() + appId.slice(1);   // registry names are the capitalised ids
  const row = page.locator(".sheet-row").filter({ has: page.locator(".sheet-name", { hasText: new RegExp(`^${name}$`) }) });
  if (!(await row.isVisible())) await page.getByRole("button", { name: /^Go to home/i }).click();
  await row.click();
}
