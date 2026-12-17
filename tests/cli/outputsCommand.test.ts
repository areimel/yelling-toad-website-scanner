// `outputs` (list and --make) and the output step of a crawl, over a real crawl file in a temp data folder. The PDF host
// and the fonts are injected, so no Electron starts and no .woff2 loads.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCli } from "../../cli/args";
import { outputsCmd, type OutputsCmdDeps } from "../../cli/commands/outputs";
import { createContext } from "../../cli/context";
import { CliError } from "../../cli/errors";
import { run } from "../../cli/run";
import type { RenderHost } from "../../cli/renderClient";
import { APP_LOCK } from "../../electron/features/crawl/dataLock";
import { makeDataDir, type FixtureCrawl } from "./crawlFixture";
import { testIo } from "./cliIo";

const PDF = Buffer.from("%PDF-1.7 test");
const goodHost = (): RenderHost => ({ print: async () => PDF, close: async () => undefined }) as unknown as RenderHost;
const noFonts = { fonts: async () => undefined };

async function make(dir: string, argv: string[], deps: OutputsCmdDeps = { ...noFonts, startHost: async () => goodHost() }) {
  const t = testIo();
  const parsed = parseCli(["outputs", ...argv, "--data-dir", dir]);
  const ctx = createContext(parsed.global, t.io);
  let error: CliError | null = null;
  let code = -1;
  try {
    code = await outputsCmd(ctx, parsed.command as never, deps);
  } catch (e) {
    error = e as CliError;
  }
  const lines = t.stdout.text.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, any>);
  return { code, error, lines, err: t.stderr.text };
}
const setup = (c: FixtureCrawl = {}) => { const d = makeDataDir({ crawls: [c] }); return { ...d, id: d.ids[0]!, out: join(d.dataDir, "outputs", d.ids[0]!) }; };

describe("outputs (list)", () => {
  it("says there is nothing, then lists the manifest", async () => {
    const d = setup();
    const empty = await make(d.dataDir, [d.id]);
    expect(empty.lines[0]).toMatchObject({ crawlId: d.id, entries: [] });
    expect((await make(d.dataDir, [d.id, "--make", "--sitemap", "--report-md"])).code).toBe(0);
    const t = testIo();
    expect(await run(["outputs", d.id, "--json", "--data-dir", d.dataDir], t.io)).toBe(0);
    const listed = JSON.parse(t.stdout.text) as { entries: { id: string; state: string }[] };
    expect(listed.entries.map((e) => [e.id, e.state])).toEqual([["report", "ready"], ["sitemap", "ready"]]);
  });
  it("prints a table in text mode and names the way to make outputs when there are none", async () => {
    const d = setup();
    const t = testIo({ tty: true, env: { NO_COLOR: "1" } });
    expect(await run(["outputs", d.id, "--data-dir", d.dataDir], t.io)).toBe(0);
    expect(t.stdout.text).toContain("outputs");
    expect(t.stdout.text).toContain("--make");
  });
  it("refuses an output flag without --make", async () => {
    const d = setup();
    const r = await make(d.dataDir, [d.id, "--sitemap"]);
    expect(r.error?.code).toBe("USAGE");
  });
});

describe("outputs --make", () => {
  it("writes the files and the manifest and emits one outputs event", async () => {
    const d = setup();
    const r = await make(d.dataDir, [d.id, "--make", "--sitemap", "--sitemap-formats", "xml,json", "--report-md"]);
    expect(r.code).toBe(0);
    expect(readdirSync(d.out).sort()).toEqual(["manifest.json", "report.md", "sitemap.json", "sitemap.xml"]);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({ event: "outputs", crawlId: d.id, dir: d.out });
    expect(r.lines[0]!.entries.map((e: { id: string; state: string }) => [e.id, e.state])).toEqual([["report", "ready"], ["sitemap", "ready"]]);
    expect(existsSync(join(d.dataDir, "crawl.lock"))).toBe(false);
  });

  it("uses settings.json's output keys when no output flag is given", async () => {
    const d = setup();
    writeFileSync(join(d.dataDir, "settings.json"), JSON.stringify({ version: 1, values: { outputSitemap: true, outputSitemapFormats: "csv" } }));
    const r = await make(d.dataDir, [d.id, "--make"]);
    expect(r.code).toBe(0);
    expect(readdirSync(d.out).sort()).toEqual(["manifest.json", "sitemap.csv"]);
  });

  it("refuses when nothing is chosen", async () => {
    const d = setup();
    expect((await make(d.dataDir, [d.id, "--make"])).error?.code).toBe("USAGE");
    expect(existsSync(d.out)).toBe(false);
  });

  it("refuses a crawl that has not ended (NOT_FINISHED, exit 2) and the app being open (APP_RUNNING)", async () => {
    const paused = setup({ status: "paused" });
    const r = await make(paused.dataDir, [paused.id, "--make", "--sitemap"]);
    expect(r.error?.code).toBe("NOT_FINISHED");
    expect(r.error?.exitCode).toBe(2);
    const d = setup();
    writeFileSync(join(d.dataDir, APP_LOCK), JSON.stringify({ pid: process.pid, owner: "app", crawlId: null, at: Date.now() }));
    expect((await make(d.dataDir, [d.id, "--make", "--sitemap"])).error?.code).toBe("APP_RUNNING");
    expect(existsSync(d.out)).toBe(false);
  });

  it("an unknown id is NOT_FOUND", async () => {
    expect((await make(setup().dataDir, ["ffffffff", "--make", "--sitemap"])).error?.code).toBe("NOT_FOUND");
  });

  it("prints the PDF through the host and lists report.pdf", async () => {
    const d = setup();
    const r = await make(d.dataDir, [d.id, "--make", "--report-md", "--report-pdf"]);
    expect(r.code).toBe(0);
    expect(readFileSync(join(d.out, "report.pdf")).subarray(0, 5).toString()).toBe("%PDF-");
    expect(r.lines[0]!.entries[0]).toMatchObject({ id: "report", state: "ready", files: ["report.md", "report.pdf"] });
  });

  it("a PDF that cannot be made is a warning and exit 1; the other outputs are still made and the entry is partial", async () => {
    const d = setup();
    const r = await make(d.dataDir, [d.id, "--make", "--report-md", "--report-pdf", "--sitemap"], { ...noFonts, startHost: async () => { throw new Error("Rendering is not available"); } });
    expect(r.code).toBe(1);
    expect(r.err).toContain("The PDF report was not made: Rendering is not available");
    expect(r.err).toContain("Install Electron or set YELLING_TOAD_ELECTRON; the other outputs were made.");
    expect(readdirSync(d.out).sort()).toEqual(["manifest.json", "report.md", "sitemap.xml", "sitemap.md"].sort());
    const entry = r.lines[0]!.entries.find((e: { id: string }) => e.id === "report");
    expect(entry).toMatchObject({ state: "partial", files: ["report.md"] });
    expect(entry.errors[0]).toContain("pdf: Rendering is not available");
  });

  it("a PDF-only report that fails is failed; a build that throws is OUTPUTS_FAILED and recorded", async () => {
    const d = setup();
    const r = await make(d.dataDir, [d.id, "--make", "--report-pdf"], { ...noFonts, startHost: async () => { throw new Error("no electron"); } });
    expect(r.code).toBe(1);
    expect(r.lines[0]!.entries[0]).toMatchObject({ state: "failed", files: [] });
    const bad = await make(d.dataDir, [d.id, "--make", "--sitemap"], { ...noFonts, build: async () => { throw new Error("disk exploded"); } });
    expect(bad.error?.code).toBe("OUTPUTS_FAILED");
    const manifest = JSON.parse(readFileSync(join(d.out, "manifest.json"), "utf8")) as { entries: { id: string; state: string; errors: string[] }[] };
    expect(manifest.entries.find((e) => e.id === "sitemap")).toMatchObject({ state: "failed", errors: ["disk exploded"] });
  });
});
