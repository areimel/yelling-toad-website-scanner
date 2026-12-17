// Builds the output worker the way scripts/build-electron.mjs does and runs it as a real worker_threads Worker.
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { build } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";
import { isWorkerReply, type BuildMessage, type WorkerReply } from "../../electron/features/outputs/outputProtocol";
import { crawl, newSite } from "../engine/crawlRun";

let workerFile: string;
let electronImports: string[];

beforeAll(async () => {
  const outdir = mkdtempSync(join(tmpdir(), "yt-outworker-"));
  const result = await build({
    entryPoints: { outputWorker: "electron/features/outputs/outputWorker.ts" }, outdir, bundle: true, platform: "node", format: "cjs",
    target: "node22", external: ["electron", "node:sqlite"], loader: { ".woff2": "base64" }, metafile: true, logLevel: "silent",
  });
  workerFile = join(outdir, "outputWorker.js");
  electronImports = Object.values(result.metafile.outputs).flatMap((o) => o.imports.filter((i) => i.path === "electron").map((i) => i.path));
}, 30_000);

function run(msg: unknown): Promise<WorkerReply> {
  return new Promise((resolve, reject) => {
    const w = new Worker(workerFile);
    w.once("message", (m: unknown) => (isWorkerReply(m) ? resolve(m) : reject(new Error("bad reply"))));
    w.once("error", reject);
    w.postMessage(msg);
  });
}

describe("output worker", () => {
  it("does not import electron", () => { expect(electronImports).toEqual([]); });

  it("builds the outputs of a real crawl file", async () => {
    const { path } = await crawl(await newSite());
    const dir = join(mkdtempSync(join(tmpdir(), "yt-outdir-")), "0123456789abcdef");
    const msg: BuildMessage = { t: "build", crawlId: "0123456789abcdef", dbPath: path, dir, now: Date.now(),
      spec: { reportMd: true, reportPdf: true, sitemap: { formats: ["xml", "md"], all: false } } };
    const r = await run(msg);
    expect(r.t).toBe("built");
    if (r.t !== "built") return;
    expect(r.entries.map((e) => e.id)).toEqual(["report", "sitemap"]);
    expect(r.reportHtml).toContain("Barlow");   // the bundled fonts were passed in
    expect(readdirSync(dir).sort()).toEqual(["report.md", "sitemap.md", "sitemap.xml"]);
  }, 30_000);

  it("answers error for a missing crawl file, and leaves no folder files", async () => {
    const dir = join(mkdtempSync(join(tmpdir(), "yt-outdir-")), "x");
    const r = await run({ t: "build", crawlId: "0123456789abcdef", dbPath: join(dir, "none.db"), dir, now: 1,
      spec: { reportMd: true, reportPdf: false, sitemap: null } });
    expect(r.t).toBe("error");
    expect(existsSync(dir)).toBe(false);
  });

  it("answers error for a message it does not know", async () => {
    expect((await run({ t: "nope" })).t).toBe("error");
  });
});
