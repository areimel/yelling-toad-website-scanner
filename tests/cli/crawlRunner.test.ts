// cli/crawlRunner.ts over crawlSession with a fake worker: the record patches, events, signals, failures and cleanup.
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { STOPPED_EARLY } from "../../electron/features/crawl/crawlSession";
import { createContext, type Context } from "../../cli/context";
import { runCrawl, type RunDeps, type RunSpec } from "../../cli/crawlRunner";
import { CliError } from "../../cli/errors";
import { startCrawlSession, type SpawnWorker, type WorkerLike } from "../../electron/features/crawl/crawlSession";
import type { RenderHost } from "../../cli/renderClient";
import { TEST_CONFIG } from "../engine/engineHelpers";
import { FakeWorker, OK_RENDER, progressMsg, renderMsg, statusMsg } from "../crawl/fakeWorker";
import { tempDir, testIo } from "./cliIo";

const tick = (ms = 5) => new Promise<void>((r) => setTimeout(r, ms));
const SUMMARY = { summary: { totals: { discovered: 3, crawled: 3, internal: 3, external: 0, errors: 1, warnings: 0, notices: 0 }, issues: { error: 1, warning: 0, notice: 0 } }, exported: null, exportError: null };

function setup(o: { mode?: "raw" | "rendered"; autoExit?: boolean; tty?: boolean; flags?: Record<string, unknown>; env?: Record<string, string> } = {}) {
  const t = testIo({ tty: o.tty, env: o.env });
  const ctx: Context = createContext({ "data-dir": tempDir(), json: !o.tty, ...o.flags } as never, t.io);
  const record = ctx.records.create({ name: "n", startUrl: "https://x.test/", mode: o.mode ?? "raw", status: "running", urlCount: 0, issueCount: 0, startedAt: 1, finishedAt: null });
  const worker = new FakeWorker(o.autoExit ?? true);
  const signals = new EventEmitter();
  const spawn: SpawnWorker = () => worker as unknown as WorkerLike;
  const onNotStarted = vi.fn();
  const spec: RunSpec = { record, file: "/tmp/x.db", resume: false, config: TEST_CONFIG, onNotStarted };
  const deps: RunDeps = {
    startSession: (opts) => startCrawlSession({ ...opts, spawn }), signals, readSummary: async () => SUMMARY,
  };
  const events = () => t.stdout.text.split("\n").filter(Boolean).map((l) => JSON.parse(l) as { event: string; [k: string]: unknown });
  return { ctx, record, worker, signals, spec, deps, onNotStarted, t, events };
}

describe("runCrawl", () => {
  it("a full run: record follows the statuses, events in order, exit 0, handlers removed", async () => {
    const s = setup();
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" });
    s.worker.send(statusMsg("running"));
    s.worker.send(progressMsg(2, 1, 100));
    s.worker.send(statusMsg("analysing"));
    s.worker.send(statusMsg("done"));
    s.worker.emit("exit", 0);
    expect(await p).toBe(0);
    const names = s.events().map((e) => e.event);
    expect(names[0]).toBe("started");
    expect(names.at(-1)).toBe("finished");
    expect(names).toContain("progress");
    expect(s.events().filter((e) => e.event === "status").map((e) => e.status)).toEqual(["running", "analysing", "done"]);
    expect(s.events().at(-1)).toMatchObject({ status: "done", totals: { crawled: 3 }, issueCounts: { error: 1 } });
    expect(s.ctx.records.get(s.record.id)).toMatchObject({ status: "done", urlCount: 2 });
    expect(s.ctx.records.get(s.record.id)?.finishedAt).not.toBeNull();
    expect(s.signals.listenerCount("SIGINT") + s.signals.listenerCount("SIGTERM")).toBe(0);
  });

  it("--fail-on error returns 6 after the finished event", async () => {
    const s = setup();
    s.spec.failOn = "error";
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" }); s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    expect(await p).toBe(6);
    expect(s.events().at(-1)?.event).toBe("finished");
  });

  it("the first signal sends pause and the run ends 130 with the record paused", async () => {
    const s = setup();
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" });
    await tick();
    s.signals.emit("SIGINT");
    expect(s.worker.postedTypes()).toContain("pause");
    s.worker.send(statusMsg("paused")); s.worker.emit("exit", 0);
    expect(await p).toBe(130);
    expect(s.ctx.records.get(s.record.id)?.status).toBe("paused");
    expect(s.events().at(-1)).toMatchObject({ event: "finished", status: "paused" });
  });

  it("a second signal kills the worker: interrupted, 130", async () => {
    const s = setup();
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" });
    await tick();
    s.signals.emit("SIGTERM");
    s.signals.emit("SIGTERM");
    await tick();
    expect(s.worker.terminated).toBe(1);
    expect(await p).toBe(130);
    expect(s.ctx.records.get(s.record.id)?.status).toBe("interrupted");
  });

  it("a failed crawl throws CRAWL_FAILED with the worker's text and marks the record failed", async () => {
    const s = setup();
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" }); s.worker.send(statusMsg("failed", "disk full")); s.worker.emit("exit", 0);
    await expect(p).rejects.toMatchObject({ code: "CRAWL_FAILED", message: "disk full" });
    expect(s.ctx.records.get(s.record.id)?.status).toBe("failed");
    expect(s.onNotStarted).not.toHaveBeenCalled();
  });

  it("a worker that exits before ready is a start failure with its own error text", async () => {
    const s = setup();
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send(statusMsg("failed", "This crawl's data is damaged")); s.worker.emit("exit", 1);
    await expect(p).rejects.toMatchObject({ code: "DATA_DAMAGED" });
    expect(s.onNotStarted).toHaveBeenCalledTimes(1);
    expect(s.signals.listenerCount("SIGINT")).toBe(0);
    expect(s.t.stdout.text).toBe("");           // no started event for a crawl that never started
  });

  it("verbose json shows log events; otherwise warnings go to stderr and info is dropped", async () => {
    const s = setup();
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" });
    s.worker.send({ t: "log", level: "info", msg: "chatter" });
    s.worker.send({ t: "log", level: "warn", msg: "careful" });
    s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    await p;
    expect(s.events().some((e) => e.event === "log")).toBe(false);
    expect(s.t.stderr.text).toContain("careful");
    expect(s.t.stderr.text).not.toContain("chatter");
    const v = setup({ flags: { verbose: true } });
    const pv = runCrawl(v.ctx, v.spec, v.deps);
    v.worker.send({ t: "ready" }); v.worker.send({ t: "log", level: "info", msg: "chatter" });
    v.worker.send(statusMsg("done")); v.worker.emit("exit", 0);
    await pv;
    expect(v.events().find((e) => e.event === "log")).toMatchObject({ level: "info", msg: "chatter" });
  });

  it("human mode without a bar prints a plain progress line and the result", async () => {
    const s = setup({ flags: { json: false, "no-json": true, "no-progress": true } });
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" }); s.worker.send(progressMsg(1, 1, 10));
    s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    expect(await p).toBe(0);
    expect(s.t.stderr.text).toContain("x.test  raw  crawl");
    expect(s.t.stderr.text).toMatch(/Crawled 1 of /);
    expect(s.t.stdout.text).toMatch(/^Done in 0 s: 3 URLs, 1 error/);
  });

  it("a bar draws on a terminal and the cursor is shown again at the end", async () => {
    const s = setup({ tty: true, env: { NO_COLOR: "1" } });
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" }); s.worker.send(progressMsg(1, 1, 10));
    s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    await p;
    const err = s.t.stderr.text;
    expect(err).toContain("\x1b[?25l");
    expect(err.lastIndexOf("\x1b[?25h")).toBeGreaterThan(err.lastIndexOf("\x1b[?25l"));
  });

  it("rendered mode starts the host, forwards render requests, and always closes it", async () => {
    const close = vi.fn(async () => undefined);
    const render = vi.fn(async () => OK_RENDER);
    const host = { render, close, pid: 1 } as unknown as RenderHost;
    const s = setup({ mode: "rendered", env: { YELLING_TOAD_NO_SANDBOX: "1" } });
    s.deps.startHost = vi.fn(async () => host);
    const p = runCrawl(s.ctx, s.spec, s.deps);
    await tick();
    s.worker.send({ t: "ready" }); s.worker.send(renderMsg(7));
    await tick();
    expect(render).toHaveBeenCalledTimes(1);
    expect(s.worker.postedTypes()).toContain("rendered");
    s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    await p;
    expect(close).toHaveBeenCalled();
    expect(s.t.stderr.text).toContain("without the Chromium sandbox");
  });

  it("a render host that cannot start fails the run as not started, with no worker", async () => {
    const s = setup({ mode: "rendered" });
    s.deps.startHost = async () => { throw new CliError("RENDER_UNAVAILABLE", "no electron"); };
    await expect(runCrawl(s.ctx, s.spec, s.deps)).rejects.toMatchObject({ code: "RENDER_UNAVAILABLE" });
    expect(s.onNotStarted).toHaveBeenCalledTimes(1);
    expect(s.worker.posted).toEqual([]);
  });

  it("closes the host and removes the handlers when reading the summary throws", async () => {
    const close = vi.fn(async () => undefined);
    const s = setup({ mode: "rendered" });
    s.deps.startHost = async () => ({ render: async () => OK_RENDER, close, pid: 1 }) as unknown as RenderHost;
    s.deps.readSummary = async () => { throw new Error("db gone"); };
    const p = runCrawl(s.ctx, s.spec, s.deps);
    await tick();
    s.worker.send({ t: "ready" }); s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    await expect(p).rejects.toThrow("db gone");
    expect(close).toHaveBeenCalled();
    expect(s.signals.listenerCount("SIGINT")).toBe(0);
  });

  it("a signal after the session ended aborts the export: 130, the finished event, one line, no handler left", async () => {
    const s = setup({ flags: { json: false, "no-json": true, "no-progress": true } });
    let seen: AbortSignal | null = null;
    s.deps.readSummary = (_c, _s, signal) => new Promise((resolve) => {
      seen = signal;
      signal.addEventListener("abort", () => resolve({ ...SUMMARY, exportError: new Error("Interrupted") }));
    });
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" }); s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    await tick(20);
    expect(seen).not.toBeNull();
    expect((seen as unknown as AbortSignal).aborted).toBe(false);
    expect(s.signals.listenerCount("SIGINT")).toBe(1);        // still installed while the export runs
    s.signals.emit("SIGINT");
    expect(await p).toBe(130);
    expect(s.t.stdout.text).toMatch(/^Done in /);
    expect(s.t.stderr.text).toContain("The crawl finished, but the export was interrupted");
    expect(s.ctx.records.get(s.record.id)?.status).toBe("done");
    expect(s.signals.listenerCount("SIGINT") + s.signals.listenerCount("SIGTERM")).toBe(0);
  });

  it("text output names the exported file and its row count (plural handled)", async () => {
    for (const [rows, words] of [[1, "1 row"], [1200, "1,200 rows"]] as const) {
      const s = setup({ flags: { json: false, "no-json": true, "no-progress": true } });
      s.deps.readSummary = async () => ({ ...SUMMARY, exported: { file: "/tmp/site.csv", rows } });
      const p = runCrawl(s.ctx, s.spec, s.deps);
      s.worker.send({ t: "ready" }); s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
      expect(await p).toBe(0);
      const lines = s.t.stdout.text.split("\n");
      expect(lines[0]).toMatch(/^Done in /);
      expect(lines[1]).toBe(`Exported ${words} to /tmp/site.csv`);
    }
  });

  it("an export to stdout cut short says on stderr, even with --quiet, that the output is incomplete", async () => {
    const s = setup({ flags: { json: false, "no-json": true, "no-progress": true, quiet: true } });
    s.spec.resultOnStderr = true;
    s.deps.readSummary = (_c, _s, signal) => new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve({ ...SUMMARY, exportError: new Error("Interrupted") }));
    });
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" }); s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    await tick(20);
    s.signals.emit("SIGINT");
    expect(await p).toBe(130);
    expect(s.t.stderr.text).toContain("export to stdout was interrupted: the output is incomplete");
  });

  it("an export that fails without a signal is still thrown", async () => {
    const s = setup();
    s.deps.readSummary = async () => ({ ...SUMMARY, exportError: new Error("disk full") });
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.send({ t: "ready" }); s.worker.send(statusMsg("done")); s.worker.emit("exit", 0);
    await expect(p).rejects.toThrow("disk full");
  });

  it("the worker's never-ready exits are CRAWL_FAILED, not INTERNAL", async () => {
    const s = setup();
    const p = runCrawl(s.ctx, s.spec, s.deps);
    s.worker.emit("exit", 1);                               // before ready: STOPPED_EARLY
    await expect(p).rejects.toMatchObject({ code: "CRAWL_FAILED", message: STOPPED_EARLY });
    expect(s.onNotStarted).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+C before the worker was ready returns INTERRUPTED (130), cleans up and reports no error", async () => {
    const s = setup({ flags: { json: false, "no-json": true, "no-progress": true } });
    const p = runCrawl(s.ctx, s.spec, s.deps);
    await tick();
    s.signals.emit("SIGINT");
    s.signals.emit("SIGINT");                               // the second kills the worker before it was ready
    s.worker.emit("exit", 0);
    expect(await p).toBe(130);
    expect(s.onNotStarted).toHaveBeenCalledTimes(1);
    expect(s.t.stderr.text).toContain("Interrupted before the crawl started");
    expect(s.t.stdout.text).toBe("");
    expect(s.signals.listenerCount("SIGINT")).toBe(0);
  });

  describe("outputs step", () => {
    const WITH = { ...TEST_CONFIG, outputs: { reportMd: true, reportPdf: false, sitemap: null } };
    const OUTCOME = { dir: "/d/outputs/x", entries: [{ id: "report", kind: "report", formats: ["md"], files: ["report.md"], options: { all: false }, state: "ready", errors: [], createdAt: 1, crawlStatus: "done", urlCount: 3 }], pdfError: null };
    const finishWith = (s: ReturnType<typeof setup>) => { s.worker.send({ t: "ready" }); s.worker.send(statusMsg("done")); s.worker.emit("exit", 0); };

    it("hands readSummary a step only when the crawl's config asks for outputs, and emits `outputs` before `finished`", async () => {
      const s = setup();
      s.spec.config = WITH;
      let step: unknown;
      s.deps.readSummary = async (_c, _s, _a, st) => { step = st; return { ...SUMMARY, outputs: OUTCOME as never }; };
      const p = runCrawl(s.ctx, s.spec, s.deps);
      finishWith(s);
      expect(await p).toBe(0);
      expect(typeof step).toBe("function");
      const names = s.events().map((e) => e.event);
      expect(names.slice(-2)).toEqual(["outputs", "finished"]);
      expect(s.events().find((e) => e.event === "outputs")).toMatchObject({ crawlId: s.record.id, dir: OUTCOME.dir });
      const none = setup();
      let noStep: unknown = "unset";
      none.deps.readSummary = async (_c, _s, _a, st) => { noStep = st; return SUMMARY; };
      const q = runCrawl(none.ctx, none.spec, none.deps);
      finishWith(none);
      await q;
      expect(noStep).toBeUndefined();
    });

    it("a PDF that failed exits 1 after the result; an outputs error is thrown after the result line", async () => {
      const s = setup();
      s.spec.config = WITH;
      s.deps.readSummary = async () => ({ ...SUMMARY, outputs: { ...OUTCOME, pdfError: "no electron" } as never });
      const p = runCrawl(s.ctx, s.spec, s.deps);
      finishWith(s);
      expect(await p).toBe(1);
      const e = setup();
      e.spec.config = WITH;
      e.deps.readSummary = async () => ({ ...SUMMARY, outputsError: new CliError("OUTPUTS_FAILED", "boom") });
      const q = runCrawl(e.ctx, e.spec, e.deps);
      finishWith(e);
      await expect(q).rejects.toMatchObject({ code: "OUTPUTS_FAILED" });
      expect(e.events().at(-1)?.event).toBe("finished");
    });

    it("a paused crawl makes no outputs", async () => {
      const s = setup();
      s.spec.config = WITH;
      let step: unknown = "unset";
      s.deps.readSummary = async (_c, _s, _a, st) => { step = st; return SUMMARY; };
      const p = runCrawl(s.ctx, s.spec, s.deps);
      s.worker.send({ t: "ready" }); s.worker.send(statusMsg("paused")); s.worker.emit("exit", 0);
      await p;
      expect(step).toBeUndefined();
    });
  });
});
