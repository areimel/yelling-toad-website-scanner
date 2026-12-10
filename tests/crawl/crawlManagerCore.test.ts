import { describe, expect, it } from "vitest";
import { PAUSE_GRACE_MS } from "../../shared/crawl/protocol";
import {
  CLI_CRAWL_RUNNING, cliLockRefusal, protectedCrawlIds,
  buildProgress, finishedNotice, hostName, isFinal, isHttpUrl, isSettled, perSecond, pushRate, reconcilePlan, recordPatch,
  resumeError, exitStatus, trayMenuText, trayText, readyTimeoutMs, signalKillMs, SHUTDOWN_MS, DRAIN_TIMEOUT_MS, ANALYSIS_TIMEOUT_MS, ANALYSIS_SIGNAL_KILL_MS, workerBundlePath, ZERO_COUNTERS,
} from "../../electron/features/crawl/crawlManagerCore";

const A = "0123456789abcdef";
const B = "fedcba9876543210";

describe("workerBundlePath", () => {
  it("sits next to main.js", () => {
    expect(workerBundlePath("/app/dist-electron")).toBe("/app/dist-electron/crawlWorker.js");
  });
  it("moves out of the asar archive when packaged", () => {
    expect(workerBundlePath("/opt/x/resources/app.asar/dist-electron")).toBe("/opt/x/resources/app.asar.unpacked/dist-electron/crawlWorker.js");
    expect(workerBundlePath("/opt/x/resources/app.asar.unpacked/dist-electron")).toBe("/opt/x/resources/app.asar.unpacked/dist-electron/crawlWorker.js");
  });
});

describe("rate window", () => {
  it("is 0 with too little data", () => {
    expect(perSecond([])).toBe(0);
    expect(perSecond([{ t: 0, crawled: 5 }])).toBe(0);
    expect(perSecond([{ t: 0, crawled: 0 }, { t: 100, crawled: 5 }])).toBe(0);
  });
  it("measures URLs per second to one decimal", () => {
    expect(perSecond([{ t: 1000, crawled: 10 }, { t: 3000, crawled: 25 }])).toBe(7.5);
  });
  it("drops samples older than the window but keeps one as the start", () => {
    let s = pushRate([], { t: 0, crawled: 0 });
    for (const t of [1000, 2000, 6000, 7000]) s = pushRate(s, { t, crawled: t / 100 });
    expect(s.map((x) => x.t)).toEqual([2000, 6000, 7000]);
    expect(perSecond(s)).toBe(10);
  });
  it("never goes negative", () => {
    expect(perSecond([{ t: 0, crawled: 9 }, { t: 2000, crawled: 3 }])).toBe(0);
  });
});

describe("status helpers", () => {
  it("tells settled and final apart", () => {
    expect(isSettled("paused")).toBe(true);
    expect(isFinal("paused")).toBe(false);
    expect(isFinal("failed")).toBe(true);
    expect(isSettled("analysing")).toBe(false);
  });
  it.each([
    // settled, errored, killedByMain, expected
    ["paused", false, false, "paused"],
    ["done", false, true, "done"],          // finished, then killed on the way out: the worker's word stands
    ["failed", false, false, "failed"],     // the worker reported its own failure
    [null, false, true, "interrupted"],     // quit, drain or analysis kill by main
    [null, false, false, "failed"],         // died on its own (non-zero exit, no message)
    [null, true, false, "failed"],          // error event, out of memory included
    [null, true, true, "failed"],           // an error beats a later kill
  ] as const)("exit with settled=%s errored=%s killedByMain=%s is %s", (settled, errored, killedByMain, want) => {
    expect(exitStatus({ settled, errored, killedByMain })).toBe(want);
  });
  it("patches the record, with finishedAt only at the end", () => {
    const c = { ...ZERO_COUNTERS, crawled: 7, issues: 3 };
    expect(recordPatch("running", c, 99)).toEqual({ status: "running", urlCount: 7, issueCount: 3 });
    expect(recordPatch("done", c, 99)).toEqual({ status: "done", urlCount: 7, issueCount: 3, finishedAt: 99 });
    expect(recordPatch("paused", c, 99)).not.toHaveProperty("finishedAt");
  });
  it("reports a rate only while running", () => {
    const base = { crawlId: A, counters: ZERO_COUNTERS, elapsedMs: 1, epoch: 2, samples: [{ t: 0, crawled: 0 }, { t: 1000, crawled: 4 }] };
    expect(buildProgress({ ...base, status: "running" }).perSecond).toBe(4);
    expect(buildProgress({ ...base, status: "paused" }).perSecond).toBe(0);
  });
});

describe("texts", () => {
  const p = buildProgress({ crawlId: A, status: "running", counters: { crawled: 1, queued: 4, discovered: 5, errors: 0, issues: 2 }, elapsedMs: 0, epoch: 0, samples: [] });
  it("tray text only while working", () => {
    expect(trayText(p)).toBe("Crawl: 1 crawled, 4 queued");
    expect(trayText({ ...p, status: "analysing" })).toBe("Crawl: analysing");
    expect(trayText({ ...p, status: "done" })).toBeNull();
    expect([trayMenuText(p), trayMenuText({ ...p, crawled: 900 })]).toEqual(["Crawl: running", "Crawl: running"]);
    expect(trayMenuText({ ...p, status: "analysing" })).toBe("Crawl: analysing");
    expect(trayMenuText({ ...p, status: "paused" })).toBeNull();
  });
  it("notice", () => {
    expect(finishedNotice("example.com", p)).toEqual({ title: "Crawl finished", body: "example.com: 1 URL, 2 issues" });
  });
  it("host name", () => {
    expect(hostName("https://example.com:8080/a")).toBe("example.com:8080");
    expect(hostName("nonsense")).toBe("Crawl");
  });
});

describe("resumeError", () => {
  it("allows paused and interrupted crawls that have a file", () => {
    expect(resumeError("paused", true)).toBeNull();
    expect(resumeError("interrupted", true)).toBeNull();
  });
  it("explains the refusals", () => {
    expect(resumeError(undefined, true)).toMatch(/no longer exists/);
    expect(resumeError("done", true)).toMatch(/paused or interrupted/);
    expect(resumeError("running", true)).toMatch(/paused or interrupted/);
    expect(resumeError("paused", false)).toMatch(/data is missing/);
  });
});

describe("isHttpUrl", () => {
  it("accepts http and https only", () => {
    expect(isHttpUrl("http://a.test/")).toBe(true);
    expect(isHttpUrl("https://a.test/")).toBe(true);
    for (const bad of ["file:///etc/passwd", "javascript:alert(1)", "mailto:a@b.c", "ftp://a", "", "a.test"]) expect(isHttpUrl(bad)).toBe(false);
  });
});

describe("reconcilePlan", () => {
  it("interrupts running and analysing records and reports strays", () => {
    const plan = reconcilePlan(
      [{ id: A, status: "running" }, { id: B, status: "analysing" }, { id: "1111111111111111", status: "done" }, { id: "2222222222222222", status: "paused" }],
      [`${A}.db`, `${B}.db`, `${B}.db-wal`, "3333333333333333.db", "notes.txt", "1111111111111111.db"],
    );
    expect(plan.interrupt).toEqual([A, B]);
    expect(plan.missingFiles).toEqual(["2222222222222222"]);
    expect(plan.orphanFiles).toEqual(["3333333333333333.db"]);
  });
});

describe("lifecycle timers", () => {
  it("gives a resume longer to get ready than a fresh start", () => {
    expect(readyTimeoutMs(false)).toBe(15_000);
    expect(readyTimeoutMs(true)).toBe(60_000);
  });
  it("kills an analysing worker quickly on stop or pause, but lets a draining one finish", () => {
    expect(signalKillMs("analysing")).toBe(ANALYSIS_SIGNAL_KILL_MS);
    expect(signalKillMs("running")).toBe(DRAIN_TIMEOUT_MS);
  });
  it("lets quit wait for the engine's pause grace and a second", () => {
    expect(SHUTDOWN_MS).toBeGreaterThanOrEqual(PAUSE_GRACE_MS + 1000);
  });
});

describe("sharing the data folder with the command line tool", () => {
  const cli = { pid: 1, owner: "cli" as const, crawlId: A, at: 1 };
  it("leaves the crawl a live CLI lock names alone at startup, and only that one", () => {
    const recs = [{ id: A, status: "running" as const }, { id: B, status: "running" as const }];
    expect(reconcilePlan(recs, [`${A}.db`, `${B}.db`], protectedCrawlIds(cli)).interrupt).toEqual([B]);
    expect(reconcilePlan(recs, [`${A}.db`, `${B}.db`]).interrupt).toEqual([A, B]);
  });
  it("protects nothing without a CLI holder or without a crawl id", () => {
    expect(protectedCrawlIds(null)).toEqual([]);
    expect(protectedCrawlIds({ ...cli, owner: "app" })).toEqual([]);
    expect(protectedCrawlIds({ ...cli, crawlId: null })).toEqual([]);
  });
  it("refuses app actions only while the CLI holds the lock", () => {
    expect(cliLockRefusal(cli)).toBe(CLI_CRAWL_RUNNING);
    expect(cliLockRefusal({ owner: "app" })).toBeNull();
    expect(cliLockRefusal(null)).toBeNull();
    expect(CLI_CRAWL_RUNNING).toMatch(/^A crawl is running in the command line tool\./);
  });
});
