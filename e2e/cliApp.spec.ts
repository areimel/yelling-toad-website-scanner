import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { CLI_CRAWL_RUNNING } from "../electron/features/crawl/crawlManagerCore";
import { crawlRow, crawlThroughIpc, expect, gridRow, invokeIn, startCrawl, test, waitStatus } from "./app";

// The real command line tool (plain Node) and the real app on one data folder (the profile).
test.use({ backend: "json" });

const CLI = join(resolve(__dirname, ".."), "dist-electron", "cli.js");

interface Result { code: number | null; stdout: string; stderr: string }
interface Running { child: ChildProcess; out(): string; done: Promise<Result> }
interface Listed { id: string; status: string; urlCount: number; startUrl: string }

function startCli(args: string[], dir: string, procs: ChildProcess[]): Running {
  const child = spawn("node", [CLI, ...args, "--data-dir", dir], { stdio: ["ignore", "pipe", "pipe"] });
  procs.push(child);
  let stdout = "";
  let stderr = "";
  child.stdout!.on("data", (d: Buffer) => { stdout += d.toString(); });
  child.stderr!.on("data", (d: Buffer) => { stderr += d.toString(); });
  const done = new Promise<Result>((res) => child.on("close", (code) => res({ code, stdout, stderr })));
  return { child, out: () => stdout, done };
}
const runCli = (args: string[], dir: string, procs: ChildProcess[]): Promise<Result> => startCli(args, dir, procs).done;
const list = async (dir: string, procs: ChildProcess[]): Promise<Listed[]> => {
  const r = await runCli(["list"], dir, procs);
  expect(r.code, r.stderr).toBe(0);
  return (JSON.parse(r.stdout) as { crawls: Listed[] }).crawls;
};

// Every spawned CLI process is killed after the test, whatever happened.
const procs: ChildProcess[] = [];
test.afterEach(() => { for (const p of procs.splice(0)) if (p.exitCode === null) p.kill("SIGKILL"); });

// A crawl that lasts long enough to launch the app inside it.
const SLOW = ["--concurrency", "1", "--delay", "400", "--no-external"];
const waitCliCrawling = async (r: Running): Promise<void> =>
  expect.poll(() => r.out(), { timeout: 30_000, message: "the CLI crawl is under way" }).toContain('"event":"progress"');

test("a crawl made by the command line tool appears in the app", async ({ launch, profile, site }) => {
  test.setTimeout(120_000);
  const made = await runCli(["crawl", `${site.url}/`], profile, procs);
  expect(made.code, made.stderr).toBe(0);
  const [rec] = await list(profile, procs);
  expect(rec).toMatchObject({ status: "done" });
  expect(rec.urlCount).toBeGreaterThan(30);

  const { page } = await launch("yelling-toad://open/crawls");
  const row = crawlRow(page, "127.0.0.1");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Done");
  await expect(row).toContainText(rec.urlCount.toLocaleString());
  await row.getByRole("button", { name: /^127\.0\.0\.1/ }).click();
  await waitStatus(page, "Done");
  await expect(gridRow(page, "/about")).toBeVisible();
});

test("the command line tool refuses to write while the app is open, and still reads", async ({ launch, profile, site }) => {
  test.setTimeout(120_000);
  const made = await runCli(["crawl", `${site.url}/`], profile, procs);
  expect(made.code, made.stderr).toBe(0);
  const [rec] = await list(profile, procs);

  await launch("yelling-toad://open/crawls");
  await expect.poll(() => existsSync(join(profile, "app.lock"))).toBe(true);

  const crawl = await runCli(["crawl", `${site.url}/`], profile, procs);
  expect(crawl.code).toBe(4);
  expect(crawl.stderr).toContain("APP_RUNNING");
  const del = await runCli(["delete", rec.id, "--yes"], profile, procs);
  expect(del.code).toBe(4);
  expect(del.stderr).toContain("APP_RUNNING");

  // Reading still works, and nothing was created or removed.
  const after = await list(profile, procs);
  expect(after.map((c) => c.id)).toEqual([rec.id]);
  const issues = await runCli(["issues", rec.id], profile, procs);
  expect(issues.code, issues.stderr).toBe(0);
  expect(JSON.parse(issues.stdout)).toMatchObject({ crawlId: rec.id, status: "done" });
  const rows = await runCli(["rows", rec.id, "--limit", "5"], profile, procs);
  expect(rows.code, rows.stderr).toBe(0);
  expect((JSON.parse(rows.stdout) as { rows: unknown[] }).rows.length).toBeGreaterThan(0);
  expect(existsSync(join(profile, "crawls", `${rec.id}.db`))).toBe(true);
});

test("the app follows a crawl the command line tool is running", async ({ launch, profile, site, slowSite }) => {
  test.setTimeout(150_000);
  const cli = startCli(["crawl", `${slowSite.url}/`, ...SLOW], profile, procs);
  await waitCliCrawling(cli);

  const { page } = await launch("yelling-toad://open/crawls");
  const row = crawlRow(page, "127.0.0.1");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Running");
  const id = (await invokeIn<Listed[]>(page, "data:list", "crawls"))[0].id;
  expect((await invokeIn<Listed[]>(page, "data:list", "crawls")).find((c) => c.id === id)?.status).toBe("running");
  await expect(invokeIn(page, "crawl:start", { url: `${site.url}/`, mode: "raw" })).rejects.toThrow(CLI_CRAWL_RUNNING);
  expect(await invokeIn<unknown[]>(page, "data:list", "crawls")).toHaveLength(1);

  const result = await cli.done;
  expect(result.code, result.stderr).toBe(0);
  await expect(row).toContainText("Done", { timeout: 15_000 });

  // The app's own crawl works again.
  const second = await crawlThroughIpc(page, `${site.url}/`);
  const rec = (await invokeIn<Listed[]>(page, "data:list", "crawls")).find((c) => c.id === second);
  expect(rec).toMatchObject({ status: "done" });
});

test("a crawl paused in the command line tool resumes in the app", async ({ launch, profile, slowSite }) => {
  test.setTimeout(150_000);
  const cli = startCli(["crawl", `${slowSite.url}/`, ...SLOW], profile, procs);
  await waitCliCrawling(cli);
  cli.child.kill("SIGINT");
  const paused = await cli.done;
  expect(paused.code, paused.stderr).toBe(130);
  const [rec] = await list(profile, procs);
  expect(rec.status).toBe("paused");

  const { page } = await launch("yelling-toad://open/crawls");
  const row = crawlRow(page, "127.0.0.1");
  await expect(row).toContainText("Paused");
  await row.getByRole("button", { name: "Resume" }).click();
  await waitStatus(page, "Done", 90_000);
  expect((await invokeIn<Listed[]>(page, "data:list", "crawls")).find((c) => c.id === rec.id)?.status).toBe("done");
});

test("a crawl paused in the app resumes in the command line tool", async ({ launch, profile, slowSite }) => {
  test.setTimeout(150_000);
  const { app, page } = await launch("yelling-toad://open/crawler");
  await startCrawl(page, `${slowSite.url}/`);
  await waitStatus(page, "Running");
  await page.getByRole("button", { name: "Pause" }).click();
  await waitStatus(page, "Paused", 30_000);
  const id = (await invokeIn<Listed[]>(page, "data:list", "crawls"))[0].id;
  await app.close();
  await expect.poll(() => existsSync(join(profile, "app.lock")), { timeout: 15_000 }).toBe(false);

  const resumed = await runCli(["resume", id], profile, procs);
  expect(resumed.code, resumed.stderr).toBe(0);
  expect(resumed.stdout).toContain('"status":"done"');
  expect((await list(profile, procs)).find((c) => c.id === id)?.status).toBe("done");
});
