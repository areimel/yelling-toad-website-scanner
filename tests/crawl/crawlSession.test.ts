// The crawl session's lifecycle against a fake worker: ready, timeouts, status handling, signals, exit mapping.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_WORKER_LOG_LINES, NOT_IN_TIME, STOPPED_EARLY, TERMINATE_GRACE_MS, UNEXPECTED_EXIT,
} from "../../electron/features/crawl/crawlSession";
import {
  ANALYSIS_SIGNAL_KILL_MS, ANALYSIS_TIMEOUT_MS, DRAIN_TIMEOUT_MS, READY_TIMEOUT_MS, RESUME_READY_TIMEOUT_MS,
} from "../../electron/features/crawl/crawlManagerCore";
import { START, harness, progressMsg, statusMsg, type Harness } from "./fakeWorker";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** A started session whose worker has said ready. */
async function readyHarness(autoExit = true): Promise<Harness> {
  const h = harness({ autoExit });
  h.worker.send({ t: "ready" });
  await tick(0);
  return h;
}

describe("crawlSession start and ready", () => {
  it("spawns with workerData and a 2 GB heap, then posts start", () => {
    const h = harness();
    expect(h.spawn).toHaveBeenCalledTimes(1);
    const [path, opts] = h.spawn.mock.calls[0] as [string, { workerData: unknown; resourceLimits: { maxOldGenerationSizeMb: number } }];
    expect(path).toBe("/bundle/crawlWorker.js");
    expect(opts.workerData).toEqual(START);
    expect(opts.resourceLimits.maxOldGenerationSizeMb).toBe(2048);
    expect(h.worker.posted[0]).toEqual(START);
    expect(h.calls).toEqual([]);
  });

  it("ready resolves and clears the ready timer", async () => {
    const h = await readyHarness();
    expect(h.session.isReady()).toBe(true);
    expect(h.calls).toEqual(["ready:resolved"]);
    await tick(READY_TIMEOUT_MS * 2);
    expect(h.worker.terminated).toBe(0);
    expect(h.session.isEnded()).toBe(false);
  });

  it("a ready timeout terminates, waits for the thread, ends, then rejects", async () => {
    const h = harness();
    await tick(READY_TIMEOUT_MS - 1);
    expect(h.worker.terminated).toBe(0);
    await tick(1);
    expect(h.worker.terminated).toBe(1);
    await tick(TERMINATE_GRACE_MS * 2);
    expect(h.calls).toEqual([]);
    expect(h.session.isEnded()).toBe(false);
    h.worker.finishTerminate();
    await tick(0);
    expect(h.calls).toEqual(["end", `ready:rejected:${NOT_IN_TIME}`]);
    expect(h.ends[0].started).toBe(false);
    await expect(h.session.ended).resolves.toBe(h.ends[0]);
  });

  it("a resume waits RESUME_READY_TIMEOUT_MS", async () => {
    const h = harness({ start: { resume: true } });
    await tick(READY_TIMEOUT_MS + 1000);
    expect(h.worker.terminated).toBe(0);
    await tick(RESUME_READY_TIMEOUT_MS - READY_TIMEOUT_MS - 1000);
    expect(h.worker.terminated).toBe(1);
  });

  it("an exit before ready ends, then rejects STOPPED_EARLY, with no status applied", async () => {
    const h = harness();
    h.worker.emit("exit", 1);
    await tick(0);
    expect(h.calls).toEqual(["end", `ready:rejected:${STOPPED_EARLY}`]);
    expect(h.statuses).toEqual([]);
    expect(h.ends[0].started).toBe(false);
  });

  it("a failed status before ready is applied; the exit still rejects generically", async () => {
    const h = harness();
    h.worker.send(statusMsg("failed", "This crawl's data is damaged"));
    h.worker.emit("exit", 1);
    await tick(0);
    expect(h.statuses).toHaveLength(1);
    expect(h.statuses[0]).toMatchObject({ status: "failed", error: "This crawl's data is damaged" });
    expect(h.logs).toHaveLength(1);
    expect(h.logs[0].level).toBe("warn");
    expect(h.logs[0].msg).toContain("This crawl's data is damaged");
    expect(h.calls).toEqual(["log:warn", "status:failed", "end", `ready:rejected:${STOPPED_EARLY}`]);
    expect(h.ends[0]).toMatchObject({ started: false, status: "failed", error: "This crawl's data is damaged" });
  });
});

describe("crawlSession messages", () => {
  it("drops invalid messages and logs once", async () => {
    const h = await readyHarness();
    h.calls.length = 0;
    h.worker.send({ t: "nope" });
    h.worker.send("text");
    h.worker.send({ t: "progress" });
    expect(h.calls).toEqual(["log:warn"]);
    expect(h.progresses).toEqual([]);
    expect(h.statuses).toEqual([]);
  });

  it("progress updates counters, epoch, elapsed and rate", async () => {
    const h = await readyHarness();
    h.worker.send(progressMsg(0, 1, 100));
    await tick(1000);
    h.worker.send(progressMsg(10, 2, 1100));
    expect(h.progresses).toHaveLength(2);
    const p = h.progresses[1];
    expect(p).toMatchObject({ crawlId: START.crawlId, status: "running", crawled: 10, epoch: 2, elapsedMs: 1100, perSecond: 10 });
    expect(h.session.epoch()).toBe(2);
    expect(h.session.progress()).toEqual(p);
    expect(h.session.status()).toBe("running");
  });

  it("caps worker log lines at 200 and keeps their levels", async () => {
    const h = await readyHarness();
    const levels = ["info", "warn", "error"] as const;
    for (let i = 0; i < 250; i++) h.worker.send({ t: "log", level: levels[i % 3], msg: `line ${i}` });
    const lines = h.logs.filter((l) => l.msg.startsWith("line "));
    expect(lines).toHaveLength(MAX_WORKER_LOG_LINES);
    expect(lines[0]).toEqual({ level: "info", msg: "line 0" });
    expect(lines[4]).toEqual({ level: "warn", msg: "line 4" });
    expect(lines[199]).toEqual({ level: "warn", msg: "line 199" });
  });

  it("a settled status wins at exit", async () => {
    const h = await readyHarness();
    h.worker.send(statusMsg("done"));
    h.worker.emit("exit", 0);
    await tick(0);
    expect(h.statuses.map((s) => s.status)).toEqual(["done"]);
    expect(h.ends[0]).toMatchObject({ started: true, status: "done", error: null });
  });
});

describe("crawlSession signals and kills", () => {
  it("analysing arms a 10-minute kill, then the exit applies interrupted", async () => {
    const h = await readyHarness();
    h.worker.send(statusMsg("analysing"));
    await tick(ANALYSIS_TIMEOUT_MS - 1);
    expect(h.worker.terminated).toBe(0);
    await tick(1);
    expect(h.worker.terminated).toBe(1);
    expect(h.statuses.map((s) => s.status)).toEqual(["analysing", "interrupted"]);
    expect(h.ends[0].status).toBe("interrupted");
  });

  it("pause while running posts pause, kills after DRAIN_TIMEOUT_MS and resolves on exit", async () => {
    const h = await readyHarness();
    let resolved = false;
    void h.session.signal("pause").then(() => { resolved = true; });
    expect(h.worker.postedTypes()).toEqual(["start", "pause"]);
    await tick(DRAIN_TIMEOUT_MS - 1);
    expect(h.worker.terminated).toBe(0);
    expect(resolved).toBe(false);
    await tick(1);
    expect(h.worker.terminated).toBe(1);
    expect(resolved).toBe(true);
    expect(h.ends[0].status).toBe("interrupted");
  });

  it("stop during analysing kills after ANALYSIS_SIGNAL_KILL_MS", async () => {
    const h = await readyHarness();
    h.worker.send(statusMsg("analysing"));
    void h.session.signal("stop");
    expect(h.worker.postedTypes()).toEqual(["start", "stop"]);
    await tick(ANALYSIS_SIGNAL_KILL_MS - 1);
    expect(h.worker.terminated).toBe(0);
    await tick(1);
    expect(h.worker.terminated).toBe(1);
    expect(h.ends[0].status).toBe("interrupted");
  });

  it("stop, then analysing, re-arms the kill to the full 10 minutes", async () => {
    const h = await readyHarness();
    void h.session.signal("stop");
    h.worker.send(statusMsg("analysing"));
    await tick(DRAIN_TIMEOUT_MS);
    expect(h.worker.terminated).toBe(0);
    await tick(ANALYSIS_TIMEOUT_MS - DRAIN_TIMEOUT_MS - 1);
    expect(h.worker.terminated).toBe(0);
    await tick(1);
    expect(h.worker.terminated).toBe(1);
  });

  it("a terminate with no exit event ends the run by hand after TERMINATE_GRACE_MS, once", async () => {
    const h = await readyHarness(false);
    const done = h.session.signal("stop");
    await tick(DRAIN_TIMEOUT_MS);
    expect(h.worker.terminated).toBe(1);
    expect(h.ends).toHaveLength(0);
    await tick(TERMINATE_GRACE_MS);
    await done;
    expect(h.ends).toHaveLength(1);
    expect(h.ends[0].status).toBe("interrupted");
    const before = [...h.calls];
    h.worker.emit("exit", 1);
    await tick(0);
    expect(h.calls).toEqual(before);
    expect(h.ends).toHaveLength(1);
  });

  it.each([
    ["an error event", "error", "failed", UNEXPECTED_EXIT],
    ["a kill by main", "killed", "interrupted", null],
    ["a plain exit", "plain", "failed", UNEXPECTED_EXIT],
  ] as const)("exit mapping: %s", async (_name, how, status, error) => {
    const h = await readyHarness();
    if (how === "error") { h.worker.emit("error", new Error("out of memory")); h.worker.emit("exit", 1); }
    if (how === "killed") { void h.session.signal("pause", 1000); await tick(1000); }
    if (how === "plain") h.worker.emit("exit", 0);
    await tick(0);
    expect(h.statuses.at(-1)).toMatchObject({ status });
    expect(h.statuses.at(-1)?.error ?? null).toBe(error);
    expect(h.ends[0]).toMatchObject({ status, error });
  });
});
