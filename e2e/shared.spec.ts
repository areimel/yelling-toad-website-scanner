import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLI_CRAWL_RUNNING } from "../electron/features/crawl/crawlManagerCore";
import { crawlRow, expect, invokeIn, test } from "./app";

// The app shares its data folder with the command line tool (docs/superpowers/specs/2026-12-09-cli-design.md).
test.use({ backend: "json" });

const ID = "0123456789abcdef";

function record(status: string, urlCount: number): Record<string, unknown> {
  return {
    id: ID, name: "cli-made.test", startUrl: "https://cli-made.test/", mode: "raw", status, urlCount, issueCount: 0,
    startedAt: 1_700_000_000_000, finishedAt: status === "done" ? 1_700_000_100_000 : null, createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000,
  };
}
const writeList = (profile: string, status: string, urlCount: number): void =>
  writeFileSync(join(profile, "crawls.json"), JSON.stringify({ version: 1, items: [record(status, urlCount)] }));

test("a live command line crawl is left alone, refuses the app's crawl actions, and its list changes show up", async ({ launch, profile, site }) => {
  test.setTimeout(90_000);
  // The Playwright process stands in for the CLI: a live pid that is not the app.
  writeFileSync(join(profile, "crawl.lock"), JSON.stringify({ pid: process.pid, owner: "cli", crawlId: ID, at: Date.now() }));
  writeList(profile, "running", 3);

  const { page } = await launch("yelling-toad://open/crawls");
  // Not turned into "interrupted" by the startup reconcile.
  const listed = await invokeIn<{ id: string; status: string }[]>(page, "data:list", "crawls");
  expect(listed.find((c) => c.id === ID)?.status).toBe("running");
  await expect(crawlRow(page, "cli-made.test")).toContainText("Running");

  // Start, resume, delete and rename are refused with the plain message, before anything is created.
  await expect(invokeIn(page, "crawl:start", { url: `${site.url}/`, mode: "raw" })).rejects.toThrow(CLI_CRAWL_RUNNING);
  await expect(invokeIn(page, "crawl:delete", ID)).rejects.toThrow(CLI_CRAWL_RUNNING);
  await expect(invokeIn(page, "data:update", "crawls", ID, { name: "mine" })).rejects.toThrow(CLI_CRAWL_RUNNING);
  expect(await invokeIn<unknown[]>(page, "data:list", "crawls")).toHaveLength(1);

  // The tool patches the record while it runs: the list follows without a relaunch.
  writeList(profile, "running", 42);
  await expect(crawlRow(page, "cli-made.test")).toContainText("42", { timeout: 10_000 });

  // The tool ends: its lock goes and the record reads done.
  writeList(profile, "done", 57);
  rmSync(join(profile, "crawl.lock"));
  await expect(crawlRow(page, "cli-made.test")).toContainText("Done", { timeout: 10_000 });
  await expect(crawlRow(page, "cli-made.test")).toContainText("57");

  // With the lock gone the app's own actions work again.
  await invokeIn(page, "data:update", "crawls", ID, { name: "renamed" });
  await expect(crawlRow(page, "renamed")).toHaveCount(1);
});

test("the app holds app.lock while it runs and releases it on quit", async ({ launch, profile }) => {
  const { app } = await launch("yelling-toad://open/crawls");
  const path = join(profile, "app.lock");
  await expect.poll(() => existsSync(path)).toBe(true);
  const lock = JSON.parse(readFileSync(path, "utf8")) as { pid: number; owner: string };
  expect(lock).toMatchObject({ pid: app.process().pid, owner: "app" });
  await app.close();
  await expect.poll(() => existsSync(path), { timeout: 10_000 }).toBe(false);
});

test("a command line crawl killed hard while the app is open turns Interrupted and can be resumed", async ({ launch, profile }) => {
  test.setTimeout(60_000);
  // A real child process stands in for the CLI so its pid can really die.
  const child = spawn(process.execPath, ["-e", "setTimeout(()=>{}, 1e9)"], { stdio: "ignore" });
  try {
    expect(child.pid).toBeGreaterThan(0);
    writeFileSync(join(profile, "crawl.lock"), JSON.stringify({ pid: child.pid, owner: "cli", crawlId: ID, at: Date.now() }));
    writeList(profile, "running", 5);

    const { page } = await launch("yelling-toad://open/crawls");
    await expect(crawlRow(page, "cli-made.test")).toContainText("Running");
    await expect(crawlRow(page, "cli-made.test").getByRole("button", { name: "Resume" })).toHaveCount(0);

    child.kill("SIGKILL");                    // no chance to write its final status or remove its lock
    await expect(crawlRow(page, "cli-made.test")).toContainText("Interrupted", { timeout: 15_000 });
    await expect(crawlRow(page, "cli-made.test").getByRole("button", { name: "Resume" })).toBeVisible();
  } finally {
    child.kill("SIGKILL");
  }
});
