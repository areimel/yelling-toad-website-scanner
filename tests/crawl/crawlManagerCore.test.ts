import { describe, expect, it } from "vitest";
import {
  buildProgress, finishedNotice, hostName, isFinal, isHttpUrl, isSettled, perSecond, pushRate, reconcilePlan, recordPatch,
  resumeError, statusOnExit, trayText, workerBundlePath, ZERO_COUNTERS,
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
  it("turns an exit without a status into failed", () => {
    expect(statusOnExit(null)).toBe("failed");
    expect(statusOnExit("paused")).toBe("paused");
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
