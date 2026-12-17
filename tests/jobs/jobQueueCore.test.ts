import { describe, expect, it } from "vitest";
import type { Job } from "../../shared/collections/jobs";
import { clipError, holdAfter, isBusyRefusal, MAX_PARALLEL, pickStartable } from "../../electron/features/jobs/jobQueueCore";
import { ALREADY_RUNNING, CLI_CRAWL_RUNNING } from "../../electron/features/crawl/crawlManagerCore";

const job = (id: string, lastError = ""): Job => ({
  id, createdAt: 1, updatedAt: 1, startUrl: `https://${id}.test/`, mode: "raw", source: "manual", scheduleId: null, lastError, outputs: null,
});
const base = { jobs: [job("a"), job("b")], running: 0, maxParallel: MAX_PARALLEL, held: false, suspended: false, cliBusy: false };

describe("pickStartable", () => {
  it("takes the first job", () => expect(pickStartable(base)?.id).toBe("a"));
  it("skips jobs with an error", () => expect(pickStartable({ ...base, jobs: [job("a", "x"), job("b")] })?.id).toBe("b"));
  it("is null when only failed jobs wait or none do", () => {
    expect(pickStartable({ ...base, jobs: [job("a", "x")] })).toBeNull();
    expect(pickStartable({ ...base, jobs: [] })).toBeNull();
  });
  it("is null while held, suspended, busy or full", () => {
    expect(pickStartable({ ...base, held: true })).toBeNull();
    expect(pickStartable({ ...base, suspended: true })).toBeNull();
    expect(pickStartable({ ...base, cliBusy: true })).toBeNull();
    expect(pickStartable({ ...base, running: 1 })).toBeNull();
  });
  it("allows more when maxParallel is larger", () => expect(pickStartable({ ...base, running: 1, maxParallel: 2 })?.id).toBe("a"));
});

describe("holdAfter", () => {
  it("holds after a pause, and after an interruption (a pause during analysis ends that way)", () => {
    expect(holdAfter("paused")).toBe("paused");
    expect(holdAfter("interrupted")).toBe("paused");
    for (const s of ["done", "stopped", "failed", "running"] as const) expect(holdAfter(s)).toBeNull();
    expect(holdAfter(null)).toBeNull();
  });
});

describe("isBusyRefusal", () => {
  it("knows the two busy texts", () => {
    expect(isBusyRefusal(ALREADY_RUNNING)).toBe(true);
    expect(isBusyRefusal(CLI_CRAWL_RUNNING)).toBe(true);
    expect(isBusyRefusal("Could not reach it")).toBe(false);
  });
});

describe("clipError", () => {
  it("makes one line", () => expect(clipError("a\n b\t c")).toBe("a b c"));
  it("clips to 200", () => {
    const c = clipError("x".repeat(500));
    expect(c.length).toBe(200);
  });
  it("keeps short text", () => expect(clipError("short")).toBe("short"));
});
