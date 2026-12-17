import { describe, expect, it } from "vitest";
import type { Schedule } from "../../shared/collections/schedules";
import {
  emptyForm, formError, formFromSchedule, formWeekdays, inputFromSchedule, localDate, sortSchedules, stateText,
  toInput, toggleWeekday, unitWord, weekdayOf,
} from "../../renderer/apps/jobs/scheduleFormModel";

const sched = (o: Partial<Schedule> = {}): Schedule => ({
  id: "a", name: "Site", startUrl: "https://example.com/", mode: "raw", enabled: true, date: "2026-12-14", time: "09:00",
  repeat: "weekly", every: 1, weekdays: 0b0000010, endDate: null, nextRunAt: null, lastRunAt: null, lastMissedAt: null,
  outputs: { reportMd: false, reportPdf: false, sitemap: null }, ...o,
} as Schedule);

describe("scheduleFormModel", () => {
  it("builds a blank form at the next full hour, locally", () => {
    const now = new Date(2026, 11, 10, 23, 20).getTime();
    const f = emptyForm(now);
    expect(f.date).toBe("2026-12-11");
    expect(f.time).toBe("00:00");
    expect(f.repeat).toBe("none");
    expect(localDate(now)).toBe("2026-12-10");
  });

  it("follows the start date's weekday until a day is toggled", () => {
    expect(weekdayOf("2026-12-14")).toBe(1);
    const f = { ...emptyForm(0), date: "2026-12-14" };
    expect(formWeekdays(f)).toBe(0b10);
    expect(formWeekdays({ ...f, weekdays: 0b101 })).toBe(0b101);
  });

  it("never empties the weekdays", () => {
    expect(toggleWeekday(0b10, 1)).toBe(0b10);
    expect(toggleWeekday(0b10, 3)).toBe(0b1010);
    expect(toggleWeekday(0b1010, 3)).toBe(0b10);
  });

  it("words the unit", () => {
    expect(unitWord("daily", 1)).toBe("day");
    expect(unitWord("weekly", 2)).toBe("weeks");
    expect(unitWord("monthly", 1)).toBe("month");
    expect(unitWord("none", 1)).toBe("");
  });

  it("reports errors per field", () => {
    const f = { ...emptyForm(0), url: "", repeat: "daily" as const, every: "0", ends: "on" as const, endDate: "2000-01-01", date: "2026-12-14" };
    const e = formError(f);
    expect(e.url).toBeTruthy();
    expect(e.every).toBeTruthy();
    expect(e.endDate).toBeTruthy();
    expect(e.date).toBeUndefined();
    expect(formError({ ...f, date: "2026-02-30" }).date).toBeTruthy();
    expect(toInput(f)).toBeNull();
  });

  it("builds an input", () => {
    const f = { ...emptyForm(0), url: "example.com", date: "2026-12-14", time: "09:30", repeat: "weekly" as const, every: "2", name: " Home " };
    expect(toInput(f, "x")).toEqual({
      id: "x", url: "https://example.com/", mode: "raw", name: "Home", enabled: true, date: "2026-12-14", time: "09:30",
      repeat: "weekly", every: 2, weekdays: 0b10, endDate: null,
      outputs: { reportMd: false, reportPdf: false, sitemap: null },
    });
    const once = toInput({ ...f, repeat: "none", every: "zzz", ends: "on", endDate: "bad" });
    expect(once).toMatchObject({ every: 1, weekdays: 0, endDate: null });
    expect(once).not.toHaveProperty("id");
  });

  it("round-trips a saved schedule", () => {
    const s = sched({ endDate: "2027-01-31" });
    const f = formFromSchedule(s);
    expect(f.ends).toBe("on");
    expect(toInput(f, s.id)).toEqual(inputFromSchedule(s));
    expect(inputFromSchedule(s, { enabled: false }).enabled).toBe(false);
  });

  it("carries the outputs from the schedule through the form to the input", () => {
    const outputs = { reportMd: true, reportPdf: false, sitemap: { formats: ["xml" as const], all: false } };
    const s = sched({ outputs });
    expect(formFromSchedule(s).outputs).toEqual(outputs);
    expect(toInput(formFromSchedule(s), s.id)?.outputs).toEqual(outputs);
  });

  it("sorts by next run, off last", () => {
    const list = [sched({ id: "1", name: "B", nextRunAt: null }), sched({ id: "2", name: "A", nextRunAt: 200 }), sched({ id: "3", name: "C", nextRunAt: 100 }), sched({ id: "4", name: "A2", nextRunAt: null })];
    expect(sortSchedules(list).map((s) => s.id)).toEqual(["3", "2", "4", "1"]);
  });

  it("words the state", () => {
    const now = new Date(2026, 11, 10, 8, 0).getTime();
    const next = new Date(2026, 11, 11, 9, 0).getTime();
    expect(stateText(sched({ nextRunAt: next }), now)).toEqual({ next: "Next: Tomorrow 09:00", off: false, missed: null });
    expect(stateText(sched({ enabled: false, nextRunAt: null }), now).next).toBe("Off");
    expect(stateText(sched({ nextRunAt: null }), now).next).toBe("No runs left");
    const missedAt = new Date(2026, 11, 9, 9, 0).getTime();
    expect(stateText(sched({ nextRunAt: next, lastMissedAt: missedAt, lastRunAt: missedAt - 1 }), now).missed).toBe("Missed 9 Dec 2026");
    expect(stateText(sched({ nextRunAt: next, lastMissedAt: missedAt, lastRunAt: missedAt + 1 }), now).missed).toBeNull();
  });
});
