process.env.TZ = "Europe/Berlin";
import { describe, expect, it } from "vitest";
import { describeRule, effectiveWeekdays, nextOccurrence, upcoming } from "../../shared/jobs/recurrence";
import type { ScheduleRule } from "../../shared/jobs/types";

const rule = (r: Partial<ScheduleRule>): ScheduleRule => ({
  date: "2026-12-14", time: "09:00", repeat: "none", every: 1, weekdays: 0, endDate: null, ...r,
});
const L = (y: number, m: number, d: number, hh = 0, mm = 0): number => new Date(y, m - 1, d, hh, mm).getTime();
const MON_THU = (1 << 1) | (1 << 4);

describe("time zone", () => {
  it("applied", () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-60);
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(-120);
  });
});

describe("none", () => {
  it("runs once at date and time", () => {
    const r = rule({});
    expect(nextOccurrence(r, L(2026, 12, 1))).toBe(L(2026, 12, 14, 9));
    expect(nextOccurrence(r, L(2026, 12, 14, 9))).toBeNull();
  });
  it("is null when in the past", () => {
    expect(nextOccurrence(rule({ date: "2020-01-01" }), L(2026, 12, 10))).toBeNull();
  });
});

describe("malformed input", () => {
  it("gives null", () => {
    expect(nextOccurrence(rule({ date: "nope" }), 0)).toBeNull();
    expect(nextOccurrence(rule({ date: "2026-02-31" }), 0)).toBeNull();
    expect(nextOccurrence(rule({ time: "25:00" }), 0)).toBeNull();
    expect(nextOccurrence(rule({ time: "9:00" }), 0)).toBeNull();
    expect(nextOccurrence(rule({ repeat: "daily" }), NaN)).toBeNull();
    expect(upcoming(rule({ date: "x" }), 0, 3)).toEqual([]);
  });
});

describe("daily", () => {
  it("never runs before the start", () => {
    expect(nextOccurrence(rule({ repeat: "daily" }), L(2020, 1, 1))).toBe(L(2026, 12, 14, 9));
  });
  it("runs every N days from the date", () => {
    const r = rule({ repeat: "daily", every: 3 });
    expect(nextOccurrence(r, L(2026, 12, 14, 9))).toBe(L(2026, 12, 17, 9));
    expect(nextOccurrence(r, L(2026, 12, 15))).toBe(L(2026, 12, 17, 9));
    expect(nextOccurrence(r, L(2026, 12, 17, 8, 59))).toBe(L(2026, 12, 17, 9));
  });
  it("is strictly after", () => {
    const r = rule({ repeat: "daily" });
    expect(nextOccurrence(r, L(2026, 12, 20, 9))).toBe(L(2026, 12, 21, 9));
  });
  it("answers fast for a ten year old start", () => {
    const r = rule({ date: "2016-12-14", repeat: "daily", every: 7 });
    const t0 = Date.now();
    const n = nextOccurrence(r, L(2026, 12, 10));
    expect(Date.now() - t0).toBeLessThan(50);
    expect(n).not.toBeNull();
    expect(n as number).toBeGreaterThan(L(2026, 12, 10));
    expect(n as number).toBeLessThanOrEqual(L(2026, 12, 17, 9));
  });
});

describe("weekly", () => {
  it("runs on the chosen weekdays", () => {
    const r = rule({ repeat: "weekly", weekdays: MON_THU });
    expect(upcoming(r, L(2026, 12, 1), 4)).toEqual([L(2026, 12, 14, 9), L(2026, 12, 17, 9), L(2026, 12, 21, 9), L(2026, 12, 24, 9)]);
  });
  it("uses the start weekday when the mask is 0", () => {
    const r = rule({ repeat: "weekly" });
    expect(upcoming(r, L(2026, 12, 1), 2)).toEqual([L(2026, 12, 14, 9), L(2026, 12, 21, 9)]);
    expect(effectiveWeekdays(r)).toBe(1 << 1);
  });
  it("never runs before date and time", () => {
    // 2026-12-16 is a Wednesday; Monday of that week is before the start
    const r = rule({ date: "2026-12-16", repeat: "weekly", weekdays: MON_THU });
    expect(nextOccurrence(r, L(2020, 1, 1))).toBe(L(2026, 12, 17, 9));
  });
  it("aligns every N weeks to the Sunday-start week of the date", () => {
    // start Wed 2026-12-16; week is Sun 13 Dec..Sat 19 Dec; every 2 weeks: next week with Mon/Thu is 27 Dec week
    const r = rule({ date: "2026-12-16", repeat: "weekly", every: 2, weekdays: MON_THU });
    expect(upcoming(r, L(2020, 1, 1), 4)).toEqual([L(2026, 12, 17, 9), L(2026, 12, 28, 9), L(2026, 12, 31, 9), L(2027, 1, 11, 9)]);
  });
  it("treats Sunday as the first day of the week", () => {
    // start Sat 2026-12-19, every 2 weeks, Sun+Sat: the week of Sun 20 Dec is skipped; Sun 27 Dec starts the next one
    const r = rule({ date: "2026-12-19", repeat: "weekly", every: 2, weekdays: 1 | (1 << 6) });
    expect(upcoming(r, L(2020, 1, 1), 3)).toEqual([L(2026, 12, 19, 9), L(2026, 12, 27, 9), L(2027, 1, 2, 9)]);
  });
  it("answers fast for a ten year old start", () => {
    const r = rule({ date: "2016-12-14", repeat: "weekly", every: 3, weekdays: MON_THU });
    const t0 = Date.now();
    const n = nextOccurrence(r, L(2026, 12, 10));
    expect(Date.now() - t0).toBeLessThan(50);
    expect(n).not.toBeNull();
  });
});

describe("monthly", () => {
  it("clamps day 31 without sticking, non leap year", () => {
    const r = rule({ date: "2027-01-31", repeat: "monthly" });
    expect(upcoming(r, L(2026, 12, 1), 4)).toEqual([L(2027, 1, 31, 9), L(2027, 2, 28, 9), L(2027, 3, 31, 9), L(2027, 4, 30, 9)]);
  });
  it("clamps to 29 in a leap year", () => {
    const r = rule({ date: "2028-01-31", repeat: "monthly" });
    expect(upcoming(r, L(2028, 1, 31, 9), 2)).toEqual([L(2028, 2, 29, 9), L(2028, 3, 31, 9)]);
  });
  it("runs every N months", () => {
    const r = rule({ date: "2026-12-14", repeat: "monthly", every: 2 });
    expect(upcoming(r, L(2026, 12, 14, 9), 3)).toEqual([L(2027, 2, 14, 9), L(2027, 4, 14, 9), L(2027, 6, 14, 9)]);
  });
  it("answers fast for a ten year old start and crosses years", () => {
    const r = rule({ date: "2016-01-15", repeat: "monthly", every: 5 });
    const t0 = Date.now();
    const n = nextOccurrence(r, L(2026, 12, 10)) as number;
    expect(Date.now() - t0).toBeLessThan(50);
    expect(n).toBeGreaterThan(L(2026, 12, 10));
    expect(n).toBeLessThan(L(2027, 6, 1));
  });
});

describe("end date", () => {
  it("is inclusive and stops the series", () => {
    const r = rule({ repeat: "daily", endDate: "2026-12-16" });
    expect(upcoming(r, L(2026, 12, 1), 10)).toEqual([L(2026, 12, 14, 9), L(2026, 12, 15, 9), L(2026, 12, 16, 9)]);
    expect(nextOccurrence(r, L(2026, 12, 16, 9))).toBeNull();
  });
  it("lets a late run on the last day start", () => {
    const r = rule({ time: "23:30", repeat: "daily", endDate: "2026-12-14" });
    expect(nextOccurrence(r, L(2026, 12, 1))).toBe(L(2026, 12, 14, 23, 30));
  });
  it("applies to weekly and monthly", () => {
    expect(upcoming(rule({ repeat: "weekly", endDate: "2026-12-30" }), 0, 10)).toHaveLength(3);
    expect(upcoming(rule({ repeat: "monthly", endDate: "2027-02-14" }), 0, 10)).toHaveLength(3);
  });
});

describe("upcoming", () => {
  it("returns fewer than n when the rule ends and none for n 0", () => {
    expect(upcoming(rule({}), 0, 5)).toEqual([L(2026, 12, 14, 9)]);
    expect(upcoming(rule({ repeat: "daily" }), 0, 0)).toEqual([]);
  });
});

describe("daylight saving", () => {
  it("keeps 09:00 at 09:00 across the autumn change", () => {
    // Europe/Berlin ends DST on 2026-10-25
    const r = rule({ date: "2026-10-23", repeat: "daily" });
    const all = upcoming(r, 0, 5);
    expect(all.map((t) => new Date(t).getHours())).toEqual([9, 9, 9, 9, 9]);
    expect(all[2]! - all[1]!).toBe(25 * 3600000);
  });
  it("stays strictly increasing over a skipped hour", () => {
    // 2027-03-28 02:30 does not exist in Berlin
    const r = rule({ date: "2027-03-26", time: "02:30", repeat: "daily" });
    const all = upcoming(r, 0, 5);
    for (let i = 1; i < all.length; i++) expect(all[i]!).toBeGreaterThan(all[i - 1]!);
    expect(all).toHaveLength(5);
  });
});

describe("describeRule", () => {
  it("words each repeat", () => {
    expect(describeRule(rule({}))).toBe("Once on 14 Dec 2026 at 09:00");
    expect(describeRule(rule({ repeat: "daily" }))).toBe("Every day at 09:00");
    expect(describeRule(rule({ repeat: "daily", every: 3 }))).toBe("Every 3 days at 09:00");
    expect(describeRule(rule({ repeat: "weekly", weekdays: MON_THU }))).toBe("Every week on Mon and Thu at 09:00");
    expect(describeRule(rule({ repeat: "weekly", every: 2, weekdays: (1 << 1) | (1 << 3) | (1 << 5) }))).toBe("Every 2 weeks on Mon, Wed and Fri at 09:00");
    expect(describeRule(rule({ repeat: "weekly", weekdays: 1 | (1 << 6) | (1 << 1) }))).toBe("Every week on Mon, Sat and Sun at 09:00");
    expect(describeRule(rule({ repeat: "weekly" }))).toBe("Every week on Mon at 09:00");
    expect(describeRule(rule({ date: "2026-12-31", repeat: "monthly" }))).toBe("Every month on day 31 at 09:00");
    expect(describeRule(rule({ repeat: "monthly", every: 2 }))).toBe("Every 2 months on day 14 at 09:00");
  });
  it("appends the end date", () => {
    expect(describeRule(rule({ repeat: "daily", endDate: "2027-06-30" }))).toBe("Every day at 09:00, until 30 Jun 2027");
  });
});

describe("effectiveWeekdays", () => {
  it("is 127 for daily and 0 for none and monthly", () => {
    expect(effectiveWeekdays(rule({ repeat: "daily" }))).toBe(127);
    expect(effectiveWeekdays(rule({ repeat: "none" }))).toBe(0);
    expect(effectiveWeekdays(rule({ repeat: "monthly", weekdays: 5 }))).toBe(0);
    expect(effectiveWeekdays(rule({ repeat: "weekly", weekdays: MON_THU }))).toBe(MON_THU);
  });
});
