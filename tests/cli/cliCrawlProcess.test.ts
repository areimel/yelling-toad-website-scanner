// `crawl` and `resume` as real processes: cli.js and crawlWorker.js built into one temp folder the way
// scripts/build-electron.mjs builds them, run with plain Node against the local fixture site.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startFixtureSite } from "../../scripts/lib/fixtureSite.mjs";
import { DONE_EXTERNAL, DONE_INTERNAL } from "../engine/engineHelpers";

type Site = Awaited<ReturnType<typeof startFixtureSite>>;
let site: Site;
let slow: Site;
let outdir: string;

beforeAll(async () => {
  site = await startFixtureSite({ slowMs: 50, bigBytes: 60_000 });
  slow = await startFixtureSite({ slowMs: 3000 });
  outdir = mkdtempSync(join(tmpdir(), "yt-cli-"));
  const shared = { outdir, bundle: true, platform: "node" as const, format: "cjs" as const, target: "node22", external: ["electron", "node:sqlite"], logLevel: "silent" as const, loader: { ".woff2": "base64" as const } };
  const version = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
  await Promise.all([
    build({ ...shared, entryPoints: { cli: "cli/main.ts" }, define: { __APP_VERSION__: JSON.stringify(version) } }),
    build({ ...shared, entryPoints: { crawlWorker: "electron/engine/worker.ts" } }),
  ]);
}, 60_000);
afterAll(async () => { await site.close(); await slow.close(); });

interface Result { code: number | null; stdout: string; stderr: string }
const profile = (): string => mkdtempSync(join(tmpdir(), "yt-cli-data-"));

function start(args: string[], env: Record<string, string> = {}) {
  const child = spawn("node", [join(outdir, "cli.js"), ...args], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d: Buffer) => { stdout += d.toString(); });
  child.stderr.on("data", (d: Buffer) => { stderr += d.toString(); });
  const done = new Promise<Result>((resolve) => child.on("close", (code) => resolve({ code, stdout, stderr })));
  return { child, done, out: () => stdout };
}
const cli = (args: string[], env?: Record<string, string>): Promise<Result> => start(args, env).done;
const events = (r: Result) => r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, any>);
const records = (dir: string) => (JSON.parse(readFileSync(join(dir, "crawls.json"), "utf8")) as { items: { id: string; status: string; urlCount: number }[] }).items;

describe("crawl process", () => {
  it("a full raw crawl: JSON events, the fixture's totals, record done, no lock left", async () => {
    const dir = profile();
    const r = await cli(["crawl", `${site.url}/`, "--data-dir", dir]);
    expect(r.code, r.stderr).toBe(0);
    const ev = events(r);
    expect(ev[0].event).toBe("started");
    const last = ev.at(-1)!;
    expect(last.event).toBe("finished");
    expect(last.status).toBe("done");
    expect(last.totals.internal).toBe(DONE_INTERNAL.length);
    expect(last.totals.external).toBe(DONE_EXTERNAL.length);
    const progress = ev.filter((e) => e.event === "progress");
    expect(progress.length).toBeGreaterThan(0);
    for (const p of progress) expect(p.percent).toBeGreaterThanOrEqual(0), expect(p.percent).toBeLessThanOrEqual(100);
    const recs = records(dir);
    expect(recs).toHaveLength(1);
    expect(recs[0].status).toBe("done");
    expect(existsSync(join(dir, "crawl.lock"))).toBe(false);
  }, 30_000);

  it("--sitemap and --report-md write outputs when the crawl ends: files, manifest, and an outputs event before finished", async () => {
    const dir = profile();
    const r = await cli(["crawl", `${site.url}/`, "--data-dir", dir, "--sitemap", "--sitemap-formats", "xml,json", "--report-md"]);
    expect(r.code).toBe(0);
    const ev = events(r);
    const names = ev.map((e) => e.event);
    expect(names.indexOf("outputs")).toBeGreaterThan(-1);
    expect(names.indexOf("outputs")).toBeLessThan(names.indexOf("finished"));
    const id = records(dir)[0]!.id;
    const out = join(dir, "outputs", id);
    expect(readdirSync(out).sort()).toEqual(["manifest.json", "report.md", "sitemap.json", "sitemap.xml"]);
    expect(readFileSync(join(out, "sitemap.xml"), "utf8")).toContain("<loc>");
    const outputs = ev.find((e) => e.event === "outputs")!;
    expect(outputs.entries.map((e: { id: string; state: string }) => [e.id, e.state])).toEqual([["report", "ready"], ["sitemap", "ready"]]);
    const listed = await cli(["outputs", id, "--data-dir", dir]);
    expect(JSON.parse(listed.stdout).entries).toHaveLength(2);
  });

  it("--max-urls 5 ends with fewer URLs", async () => {
    const r = await cli(["crawl", `${site.url}/`, "--max-urls", "5", "--data-dir", profile()]);
    expect(r.code, r.stderr).toBe(0);
    const last = events(r).at(-1)!;
    expect(last.totals.internal).toBeLessThan(DONE_INTERNAL.length);
  }, 30_000);

  it("SIGINT pauses (130, record paused) and resume finishes the crawl", async () => {
    const dir = profile();
    const p = start(["crawl", `${slow.url}/`, "--concurrency", "1", "--data-dir", dir]);
    await waitFor(() => p.out().includes('"status":"running"') && p.out().includes('"event":"progress"'));
    p.child.kill("SIGINT");
    const r = await p.done;
    expect(r.code, r.stderr).toBe(130);
    expect(events(r).at(-1)).toMatchObject({ event: "finished", status: "paused" });
    const [rec] = records(dir);
    expect(rec.status).toBe("paused");
    expect(existsSync(join(dir, "crawl.lock"))).toBe(false);

    const again = await cli(["resume", rec.id, "--data-dir", dir]);
    expect(again.code, again.stderr).toBe(0);
    const ev = events(again);
    expect(ev[0]).toMatchObject({ event: "started", resumed: true });
    expect(ev[0].config.concurrency).toBe(1);        // the saved settings, not the defaults
    expect(ev.at(-1)).toMatchObject({ event: "finished", status: "done" });
    expect(records(dir)[0].status).toBe("done");
  }, 60_000);

  it("stdout closed early (`| head -1`) pauses the crawl: exit 130, record paused, no lock, and resume finishes", async () => {
    const dir = profile();
    const p = start(["crawl", `${slow.url}/`, "--concurrency", "1", "--data-dir", dir]);
    await waitFor(() => p.out().includes("\n"));      // the first event line has arrived
    p.child.stdout!.destroy();                         // the reader goes away, as `head -1` does
    const r = await Promise.race([p.done, new Promise<never>((_, no) => setTimeout(() => no(new Error("the CLI did not exit after its stdout closed")), 30_000))]);
    expect(r.code, r.stderr).toBe(130);
    expect(r.stderr).not.toContain("EPIPE");
    const [rec] = records(dir);
    expect(rec.status).toBe("paused");
    expect(existsSync(join(dir, "crawl.lock"))).toBe(false);

    const again = await cli(["resume", rec.id, "--data-dir", dir]);
    expect(again.code, again.stderr).toBe(0);
    expect(events(again).at(-1)).toMatchObject({ event: "finished", status: "done" });
    expect(records(dir)[0].status).toBe("done");
  }, 90_000);

  it("stdout closed early on a command that only prints exits 0 quietly", async () => {
    const dir = profile();
    const p = start(["schema", "--data-dir", dir]);
    p.child.stdout!.destroy();
    const r = await p.done;
    expect(r.code).toBe(0);
    expect(r.stderr).toBe("");
  });

  it("two crawls started at once: exactly one runs (0), the other exits 4, and the list keeps one done record", async () => {
    for (let i = 0; i < 5; i++) {
      const dir = profile();
      const args = ["crawl", `${slow.url}/`, "--max-urls", "3", "--data-dir", dir];
      const a = start(args);
      const b = start(args);
      const [ra, rb] = await Promise.all([a.done, b.done]);
      const codes = [ra.code, rb.code].sort();
      expect(codes, `run ${i}: ${ra.stderr}${rb.stderr}`).toEqual([0, 4]);
      const loser = ra.code === 4 ? ra : rb;
      expect(loser.stderr).toContain("ALREADY_RUNNING");
      const recs = records(dir);
      expect(recs, `run ${i}`).toHaveLength(1);
      expect(recs[0].status).toBe("done");
      expect(existsSync(join(dir, "crawls", `${recs[0].id}.db`))).toBe(true);
      expect(existsSync(join(dir, "crawl.lock"))).toBe(false);
    }
  }, 120_000);

  it("a crawl killed with SIGKILL reads interrupted in list, and resume finishes it over the stale lock", async () => {
    const dir = profile();
    const p = start(["crawl", `${slow.url}/`, "--concurrency", "1", "--data-dir", dir]);
    await waitFor(() => p.out().includes('"event":"progress"'));
    p.child.kill("SIGKILL");
    await p.done;
    expect(existsSync(join(dir, "crawl.lock"))).toBe(true);        // left behind, its pid is dead
    const listed = await cli(["list", "--data-dir", dir]);
    const [row] = (JSON.parse(listed.stdout) as { crawls: { id: string; status: string }[] }).crawls;
    expect(row.status).toBe("interrupted");
    const again = await cli(["resume", row.id, "--data-dir", dir]);
    expect(again.code, again.stderr).toBe(0);
    expect(events(again).at(-1)).toMatchObject({ event: "finished", status: "done" });
    expect(records(dir)[0].status).toBe("done");
    expect(existsSync(join(dir, "crawl.lock"))).toBe(false);
  }, 60_000);

  it("resume with no saved config in the crawl file fails DATA_DAMAGED (5) and leaves the record as it was", async () => {
    const dir = profile();
    const p = start(["crawl", `${slow.url}/`, "--concurrency", "1", "--data-dir", dir]);
    await waitFor(() => p.out().includes('"status":"running"') && p.out().includes('"event":"progress"'));
    p.child.kill("SIGINT");
    await p.done;
    const [rec] = records(dir);
    const db = new DatabaseSync(join(dir, "crawls", `${rec.id}.db`));
    db.exec("DELETE FROM meta WHERE key = 'config'");
    db.close();
    const r = await cli(["resume", rec.id, "--data-dir", dir]);
    expect(r.code).toBe(5);
    expect(JSON.parse(r.stderr.trim().split("\n").at(-1)!).error.code).toBe("DATA_DAMAGED");
    expect(records(dir)[0].status).toBe("paused");
    expect(existsSync(join(dir, "crawl.lock"))).toBe(false);
  }, 60_000);

  it("a bad address exits 2 with a JSON error and leaves no record", async () => {
    const dir = profile();
    const r = await cli(["crawl", "ftp://nope", "--data-dir", dir]);
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stderr.trim().split("\n").at(-1)!).error.code).toBe("USAGE");
    expect(existsSync(join(dir, "crawls.json"))).toBe(false);
  });

  it("a live crawl.lock or app.lock refuses with exit 4", async () => {
    const dir = profile();
    writeFileSync(join(dir, "crawl.lock"), JSON.stringify({ pid: process.pid, owner: "cli", crawlId: null, at: Date.now() }));
    const a = await cli(["crawl", `${site.url}/`, "--data-dir", dir]);
    expect(a.code).toBe(4);
    expect(a.stderr).toContain("ALREADY_RUNNING");
    const dir2 = profile();
    writeFileSync(join(dir2, "app.lock"), JSON.stringify({ pid: process.pid, owner: "app", crawlId: null, at: Date.now() }));
    const b = await cli(["crawl", `${site.url}/`, "--data-dir", dir2]);
    expect(b.code).toBe(4);
    expect(b.stderr).toContain("APP_RUNNING");
    expect(existsSync(join(dir2, "crawls.json"))).toBe(false);
  });

  it("--fail-on error exits 6 after the crawl finished", async () => {
    const r = await cli(["crawl", `${site.url}/`, "--fail-on", "error", "--data-dir", profile()]);
    expect(r.code, r.stderr).toBe(6);
    expect(events(r).at(-1)!.event).toBe("finished");
  }, 30_000);

  it("--no-json prints human text and no JSON", async () => {
    const r = await cli(["crawl", `${site.url}/`, "--no-json", "--data-dir", profile()]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/^Done in .*: \d+ URLs, \d+ errors/);
    expect(r.stdout).not.toContain("{");
    expect(r.stderr).toContain("crawl ");
  }, 30_000);

  it("rendered mode without the sandbox opt-out or Electron fails cleanly and leaves nothing behind", async () => {
    const dir = profile();
    const r = await cli(["crawl", `${site.url}/js-page`, "--mode", "rendered", "--data-dir", dir], { YELLING_TOAD_ELECTRON: "/nonexistent/electron", YELLING_TOAD_NO_SANDBOX: "" });
    expect(r.code).toBe(1);
    expect(JSON.parse(r.stderr.trim().split("\n").at(-1)!).error.code).toBe("RENDER_UNAVAILABLE");
    expect(records(dir)).toEqual([]);
    expect(existsSync(join(dir, "crawl.lock"))).toBe(false);
    expect(readdirSync(join(dir, "crawls"))).toEqual([]);
  }, 30_000);
});

async function waitFor(cond: () => boolean, ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 25));
  }
}
