import { NO_OUTPUTS } from "../../shared/crawl/outputs";
import { describe, expect, it } from "vitest";
import type { Schedule } from "../../shared/collections/schedules";
import type { ScheduleInput, ScheduleRule } from "../../shared/jobs/types";
import {
  buildScheduleFields, duePlan, MISSED_AFTER_MS, reconcilePlan, type NextFn,
} from "../../electron/features/jobs/scheduleRunnerCore";

const H = 3_600_000;
const MIN = 60_000;
const T0 = Date.parse("2026-12-10T09:00:00Z");

/** A fake recurrence: runs at the rule's date and time (UTC), then every `every` hours; none repeats once. */
const fakeNext: NextFn = (rule: ScheduleRule, after) => {
  const first = Date.parse(`${rule.date}T${rule.time}:00Z`);
  const end = rule.endDate ? Date.parse(`${rule.endDate}T23:59:59Z`) : Infinity;
  let at = first;
  if (first <= after) {
    if (rule.repeat === "none") return null;
    at = first + Math.ceil((after - first + 1) / (rule.every * H)) * rule.every * H;
  }
  return at > end ? null : at;
};

const make = (over: Partial<Schedule> = {}): Schedule => ({
  id: "s1", createdAt: 0, updatedAt: 0,
  name: "Site", startUrl: "https://example.com/", mode: "raw", enabled: true, outputs: { ...NO_OUTPUTS },
  date: "2026-12-10", time: "09:00", repeat: "daily", every: 24, weekdays: 0, endDate: null,
  nextRunAt: T0, lastRunAt: null, lastMissedAt: null, ...over,
});
const none = new Set<string>();

describe("duePlan", () => {
  it("runs on time and moves on", () => {
    const [a] = duePlan([make()], T0, none, fakeNext);
    expect(a.action).toBe("run");
    expect(a.patch).toEqual({ nextRunAt: T0 + 24 * H, lastRunAt: T0 });
  });
  it("runs within the grace", () => {
    const now = T0 + MISSED_AFTER_MS;
    const [a] = duePlan([make()], now, none, fakeNext);
    expect(a.action).toBe("run");
    expect(a.patch.lastRunAt).toBe(now);
  });
  it("records a miss beyond the grace and queues nothing", () => {
    const now = T0 + MISSED_AFTER_MS + 1;
    const [a] = duePlan([make()], now, none, fakeNext);
    expect(a.action).toBe("missed");
    expect(a.patch).toEqual({ nextRunAt: T0 + 24 * H, lastMissedAt: T0 });
  });
  it("leaves a schedule that is not yet due", () => {
    expect(duePlan([make()], T0 - 1, none, fakeNext)).toEqual([]);
  });
  it("switches a one-off off after its run", () => {
    const [a] = duePlan([make({ repeat: "none" })], T0, none, fakeNext);
    expect(a.action).toBe("run");
    expect(a.patch).toEqual({ enabled: false, nextRunAt: null, lastRunAt: T0 });
  });
  it("switches a rule off when its end date has passed", () => {
    const [a] = duePlan([make({ endDate: "2026-12-10" })], T0, none, fakeNext);
    expect(a.patch.enabled).toBe(false);
    expect(a.patch.nextRunAt).toBeNull();
  });
  it("does not queue a second job while one waits, but the times move on", () => {
    const [a] = duePlan([make()], T0, new Set(["s1"]), fakeNext);
    expect(a.action).toBe("skip");
    expect(a.patch).toEqual({ nextRunAt: T0 + 24 * H });
  });
  it("ignores disabled schedules", () => {
    expect(duePlan([make({ enabled: false })], T0 + H, none, fakeNext)).toEqual([]);
  });
});

describe("reconcilePlan", () => {
  it("after two days closed, records the miss and picks the next future run", () => {
    const now = T0 + 2 * 24 * H + 3 * H;
    const [f] = reconcilePlan([make()], now, fakeNext);
    expect(f.patch).toEqual({ lastMissedAt: T0, nextRunAt: T0 + 3 * 24 * H });
  });
  it("keeps a run still inside the grace so the check starts it", () => {
    expect(reconcilePlan([make()], T0 + MIN, fakeNext)).toEqual([]);
  });
  it("does not repeat a run that just happened", () => {
    const s = make({ nextRunAt: T0 + 24 * H, lastRunAt: T0 + MIN });
    expect(reconcilePlan([s], T0 + 2 * MIN, fakeNext)).toEqual([]);
  });
  it("replaces a garbage nextRunAt without calling it a miss", () => {
    const [f] = reconcilePlan([make({ nextRunAt: 12345 })], T0 - H, fakeNext);
    expect(f.patch).toEqual({ nextRunAt: T0 });
    const [g] = reconcilePlan([make({ nextRunAt: null })], T0 - H, fakeNext);
    expect(g.patch).toEqual({ nextRunAt: T0 });
  });
  it("clears the time of a disabled schedule", () => {
    const [f] = reconcilePlan([make({ enabled: false })], T0, fakeNext);
    expect(f.patch).toEqual({ nextRunAt: null });
  });
  it("switches a schedule with no runs left off", () => {
    const [f] = reconcilePlan([make({ repeat: "none", nextRunAt: T0 })], T0 + H, fakeNext);
    expect(f.patch).toEqual({ lastMissedAt: T0, enabled: false, nextRunAt: null });
  });
});

describe("buildScheduleFields", () => {
  const input = (over: Partial<ScheduleInput> = {}): ScheduleInput => ({
    name: "  ", url: "example.com", mode: "raw", enabled: true, outputs: { ...NO_OUTPUTS },
    date: "2026-12-10", time: "09:00", repeat: "daily", every: 1, weekdays: 0, endDate: null, ...over,
  });
  it("uses the host for an empty name and sets nextRunAt", () => {
    const f = buildScheduleFields(input({ every: 24 }), T0 - H, null, fakeNext);
    expect(f.name).toBe("example.com");
    expect(f.startUrl).toBe("https://example.com/");
    expect(f.nextRunAt).toBe(T0);
  });
  it("copies the outputs onto the record", () => {
    const outputs = { reportMd: true, reportPdf: false, sitemap: { formats: ["xml" as const], all: false } };
    expect(buildScheduleFields(input({ outputs }), T0 - H, null, fakeNext).outputs).toEqual(outputs);
  });
  it("refuses a bad address with the parser's words", () => {
    expect(() => buildScheduleFields(input({ url: "ftp://x.org" }), T0, null, fakeNext)).toThrow(/http/);
  });
  it("refuses a one-off in the past and a rule with no runs left", () => {
    expect(() => buildScheduleFields(input({ repeat: "none" }), T0 + H, null, fakeNext)).toThrow("That time has already passed.");
    expect(() => buildScheduleFields(input({ endDate: "2026-12-10" }), T0 + 48 * H, null, fakeNext)).toThrow("That schedule has no runs left.");
  });
  it("refuses an invalid rule", () => {
    expect(() => buildScheduleFields(input({ date: "nope" }), T0, null, fakeNext)).toThrow("That schedule is not valid.");
  });
  it("stores no time when off, keeps lastRunAt, clears lastMissedAt", () => {
    const f = buildScheduleFields(input({ enabled: false }), T0, make({ lastRunAt: 5, lastMissedAt: 6 }), fakeNext);
    expect(f.nextRunAt).toBeNull();
    expect(f.lastRunAt).toBe(5);
    expect(f.lastMissedAt).toBeNull();
  });
});
