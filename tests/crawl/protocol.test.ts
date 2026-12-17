import { describe, expect, it } from "vitest";
import { defaultCrawlSettings, toCrawlConfig } from "../../shared/crawl/crawlSettings";
import { ALL_FETCH_TYPES } from "../../shared/crawl/fetchTypes";
import { NO_OUTPUTS } from "../../shared/crawl/outputs";
import { healSavedConfig, isCrawlConfig, isMainMessage, isWorkerMessage, type MainToWorker, type WorkerToMain } from "../../shared/crawl/protocol";

const counters = { crawled: 1, queued: 2, discovered: 3, errors: 0, issues: 4 };

const WORKER: WorkerToMain[] = [
  { t: "ready" },
  { t: "progress", counters, epoch: 7, elapsedMs: 1234 },
  { t: "status", status: "running" },
  { t: "status", status: "failed", error: "Disk full" },
  { t: "render", reqId: 1, url: "https://example.com/", timeoutMs: 20000, settleMs: 2000 },
  { t: "log", level: "warn", msg: "hello" },
];

const MAIN: MainToWorker[] = [
  {
    t: "start", crawlId: "0123456789abcdef", dbPath: "/tmp/x.db", startUrl: "https://example.com/", mode: "raw",
    config: toCrawlConfig(defaultCrawlSettings()), resume: false,
  },
  { t: "pause" },
  { t: "stop" },
  { t: "rendered", reqId: 1, ok: true, finalUrl: "https://example.com/", status: 200, html: "<p>", truncated: false, error: null },
  { t: "rendered", reqId: 2, ok: false, finalUrl: null, status: null, html: null, truncated: false, error: "Timed out" },
];

describe("worker protocol guards", () => {
  it("accept every message shape", () => {
    for (const m of WORKER) expect(isWorkerMessage(m), JSON.stringify(m)).toBe(true);
    for (const m of MAIN) expect(isMainMessage(m), JSON.stringify(m)).toBe(true);
  });

  it("reject junk", () => {
    const junk: unknown[] = [
      null, undefined, 1, "ready", [], {}, { t: "nope" },
      { t: "progress", counters, epoch: -1, elapsedMs: 0 },
      { t: "progress", counters: { ...counters, issues: "4" }, epoch: 1, elapsedMs: 0 },
      { t: "progress", epoch: 1, elapsedMs: 0 },
      { t: "status", status: "interrupted" },
      { t: "status", status: "done", error: 5 },
      { t: "render", reqId: 1.5, url: "https://x/", timeoutMs: 1, settleMs: 1 },
      { t: "render", reqId: 1, url: null, timeoutMs: 1, settleMs: 1 },
      { t: "log", level: "debug", msg: "x" },
      { t: "log", level: "info" },
    ];
    for (const m of junk) expect(isWorkerMessage(m), JSON.stringify(m)).toBe(false);
    expect(isWorkerMessage({ t: "pause" })).toBe(false);
    expect(isMainMessage({ t: "ready" })).toBe(false);
    expect(isMainMessage({ ...MAIN[0], mode: "headless" })).toBe(false);
    expect(isMainMessage({ ...MAIN[0], config: { ...toCrawlConfig(defaultCrawlSettings()), concurrency: "5" } })).toBe(false);
    expect(isMainMessage({ ...MAIN[3], html: 3 })).toBe(false);
  });
});

describe("saved configs", () => {
  const { fetchTypes: _omit, ...legacy } = toCrawlConfig(defaultCrawlSettings());

  it("a start message whose config lacks fetchTypes is refused", () => {
    expect(isMainMessage({ ...MAIN[0], config: legacy })).toBe(false);
    expect(isCrawlConfig(legacy)).toBe(false);
  });

  it("healSavedConfig fills a legacy config with everything and copies it", () => {
    const healed = healSavedConfig(legacy);
    expect(healed?.fetchTypes).toEqual(ALL_FETCH_TYPES);
    expect(healed?.fetchTypes).not.toBe(ALL_FETCH_TYPES);
    expect(healed?.fetchTypes.extensions).not.toBe(ALL_FETCH_TYPES.extensions);
    expect(isCrawlConfig(healed)).toBe(true);
  });

  it("a config saved before outputs existed resumes making nothing; a bad outputs is refused by the guard", () => {
    const full = toCrawlConfig(defaultCrawlSettings());
    const { outputs: _o, ...old } = full;
    expect(healSavedConfig(old)?.outputs).toEqual(NO_OUTPUTS);
    expect(isCrawlConfig(old)).toBe(false);
    expect(isCrawlConfig({ ...full, outputs: {} })).toBe(false);
    expect(healSavedConfig({ ...full, outputs: "x" })?.outputs).toEqual(NO_OUTPUTS);
  });

  it("healSavedConfig keeps a valid fetchTypes and refuses garbage and an invalid fetchTypes", () => {
    const full = toCrawlConfig(defaultCrawlSettings());
    expect(healSavedConfig(full)).toEqual(full);
    expect(healSavedConfig(null)).toBeNull();
    expect(healSavedConfig("x")).toBeNull();
    expect(healSavedConfig([])).toBeNull();
    expect(healSavedConfig({ ...legacy, concurrency: "5" })).toBeNull();
    expect(healSavedConfig({ ...legacy, fetchTypes: { pdf: true } })).toBeNull();
    expect(healSavedConfig({ ...legacy, fetchTypes: null })).toBeNull();
  });
});
