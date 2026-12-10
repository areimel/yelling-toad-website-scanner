// Builds the crawl worker the way scripts/build-electron.mjs does and runs it as a real worker_threads Worker under
// plain Node against the fixture site, speaking shared/crawl/protocol.ts.
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isWorkerMessage, type MainToWorker, type StartMessage, type WorkerToMain } from "../../shared/crawl/protocol";
import { startFixtureSite } from "../../scripts/lib/fixtureSite.mjs";
import { DONE_INTERNAL, EXPECTED_ISSUES, TEST_CONFIG, openCrawlDb, readCrawl, tempDbPath } from "./engineHelpers";

type Site = Awaited<ReturnType<typeof startFixtureSite>>;
let site: Site;
let workerFile: string;
let electronImports: string[];

beforeAll(async () => {
  // /big is over the real 10 MB HTML cap, so page_too_large fires as in the in-process tests (which lower the cap).
  site = await startFixtureSite({ slowMs: 50, bigBytes: 10_500_000 });
  const outdir = mkdtempSync(join(tmpdir(), "yt-worker-"));
  const result = await build({
    entryPoints: { crawlWorker: "electron/engine/worker.ts" }, outdir, bundle: true, platform: "node", format: "cjs",
    target: "node22", external: ["electron", "node:sqlite"], metafile: true, logLevel: "silent",
  });
  workerFile = join(outdir, "crawlWorker.js");
  electronImports = Object.values(result.metafile.outputs).flatMap((o) => o.imports.filter((i) => i.path === "electron").map((i) => i.path));
}, 30_000);
afterAll(async () => { await site.close(); });

interface Run { msgs: WorkerToMain[]; exitCode: number; invalid: unknown[] }

function runWorker(start: StartMessage, o: { viaMessage?: boolean; onMsg?(m: WorkerToMain, send: (m: MainToWorker) => void): void } = {}): Promise<Run> {
  return new Promise((resolve, reject) => {
    const w = new Worker(workerFile, o.viaMessage === true ? {} : { workerData: start });
    const msgs: WorkerToMain[] = [];
    const invalid: unknown[] = [];
    const send = (m: MainToWorker) => w.postMessage(m);
    w.on("message", (m: unknown) => {
      if (!isWorkerMessage(m)) { invalid.push(m); return; }
      msgs.push(m);
      o.onMsg?.(m, send);
    });
    w.on("error", reject);
    w.on("exit", (exitCode) => resolve({ msgs, exitCode, invalid }));
    if (o.viaMessage === true) send(start);
  });
}

// A small politeness delay spreads the crawl over a second or two, so pause and stop land mid-crawl.
const CONFIG = { ...TEST_CONFIG, delayMs: 25 };
const startMsg = (dbPath: string, extra: Partial<StartMessage> = {}): StartMessage => ({
  t: "start", crawlId: "0123456789abcdef", dbPath, startUrl: site.url + "/", mode: "raw", config: CONFIG, resume: false, ...extra,
});
const statuses = (r: Run) => r.msgs.flatMap((m) => (m.t === "status" ? [m.status] : []));

describe("crawl worker build", () => {
  it("does not import electron", () => {
    expect(electronImports).toEqual([]);
    const code = readFileSync(workerFile, "utf8");
    expect(code).not.toMatch(/require\(["']electron["']\)/);
    expect(code).toContain("htmlparser2");      // bundled, not external
    expect(code).not.toMatch(/require\(["']htmlparser2["']\)/);
  });
});

describe("crawl worker", () => {
  it("crawls the fixture site from workerData and exits after done", async () => {
    const dbPath = tempDbPath();
    const r = await runWorker(startMsg(dbPath));
    expect(r.invalid).toEqual([]);
    expect(r.msgs[0]).toEqual({ t: "ready" });
    expect(statuses(r)).toEqual(["running", "analysing", "done"]);
    expect(r.msgs.filter((m) => m.t === "progress").length).toBeGreaterThan(1);
    expect(r.exitCode).toBe(0);
    const d = readCrawl(dbPath, site);
    expect(d.paths((u) => u.internal === 1 && u.state === 2)).toEqual(DONE_INTERNAL);
    expect(d.issues).toEqual(EXPECTED_ISSUES);
    expect(d.meta.status).toBe("done");
  }, 30_000);

  it("empties the -wal file when it closes, even while a reader keeps the file open", async () => {
    const dbPath = tempDbPath();
    let reader: DatabaseSync | null = null;
    const r = await runWorker(startMsg(dbPath), {
      onMsg: (m) => {
        if (m.t !== "progress" || reader !== null) return;
        reader = openCrawlDb(dbPath, true);
        reader.prepare("SELECT count(*) AS n FROM urls").get();
      },
    });
    expect(statuses(r).at(-1)).toBe("done");
    expect(reader).not.toBeNull();
    expect(statSync(`${dbPath}-wal`).size).toBe(0);
    (reader as DatabaseSync | null)?.close();
  }, 30_000);

  it("pauses on a message and resumes in a new worker", async () => {
    const dbPath = tempDbPath();
    let paused = false;
    const first = await runWorker(startMsg(dbPath), {
      viaMessage: true,
      onMsg: (m, send) => { if (!paused && m.t === "progress" && m.counters.crawled >= 5) { paused = true; send({ t: "pause" }); } },
    });
    expect(statuses(first)).toEqual(["running", "paused"]);
    expect(readCrawl(dbPath, site).meta.status).toBe("paused");
    const second = await runWorker(startMsg(dbPath, { resume: true }));
    expect(statuses(second)).toEqual(["running", "analysing", "done"]);
    const d = readCrawl(dbPath, site);
    expect(d.paths((u) => u.internal === 1 && u.state === 2)).toEqual(DONE_INTERNAL);
    expect(d.issues).toEqual(EXPECTED_ISSUES);
  }, 30_000);

  it("stops on a message", async () => {
    const dbPath = tempDbPath();
    let sent = false;
    const r = await runWorker(startMsg(dbPath), {
      onMsg: (m, send) => { if (!sent && m.t === "progress" && m.counters.crawled >= 3) { sent = true; send({ t: "stop" }); } },
    });
    expect(statuses(r)).toEqual(["running", "analysing", "stopped"]);
    expect(r.exitCode).toBe(0);
  }, 30_000);

  it("rendered mode asks main to render and keeps the raw HTML when the answer is a failure", async () => {
    const dbPath = tempDbPath();
    const asked: string[] = [];
    const r = await runWorker(startMsg(dbPath, { mode: "rendered" }), {
      onMsg: (m, send) => {
        if (m.t !== "render") return;
        asked.push(m.url);
        send({ t: "rendered", reqId: m.reqId, ok: false, finalUrl: null, status: null, html: null, truncated: false, error: "No renderer in this test" });
      },
    });
    expect(statuses(r).at(-1)).toBe("done");
    expect(asked).toContain(site.url + "/");
    const d = readCrawl(dbPath, site);
    expect(d.issues["/about"]).toEqual(["desc_duplicate", "render_failed", "title_duplicate"]);
  }, 30_000);

  it("reports failed for a damaged crawl file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yt-bad-"));
    const dbPath = join(dir, "crawl.db");
    (await import("node:fs")).writeFileSync(dbPath, "this is not a database, just some text that is long enough".repeat(100));
    const r = await runWorker(startMsg(dbPath));
    expect(r.msgs.at(-1)).toEqual({ t: "status", status: "failed", error: "This crawl's data is damaged" });
    expect(r.exitCode).toBe(0);
  }, 30_000);
});
