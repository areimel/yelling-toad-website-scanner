import { describe, expect, it } from "vitest";
import { jobs } from "../../shared/collections/jobs";

const good = { startUrl: "https://example.com/", mode: "raw", source: "manual", scheduleId: null, lastError: "", outputs: null };
const SID = "0123456789abcdef";

describe("jobs spec", () => {
  it("is the version 1 collection with a cap of 200", () => {
    expect([jobs.name, jobs.version, jobs.max]).toEqual(["jobs", 1, 200]);
  });
  it("keeps a good record and drops unknown keys", () => {
    expect(jobs.heal({ ...good, id: "x", extra: 1 })).toEqual(good);
  });
  it("drops addresses a crawl may not start from", () => {
    for (const startUrl of ["javascript:alert(1)", "ftp://x", "https://u:p@example.com/", "", 5, undefined]) {
      expect(jobs.heal({ ...good, startUrl }), String(startUrl)).toBeNull();
    }
  });
  it("drops a bad mode", () => {
    expect(jobs.heal({ ...good, mode: "fast" })).toBeNull();
  });
  it("keeps a schedule job with a record id", () => {
    expect(jobs.heal({ ...good, source: "schedule", scheduleId: SID })).toMatchObject({ source: "schedule", scheduleId: SID });
  });
  it("makes a job with a bad scheduleId manual", () => {
    for (const scheduleId of ["nope", 5, "0123456789ABCDEF", undefined]) {
      expect(jobs.heal({ ...good, source: "schedule", scheduleId })).toMatchObject({ source: "manual", scheduleId: null });
    }
  });
  it("reads a bad source with a schedule id as schedule, and clips the error", () => {
    expect(jobs.heal({ ...good, source: "x", scheduleId: SID })?.source).toBe("schedule");
    expect(jobs.heal({ ...good, lastError: "e".repeat(500) })?.lastError).toHaveLength(200);
  });
  it("returns null for anything that is not an object", () => {
    for (const x of [undefined, null, 0, "x", true, [], [good]]) expect(jobs.heal(x)).toBeNull();
  });
});

describe("jobs spec outputs", () => {
  const spec = { reportMd: true, reportPdf: false, sitemap: { formats: ["xml"], all: false } };
  it("heals a record saved before outputs to null (read the settings)", () => {
    const { outputs: _o, ...old } = good;
    expect(jobs.heal(old)).toMatchObject({ outputs: null });
  });
  it("keeps a valid spec and heals a damaged one", () => {
    expect(jobs.heal({ ...good, outputs: spec })).toMatchObject({ outputs: spec });
    expect(jobs.heal({ ...good, outputs: { reportMd: "yes", sitemap: { formats: ["zip"] } } })).toMatchObject({
      outputs: { reportMd: false, reportPdf: false, sitemap: null },
    });
    expect(jobs.heal({ ...good, outputs: 5 })).toMatchObject({ outputs: null });
  });
});
