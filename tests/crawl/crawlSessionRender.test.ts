// The crawl session's render answers, late events, shutdown, kill and the electron-free build guard.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHUTDOWN_MS } from "../../electron/features/crawl/crawlManagerCore";
import { STOPPED, failure, type RenderOutcome } from "../../electron/features/crawl/renderCore";
import type { RenderRequest } from "../../shared/crawl/protocol";
import { OK_RENDER, deferred, harness, progressMsg, renderMsg, statusMsg, type Harness } from "./fakeWorker";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function ready(o: Parameters<typeof harness>[0] = { autoExit: true }): Promise<Harness> {
  const h = harness(o);
  h.worker.send({ t: "ready" });
  await tick(0);
  return h;
}
const rendered = (h: Harness) => h.worker.posted.filter((m) => (m as { t: string }).t === "rendered") as Record<string, unknown>[];

describe("crawlSession render", () => {
  it("answers a sanitised request and keeps the original reqId", async () => {
    const h = await ready();
    h.worker.send(renderMsg(7, "https://example.test/p", 999_999, 100));
    await tick(0);
    expect(h.renderReqs).toHaveLength(1);
    expect(h.renderReqs[0]).toMatchObject({ reqId: 7, url: "https://example.test/p", timeoutMs: 120_000, settleMs: 100 });
    expect(rendered(h)).toEqual([{ t: "rendered", reqId: 7, ...OK_RENDER }]);
  });

  it.each([
    ["a javascript: URL", "javascript:alert(1)", "hook", "Not a web address", false],
    ["no render hook", "https://example.test/p", null, "Rendering is not available", false],
    ["a rejecting hook", "https://example.test/p", () => Promise.reject(new Error("window crashed")), "window crashed", true],
    ["a throwing hook", "https://example.test/p", () => { throw new Error("pool gone"); }, "pool gone", true],
  ] as const)("render failure: %s", async (_name, url, hook, error, hookCalled) => {
    const h = await ready({
      autoExit: true,
      render: hook === "hook" ? () => Promise.resolve(OK_RENDER) : (hook as ((r: RenderRequest) => Promise<RenderOutcome>) | null),
    });
    h.worker.send(renderMsg(3, url));
    await tick(0);
    expect(h.renderReqs.length > 0).toBe(hookCalled);
    expect(rendered(h)).toEqual([{ t: "rendered", reqId: 3, ok: false, finalUrl: null, status: null, html: null, truncated: false, error }]);
  });

  it("drops answers that are STOPPED or arrive after the session ended", async () => {
    const stopped = await ready({ autoExit: true, render: () => Promise.resolve(failure(STOPPED)) });
    stopped.worker.send(renderMsg(1));
    await tick(0);
    expect(rendered(stopped)).toEqual([]);

    const d = deferred<RenderOutcome>();
    const late = await ready({ autoExit: true, render: () => d.promise });
    late.worker.send(renderMsg(2));
    late.worker.emit("exit", 0);
    await tick(0);
    expect(late.session.isEnded()).toBe(true);
    d.resolve(OK_RENDER);
    await tick(0);
    expect(rendered(late)).toEqual([]);
  });
});

describe("crawlSession after the end", () => {
  it("ignores late events, and a new session is unaffected", async () => {
    const a = await ready();
    a.worker.emit("exit", 0);
    await tick(0);
    const callsAtEnd = [...a.calls];
    expect(a.ends).toHaveLength(1);
    const b = await ready();
    expect(() => {
      a.worker.send(progressMsg(5));
      a.worker.send(statusMsg("done"));
      a.worker.emit("error", new Error("late"));
      a.worker.emit("exit", 1);
    }).not.toThrow();
    await tick(0);
    expect(a.calls).toEqual(callsAtEnd);
    expect(b.calls).toEqual(["ready:resolved"]);
    b.worker.send(progressMsg(2));
    expect(b.progresses).toHaveLength(1);
    expect(a.progresses).toHaveLength(0);
  });

  it("signal and kill after the end resolve at once and post nothing", async () => {
    const h = await ready();
    h.worker.emit("exit", 0);
    await tick(0);
    const posted = h.worker.posted.length;
    await h.session.signal("pause");
    await h.session.signal("stop");
    await h.session.kill();
    expect(h.worker.posted).toHaveLength(posted);
    expect(h.worker.terminated).toBe(0);
  });
});

describe("crawlSession shutdown and kill", () => {
  it("shutdown posts pause once, kills after SHUTDOWN_MS and is memoised", async () => {
    const h = await ready();
    const p1 = h.session.shutdown();
    const p2 = h.session.shutdown();
    expect(p2).toBe(p1);
    expect(h.worker.postedTypes().filter((t) => t === "pause")).toHaveLength(1);
    await tick(SHUTDOWN_MS - 1);
    expect(h.worker.terminated).toBe(0);
    await tick(1);
    expect(h.worker.terminated).toBe(1);
    await p1;
    expect(h.ends).toHaveLength(1);
  });

  it("kill() terminates at once without a message and ends interrupted", async () => {
    const h = await ready();
    const k = h.session.kill();
    await tick(0);
    await k;
    expect(h.worker.postedTypes()).toEqual(["start"]);
    expect(h.worker.terminated).toBe(1);
    expect(h.ends[0].status).toBe("interrupted");
  });
});

describe("crawlSession module", () => {
  it("does not import electron", async () => {
    vi.useRealTimers();
    const outdir = mkdtempSync(join(tmpdir(), "yt-session-"));
    const result = await build({
      entryPoints: { crawlSession: "electron/features/crawl/crawlSession.ts" }, outdir, bundle: true, platform: "node",
      format: "cjs", target: "node22", external: ["electron", "node:sqlite"], metafile: true, logLevel: "silent",
    });
    const electronImports = Object.values(result.metafile.outputs).flatMap((o) => o.imports.filter((i) => i.path === "electron").map((i) => i.path));
    expect(electronImports).toEqual([]);
  }, 30_000);
});
