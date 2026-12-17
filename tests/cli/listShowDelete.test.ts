import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { run } from "../../cli/run";
import { APP_LOCK, CRAWL_LOCK } from "../../electron/features/crawl/dataLock";
import { defaultCrawlSettings, toCrawlConfig } from "../../shared/crawl/crawlSettings";
import { ALL_FETCH_TYPES } from "../../shared/crawl/fetchTypes";
import type { CrawlConfig } from "../../shared/crawl/types";
import { makeDataDir } from "./crawlFixture";
import { testIo } from "./cliIo";

const lock = (dir: string, name: string, crawlId: string | null): void =>
  writeFileSync(join(dir, name), JSON.stringify({ pid: process.pid, owner: "cli", crawlId, at: Date.now() }));

async function cli(dir: string, argv: string[], o: Parameters<typeof testIo>[0] = {}) {
  const t = testIo(o);
  const code = await run([...argv, "--data-dir", dir], t.io);
  return { code, out: t.stdout.text, err: t.stderr.text };
}
const json = (s: string) => JSON.parse(s);

describe("list", () => {
  it("an empty or missing data folder lists nothing and creates nothing", async () => {
    const dir = join(makeDataDir().dataDir, "nope");
    const r = await cli(dir, ["list"]);
    expect(r.code).toBe(0);
    expect(json(r.out)).toEqual({ crawls: [] });
    expect(existsSync(dir)).toBe(false);
  });

  it("friendly line when empty in a terminal", async () => {
    const r = await cli(makeDataDir().dataDir, ["list"], { tty: true });
    expect(r.out).toBe("");
    expect(r.err).toContain("No crawls yet. Start one with `yelling-toad crawl <url>`.");
  });

  it("lists newest first with the JSON shape", async () => {
    const d = makeDataDir({ crawls: [{ name: "old" }, { name: "new" }] });
    const r = json((await cli(d.dataDir, ["list"])).out);
    expect(r.crawls.map((c: { name: string }) => c.name)).toEqual(["new", "old"]);
    expect(r.crawls[0]).toEqual({
      id: d.ids[1], name: "new", startUrl: "https://site2.example/", mode: "raw", status: "done", storedStatus: "done",
      urlCount: 25, issueCount: 13, startedAt: expect.any(Number), finishedAt: expect.any(Number), file: true, missing: false,
    });
  });

  it("human table has short ids, labels and duration", async () => {
    const d = makeDataDir({ crawls: [{ name: "evil\u001b[31m" }] });
    const r = await cli(d.dataDir, ["list"], { tty: true, env: { NO_COLOR: "1" } });
    expect(r.out).toMatch(new RegExp(`${d.ids[0].slice(0, 8)}\\s+evil`));
    expect(r.out).toContain("Done");
    expect(r.out).toContain("1 min 05 s");
    expect(r.out).not.toContain("\u001b");
  });

  it("shows a stale running record as interrupted without writing, but keeps a live one", async () => {
    const d = makeDataDir({ crawls: [{ status: "running", finishedAt: null }, { status: "analysing", finishedAt: null }] });
    const before = readFileSync(join(d.dataDir, "crawls.json"), "utf8");
    let r = json((await cli(d.dataDir, ["list"])).out);
    expect(r.crawls.map((c: { status: string }) => c.status)).toEqual(["interrupted", "interrupted"]);
    expect(r.crawls[0].storedStatus).toBe("analysing");
    lock(d.dataDir, CRAWL_LOCK, d.ids[0]);
    r = json((await cli(d.dataDir, ["list"])).out);
    expect(r.crawls.map((c: { status: string }) => c.status)).toEqual(["interrupted", "running"]);
    expect(readFileSync(join(d.dataDir, "crawls.json"), "utf8")).toBe(before);
  });

  it("works while the app is open, and flags a missing crawl file", async () => {
    const d = makeDataDir({ crawls: [{ file: false }] });
    lock(d.dataDir, APP_LOCK, null);
    expect(json((await cli(d.dataDir, ["list"])).out).crawls[0]).toMatchObject({ file: false, missing: true });
    const h = await cli(d.dataDir, ["list"], { tty: true, env: { NO_COLOR: "1" } });
    expect(h.out).toContain("(data missing)");
  });
});

describe("show", () => {
  const d = makeDataDir({ crawls: [{ name: "first" }, { name: "second", status: "paused", finishedAt: null }] });

  it("a config saved before fetchTypes existed shows healed", async () => {
    const { fetchTypes: _omit, ...legacy } = toCrawlConfig(defaultCrawlSettings());
    const old = makeDataDir({ crawls: [{ name: "old", config: legacy as unknown as CrawlConfig }] });
    const r = json((await cli(old.dataDir, ["show", old.ids[0]])).out);
    expect(r.meta.config.fetchTypes).toEqual(ALL_FETCH_TYPES);
    const text = (await cli(old.dataDir, ["show", old.ids[0], "--no-json"])).out;
    expect(text).toContain("fetches pages, PDFs, Images, CSS, JS, Videos, Fonts, .zip");
  });

  it("by full id: record, meta, totals, views, issues", async () => {
    const r = json((await cli(d.dataDir, ["show", d.ids[0]])).out);
    expect(r.crawl.id).toBe(d.ids[0]);
    expect(r.file).toBe(d.paths[0]);
    expect(r.meta).toMatchObject({ startUrl: "https://site1.example/", mode: "raw", status: "done", elapsedMs: 65000 });
    expect(r.meta.config.concurrency).toBeGreaterThan(0);
    expect(r.totals.discovered).toBe(25);
    expect(r.views.internal).toBeGreaterThan(0);
    expect(r.issueCounts).toEqual({ error: r.totals.errors, warning: r.totals.warnings, notice: r.totals.notices });
    expect(r.issueCounts.error + r.issueCounts.warning + r.issueCounts.notice).toBeGreaterThan(0);
    expect(r.distinctIssues).toBeGreaterThan(0);
    expect(r).toMatchObject({ status: "done", storedStatus: "done" });
    expect(r).not.toHaveProperty("displayStatus");
    expect(r).not.toHaveProperty("issues");
  });

  it("by prefix and by latest", async () => {
    expect(json((await cli(d.dataDir, ["show", d.ids[0].slice(0, 6)])).out).crawl.name).toBe("first");
    expect(json((await cli(d.dataDir, ["show", "latest"])).out).crawl.name).toBe("second");
  });

  it("human output lists the figures and next commands, resume only when resumable", async () => {
    const a = await cli(d.dataDir, ["show", d.ids[0]], { tty: true, env: { NO_COLOR: "1" } });
    expect(a.out).toMatch(/Status\s+Done/);
    expect(a.out).toMatch(/Duration\s+1 min 05 s/);
    expect(a.out).toContain("Settings");
    expect(a.out).toContain(`yelling-toad issues ${d.ids[0].slice(0, 8)}`);
    expect(a.out).not.toContain("resume");
    const b = await cli(d.dataDir, ["show", "latest"], { tty: true, env: { NO_COLOR: "1" } });
    expect(b.out).toContain(`yelling-toad resume ${d.ids[1].slice(0, 8)}`);
  });

  it("unknown id is exit 3; an ambiguous prefix is exit 3 AMBIGUOUS_ID", async () => {
    expect((await cli(d.dataDir, ["show", "deadbeef"])).code).toBe(3);
    const two = makeDataDir({ crawls: [{ id: "abcd000000000001" }, { id: "abcd000000000002" }] });
    const r = await cli(two.dataDir, ["show", "abcd"]);
    expect(r.code).toBe(3);
    expect(json(r.err).error.code).toBe("AMBIGUOUS_ID");
  });

  it("a record whose file is missing is DATA_MISSING (exit 5)", async () => {
    const m = makeDataDir({ crawls: [{ file: false }] });
    const r = await cli(m.dataDir, ["show", "latest"]);
    expect(r.code).toBe(5);
    expect(json(r.err).error.code).toBe("DATA_MISSING");
  });

  it("a stale running meta shows interrupted", async () => {
    const s = makeDataDir({ crawls: [{ status: "running", finishedAt: null }] });
    expect(json((await cli(s.dataDir, ["show", "latest"])).out)).toMatchObject({ status: "interrupted", storedStatus: "running" });
  });
});

describe("delete", () => {
  it("--yes also removes the crawl's outputs folder and leaves the others", async () => {
    const d = makeDataDir({ crawls: [{ name: "a" }, { name: "b" }] });
    for (const id of d.ids) { mkdirSync(join(d.dataDir, "outputs", id), { recursive: true }); writeFileSync(join(d.dataDir, "outputs", id, "report.md"), "x"); }
    expect((await cli(d.dataDir, ["delete", d.ids[0], "--yes"])).code).toBe(0);
    expect(existsSync(join(d.dataDir, "outputs", d.ids[0]))).toBe(false);
    expect(existsSync(join(d.dataDir, "outputs", d.ids[1]))).toBe(true);
  });

  it("--yes removes the record and the files", async () => {
    const d = makeDataDir({ crawls: [{ name: "a" }, { name: "b" }] });
    const r = await cli(d.dataDir, ["delete", d.ids[0], "--yes"]);
    expect(r.code).toBe(0);
    expect(json(r.out)).toEqual({ deleted: { id: d.ids[0], name: "a", startUrl: "https://site1.example/" } });
    expect(existsSync(d.paths[0])).toBe(false);
    expect(existsSync(d.paths[1])).toBe(true);
    expect(json((await cli(d.dataDir, ["list"])).out).crawls).toHaveLength(1);
  });

  it("without --yes and without a terminal is USAGE (exit 2) and deletes nothing", async () => {
    const d = makeDataDir({ crawls: [{}] });
    const r = await cli(d.dataDir, ["delete", d.ids[0]]);
    expect(r.code).toBe(2);
    expect(json(r.err).error.hint).toContain("--yes");
    expect(existsSync(d.paths[0])).toBe(true);
  });

  it("a prompt answer of n keeps everything; y deletes", async () => {
    const d = makeDataDir({ crawls: [{}] });
    const n = await cli(d.dataDir, ["delete", d.ids[0]], { tty: true, env: { NO_COLOR: "1" }, answers: ["n"] });
    expect(n.code).toBe(0);
    expect(n.err).toContain("Nothing deleted.");
    expect(existsSync(d.paths[0])).toBe(true);
    const y = await cli(d.dataDir, ["delete", d.ids[0]], { tty: true, env: { NO_COLOR: "1" }, answers: ["Y"] });
    expect(y.out).toContain(`Deleted "site1.example" (${d.ids[0].slice(0, 8)}).`);
    expect(existsSync(d.paths[0])).toBe(false);
  });

  it("is refused while the app is open (exit 4)", async () => {
    const d = makeDataDir({ crawls: [{}] });
    lock(d.dataDir, APP_LOCK, null);
    const r = await cli(d.dataDir, ["delete", d.ids[0], "--yes"]);
    expect(r.code).toBe(4);
    expect(json(r.err).error.code).toBe("APP_RUNNING");
    expect(existsSync(d.paths[0])).toBe(true);
  });

  it("is refused while ANY crawl.lock is live (its record patches would interleave with the list rewrite)", async () => {
    const d = makeDataDir({ crawls: [{}, {}] });
    lock(d.dataDir, CRAWL_LOCK, d.ids[0]);
    for (const i of [0, 1]) {
      const r = await cli(d.dataDir, ["delete", d.ids[i], "--yes"]);
      expect(r.code).toBe(4);
      expect(json(r.err).error.code).toBe("ALREADY_RUNNING");
      expect(json(r.err).error.message).toMatch(/crawl is running.*after/i);
      expect(existsSync(d.paths[i])).toBe(true);
    }
    expect(json((await cli(d.dataDir, ["list"])).out).crawls).toHaveLength(2);
  });

  it("checks the locks again after the prompt: a crawl that started while it waited stops the delete", async () => {
    const d = makeDataDir({ crawls: [{}] });
    const t = testIo({ tty: true, env: { NO_COLOR: "1" } });
    t.io.prompt = async () => { lock(d.dataDir, CRAWL_LOCK, "0123456789abcdef"); return "y"; };
    const code = await run(["delete", d.ids[0], "--data-dir", d.dataDir], t.io);
    expect(code).toBe(4);
    expect(t.stderr.text).toContain("A crawl is running");
    expect(existsSync(d.paths[0])).toBe(true);
    const t2 = testIo({ tty: true, env: { NO_COLOR: "1" } });
    t2.io.prompt = async () => { lock(d.dataDir, APP_LOCK, null); return "y"; };
    expect(await run(["delete", d.ids[0], "--data-dir", d.dataDir], t2.io)).toBe(4);
    expect(existsSync(d.paths[0])).toBe(true);
  });

  it("takes crawl.lock while it deletes and releases it after", async () => {
    const d = makeDataDir({ crawls: [{}] });
    expect((await cli(d.dataDir, ["delete", d.ids[0], "--yes"])).code).toBe(0);
    expect(existsSync(join(d.dataDir, CRAWL_LOCK))).toBe(false);
  });

  it("an unknown id is exit 3; a record without a file still deletes", async () => {
    const d = makeDataDir({ crawls: [{ file: false }] });
    expect((await cli(d.dataDir, ["delete", "ffffffff", "--yes"])).code).toBe(3);
    expect((await cli(d.dataDir, ["delete", d.ids[0], "--yes"])).code).toBe(0);
    expect(json((await cli(d.dataDir, ["list"])).out).crawls).toEqual([]);
  });
});
