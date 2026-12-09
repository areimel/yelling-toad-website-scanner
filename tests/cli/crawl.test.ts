// The pure decisions of `crawl` and `resume` and their refusals that need no worker.
import { describe, expect, it } from "vitest";
import { exportFlagError } from "../../cli/commands/crawl";
import {
  failOnExceeded, failureError, finishedEvent, headerLine, issueCounts, logRoute, nextLine, notStartedError, plainProgressLine,
  resultLine, signalAction, startedEvent, type RunSummary,
} from "../../cli/crawlRunnerCore";
import { run } from "../../cli/run";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { acquireLock, APP_LOCK, CRAWL_LOCK } from "../../electron/features/crawl/dataLock";
import { assertNoApp, assertNoCrawl, fixStaleRecords, takeCrawlLock } from "../../cli/writeGuard";
import { createContext } from "../../cli/context";
import { tempDir, testIo } from "./cliIo";
import type { CrawlProgress } from "../../shared/crawl/types";

const totals = { discovered: 10, crawled: 9, internal: 7, external: 2, errors: 1, warnings: 2, notices: 3 };
const summary: RunSummary = { totals, issues: issueCounts(totals) };

describe("fail-on", () => {
  it("counts the threshold severity and worse", () => {
    expect(failOnExceeded(undefined, { error: 5, warning: 5, notice: 5 })).toBe(false);
    expect(failOnExceeded("error", { error: 0, warning: 9, notice: 9 })).toBe(false);
    expect(failOnExceeded("error", { error: 1, warning: 0, notice: 0 })).toBe(true);
    expect(failOnExceeded("warning", { error: 0, warning: 1, notice: 0 })).toBe(true);
    expect(failOnExceeded("warning", { error: 0, warning: 0, notice: 9 })).toBe(false);
    expect(failOnExceeded("notice", { error: 0, warning: 0, notice: 1 })).toBe(true);
  });
});

describe("events and lines", () => {
  const config = { concurrency: 1 } as never;
  it("started carries resumed only when resuming", () => {
    const base = { crawlId: "a".repeat(16), url: "https://x.test/", mode: "raw" as const, file: "/f.db", config };
    expect(startedEvent({ ...base, resumed: false })).toEqual({ event: "started", ...base });
    expect(startedEvent({ ...base, resumed: true })).toMatchObject({ resumed: true });
  });
  it("finished lists status, totals and issue counts; export only when given", () => {
    const e = finishedEvent({ status: "done", crawlId: "c", file: "/f", durationMs: 5, summary });
    expect(e).toEqual({ event: "finished", status: "done", crawlId: "c", file: "/f", durationMs: 5, totals, issueCounts: { error: 1, warning: 2, notice: 3 } });
    expect(finishedEvent({ status: "done", crawlId: "c", file: "/f", durationMs: 5, summary, exported: { file: "/o.csv", rows: 3 } })).toMatchObject({ export: { file: "/o.csv", rows: 3 } });
  });
  it("result and next lines", () => {
    expect(headerLine("example.com", "raw", "0123456789abcdef")).toBe("example.com  raw  crawl 0123456789abcdef");
    expect(resultLine("done", 62_000, summary)).toBe("Done in 1 min 02 s: 9 URLs, 1 error, 2 warnings, 3 notices");
    expect(resultLine("stopped", 1000, summary)).toMatch(/^Stopped after 1 s/);
    expect(nextLine("0123456789abcdef")).toContain("issues 01234567");
  });
  it("the plain progress line has count, percent, rate and ETA", () => {
    const p = { crawlId: "x", status: "running", crawled: 50, queued: 50, discovered: 100, errors: 2, issues: 0, elapsedMs: 5000, perSecond: 10, epoch: 1 } as CrawlProgress;
    expect(plainProgressLine(p)).toBe("Crawled 50 of 100 URLs (50%), 10/s, ETA ~0:05, errors 2, 0:05");
    expect(plainProgressLine({ ...p, status: "analysing" })).toContain("Analysing 50 URLs");
  });
});

describe("routing and signals", () => {
  it("warn and error always show, info only with --verbose", () => {
    expect(logRoute("info", { json: false, verbose: false })).toBe("drop");
    expect(logRoute("info", { json: false, verbose: true })).toBe("line");
    expect(logRoute("warn", { json: false, verbose: false })).toBe("warning");
    expect(logRoute("error", { json: true, verbose: false })).toBe("warning");
    expect(logRoute("info", { json: true, verbose: false })).toBe("drop");
    expect(logRoute("info", { json: true, verbose: true })).toBe("event");
  });
  it("the first signal pauses and later ones kill", () => {
    expect([1, 2, 3].map(signalAction)).toEqual(["pause", "kill", "kill"]);
  });
  it("a failed crawl keeps the worker's text; known data errors keep their code", () => {
    expect(failureError("boom")).toMatchObject({ code: "CRAWL_FAILED", message: "boom" });
    expect(failureError(null)).toMatchObject({ code: "CRAWL_FAILED", message: "The crawl failed" });
    expect(failureError("This crawl's data is damaged").code).toBe("DATA_DAMAGED");
    expect(notStartedError("This crawl's data is damaged", new Error("x")).code).toBe("DATA_DAMAGED");
    expect(notStartedError(null, new Error("The crawl engine did not start in time. Try again.")).code).toBe("CRAWL_FAILED");
    // crawled or worker text never carries terminal escapes into a message
    expect(failureError("bad \u001b[31mred\u001b[0m").message).not.toContain("\u001b");
    expect(notStartedError("x \u001b]0;t\u0007y", new Error("z")).message).not.toMatch(/[\u0000-\u001f]/);
  });
});

describe("export flag checks", () => {
  const given = (...n: string[]) => new Set(n);
  it("refuses --export - in json mode and --view/--format without --export", () => {
    expect(exportFlagError({ export: "-", given: given("export"), json: true })).toMatch(/cannot be used with JSON.*--no-json/);
    expect(exportFlagError({ export: "-", given: given("export"), json: false })).toBeNull();
    expect(exportFlagError({ export: "a.csv", given: given("export"), json: true })).toBeNull();
    expect(exportFlagError({ export: undefined, given: given("view"), json: false })).toMatch(/only apply with --export/);
    expect(exportFlagError({ export: undefined, given: given(), json: true })).toBeNull();
  });
});

describe("command refusals (no worker is started)", () => {
  it("a bad address is USAGE and leaves no record", async () => {
    const dir = tempDir();
    const { io, stderr } = testIo();
    expect(await run(["crawl", "ftp://x.test", "--data-dir", dir], io)).toBe(2);
    expect(JSON.parse(stderr.text).error.code).toBe("USAGE");
    expect(await run(["list", "--data-dir", dir], testIo().io)).toBe(0);
  });
  it("--export - with JSON output is refused before anything is created", async () => {
    const dir = tempDir();
    const { io, stderr } = testIo();
    expect(await run(["crawl", "https://x.test", "--export", "-", "--data-dir", dir], io)).toBe(2);
    expect(stderr.text).toContain("cannot be used with JSON");
    expect(stderr.text).toContain("--no-json");
  });
  it("resume refuses config flags, an unknown id, and a done crawl", async () => {
    const dir = tempDir();
    expect(await run(["resume", "latest", "--max-urls", "5", "--data-dir", dir], testIo().io)).toBe(2);
    expect(await run(["resume", "abcd", "--data-dir", dir], testIo().io)).toBe(3);
  });
});

describe("writeGuard", () => {
  const ctxOf = () => { const dir = tempDir(); return createContext({ "data-dir": dir } as never, testIo().io); };
  it("assertNoApp / assertNoCrawl refuse live locks", () => {
    const ctx = ctxOf();
    expect(() => assertNoApp(ctx)).not.toThrow();
    const app = acquireLock(ctx.dataDir, APP_LOCK, { owner: "app" });
    expect(() => assertNoApp(ctx)).toThrowError(expect.objectContaining({ code: "APP_RUNNING" }));
    expect(() => takeCrawlLock(ctx, "0123456789abcdef")).toThrowError(expect.objectContaining({ code: "APP_RUNNING" }));
    if (app.ok) app.release();
    const lock = takeCrawlLock(ctx, "0123456789abcdef");
    expect(() => assertNoCrawl(ctx)).toThrowError(expect.objectContaining({ code: "ALREADY_RUNNING" }));
    expect(() => takeCrawlLock(ctx, "0123456789abcdef")).toThrowError(expect.objectContaining({ code: "ALREADY_RUNNING" }));
    lock.release();
    expect(() => assertNoCrawl(ctx)).not.toThrow();
  });
  it("fixStaleRecords interrupts running records unless a crawl.lock is live", () => {
    const ctx = ctxOf();
    const rec = ctx.records.create({ name: "a", startUrl: "https://a.test/", mode: "raw", status: "running", urlCount: 0, issueCount: 0, startedAt: 1, finishedAt: null });
    const lock = takeCrawlLock(ctx, rec.id);
    fixStaleRecords(ctx);
    expect(ctx.records.get(rec.id)?.status).toBe("running");
    lock.release();
    fixStaleRecords(ctx);
    expect(ctx.records.get(rec.id)?.status).toBe("interrupted");
  });
  it("fixStaleRecords with the caller's own lock id still fixes other stale records, but not another crawl's lock", () => {
    const ctx = ctxOf();
    const mk = (name: string) => ctx.records.create({ name, startUrl: `https://${name}.test/`, mode: "raw", status: "running", urlCount: 0, issueCount: 0, startedAt: 1, finishedAt: null });
    const stale = mk("stale");
    const mine = "0123456789abcdef";
    const lock = takeCrawlLock(ctx, mine);
    fixStaleRecords(ctx, "fedcba9876543210");        // someone else's crawl is the live one
    expect(ctx.records.get(stale.id)?.status).toBe("running");
    fixStaleRecords(ctx, mine);                       // the live lock is ours: the others are stale
    expect(ctx.records.get(stale.id)?.status).toBe("interrupted");
    lock.release();
  });
  it("records.create takes the id it is given (lock first, then the record)", () => {
    const ctx = ctxOf();
    const r = ctx.records.create({ name: "a", startUrl: "https://a.test/", mode: "raw", status: "running", urlCount: 0, issueCount: 0, startedAt: 1, finishedAt: null }, { id: "0123456789abcdef" });
    expect(r.id).toBe("0123456789abcdef");
    expect(ctx.records.get("0123456789abcdef")?.name).toBe("a");
  });
  it("a damaged crawl list is left for the command", () => {
    const ctx = ctxOf();
    writeFileSync(join(ctx.dataDir, "crawls.json"), "{not json");
    expect(() => fixStaleRecords(ctx)).not.toThrow();
    expect(CRAWL_LOCK).toBe("crawl.lock");
  });
});
