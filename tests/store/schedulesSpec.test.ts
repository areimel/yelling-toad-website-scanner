import { describe, expect, it } from "vitest";
import { schedules } from "../../shared/collections/schedules";

const good = {
  name: "Weekly", startUrl: "https://example.com/", mode: "raw", enabled: true,
  date: "2026-12-14", time: "09:30", repeat: "weekly", every: 2, weekdays: 0b0101010, endDate: "2027-01-31",
  nextRunAt: 1_800_000_000_000, lastRunAt: 1_700_000_000_000, lastMissedAt: null,
  outputs: { reportMd: false, reportPdf: false, sitemap: null },
};

describe("schedules spec", () => {
  it("is the version 1 collection with a cap of 200", () => {
    expect([schedules.name, schedules.version, schedules.max]).toEqual(["schedules", 1, 200]);
  });
  it("keeps a good record and drops unknown keys", () => {
    expect(schedules.heal({ ...good, id: "x", extra: 1 })).toEqual(good);
  });
  it("trims the name; an empty one is unusable", () => {
    expect(schedules.heal({ ...good, name: "  a  " })?.name).toBe("a");
    expect(schedules.heal({ ...good, name: "   " })).toBeNull();
    expect(schedules.heal({ ...good, name: "n".repeat(300) })?.name).toHaveLength(120);
  });
  it("drops bad addresses", () => {
    for (const startUrl of ["javascript:alert(1)", "ftp://x", "https://u:p@example.com/", undefined]) {
      expect(schedules.heal({ ...good, startUrl }), String(startUrl)).toBeNull();
    }
  });
  it("clamps every to 1..99", () => {
    expect(schedules.heal({ ...good, every: 0 })?.every).toBe(1);
    expect(schedules.heal({ ...good, every: 500 })?.every).toBe(99);
    expect(schedules.heal({ ...good, every: "x" })?.every).toBe(1);
  });
  it("masks weekdays to 0..127", () => {
    expect(schedules.heal({ ...good, weekdays: 255 })?.weekdays).toBe(127);
    expect(schedules.heal({ ...good, weekdays: -3 })?.weekdays).toBeGreaterThanOrEqual(0);
    expect(schedules.heal({ ...good, weekdays: "x" })?.weekdays).toBe(0);
  });
  it("drops a bad date, time, repeat or mode", () => {
    for (const bad of [{ date: "2026-13-40" }, { date: "tomorrow" }, { time: "25:00" }, { time: "9:5" }, { repeat: "hourly" }, { mode: "fast" }]) {
      expect(schedules.heal({ ...good, ...bad }), JSON.stringify(bad)).toBeNull();
    }
  });
  it("reads a bad end date and bad stamps as null", () => {
    expect(schedules.heal({ ...good, endDate: "x", nextRunAt: -1, lastRunAt: "x" })).toMatchObject({ endDate: null, nextRunAt: null, lastRunAt: null });
  });
  it("defaults enabled to true", () => {
    expect(schedules.heal({ ...good, enabled: undefined })?.enabled).toBe(true);
    expect(schedules.heal({ ...good, enabled: false })?.enabled).toBe(false);
  });
  it("returns null for anything that is not an object", () => {
    for (const x of [undefined, null, 0, "x", [], [good]]) expect(schedules.heal(x)).toBeNull();
  });
});

describe("schedules spec outputs", () => {
  it("heals a record saved before outputs to none", () => {
    const { outputs: _o, ...old } = good;
    expect(schedules.heal(old)).toEqual(good);
  });
  it("keeps a valid spec and heals a damaged one to none", () => {
    const outputs = { reportMd: true, reportPdf: true, sitemap: { formats: ["xml", "csv"], all: true } };
    expect(schedules.heal({ ...good, outputs })?.outputs).toEqual(outputs);
    expect(schedules.heal({ ...good, outputs: "x" })?.outputs).toEqual(good.outputs);
  });
});
