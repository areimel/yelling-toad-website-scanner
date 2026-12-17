import { describe, expect, it } from "vitest";
import { jobsArgs as a } from "../../electron/ipc/jobsArgs";

const ID = "0123456789abcdef";
const schedule = {
  name: "Weekly audit", url: "https://example.com", mode: "raw", enabled: true,
  date: "2026-12-14", time: "09:00", repeat: "weekly", every: 2, weekdays: 0b0010010, endDate: null,
  outputs: { reportMd: true, reportPdf: false, sitemap: { formats: ["xml", "md"], all: true } },
};

describe("jobs ipc arguments", () => {
  it("accepts a job and keeps only its fields", () => {
    expect(a.add([{ url: "example.com", mode: "rendered", source: "schedule" }])).toEqual([{ url: "example.com", mode: "rendered" }]);
  });
  it("refuses a hostile job", () => {
    for (const bad of [[], [{ url: "x".repeat(2049), mode: "raw" }], [{ url: "https://a.test", mode: "fast" }], [{ url: 5, mode: "raw" }], [null]]) {
      expect(() => a.add(bad as unknown[])).toThrow(/Invalid argument/);
    }
  });
  it("takes hold as a boolean only", () => {
    expect(a.hold([false])).toEqual([false]);
    for (const bad of [0, "true", null, undefined]) expect(() => a.hold([bad])).toThrow(/Invalid argument/);
  });
  it("accepts a new schedule (no id) and a changed one", () => {
    expect(a.schedule([schedule])[0]).toEqual({ ...schedule, id: undefined });
    expect(a.schedule([{ ...schedule, id: ID, endDate: "2027-06-30", nextRunAt: 5 }])[0]).toEqual({ ...schedule, id: ID, endDate: "2027-06-30" });
  });
  it("refuses a schedule out of shape", () => {
    const bad: Record<string, unknown>[] = [
      { ...schedule, id: "../x" }, { ...schedule, repeat: "hourly" }, { ...schedule, every: 0 }, { ...schedule, every: 100 },
      { ...schedule, every: 1.5 }, { ...schedule, weekdays: 128 }, { ...schedule, weekdays: -1 }, { ...schedule, date: "14/12/2026" },
      { ...schedule, time: "9am" }, { ...schedule, endDate: "soon" }, { ...schedule, enabled: "yes" }, { ...schedule, name: "x".repeat(121) },
      { ...schedule, url: "x".repeat(2049) }, { ...schedule, mode: "fast" },
    ];
    for (const s of bad) expect(() => a.schedule([s])).toThrow(/Invalid argument/);
  });
  it("refuses malformed outputs", () => {
    const bad: unknown[] = [
      undefined, null, "xml", { sitemap: { formats: "xml", all: true } },
      { ...schedule.outputs, sitemap: { formats: "xml", all: true } },
      { ...schedule.outputs, sitemap: { formats: ["exe"], all: true } },
      { ...schedule.outputs, reportMd: 1 },
    ];
    for (const outputs of bad) expect(() => a.schedule([{ ...schedule, outputs }])).toThrow(/Invalid argument/);
  });
  it("flattens line breaks in a schedule name", () => {
    expect(a.schedule([{ ...schedule, name: "a\nb" }])[0].name).toBe("a b");
  });
});
