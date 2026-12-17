// The schedule dialog's draft and the row's text, pure. Dates are local "YYYY-MM-DD" strings, never UTC.
import type { Schedule } from "../../../shared/collections/schedules";
import { NO_OUTPUTS, type OutputSpec } from "../../../shared/crawl/outputs";
import type { CrawlMode } from "../../../shared/crawl/status";
import { parseStartUrl } from "../../../shared/crawl/startUrl";
import { isoDateLabel, whenLabel } from "../../../shared/format";
import { ALL_WEEKDAYS, SCHEDULE_LIMITS, type Repeat, type ScheduleInput } from "../../../shared/jobs/types";

export interface ScheduleForm {
  url: string;
  mode: CrawlMode;
  name: string;
  date: string;
  time: string;
  repeat: Repeat;
  every: string;               // text, as typed
  weekdays: number;            // 0 follows the start date's weekday until a day is toggled
  ends: "never" | "on";
  endDate: string;
  enabled: boolean;
  outputs: OutputSpec;
}

export interface FormErrors { url?: string; date?: string; time?: string; every?: string; endDate?: string }

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** A moment as local "YYYY-MM-DD". */
export function localDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** True for a real calendar date written "YYYY-MM-DD". */
export function validDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

/** The weekday (0 Sunday .. 6 Saturday) of a "YYYY-MM-DD" date; 0 when the date is not valid. */
export function weekdayOf(date: string): number {
  const m = DATE_RE.exec(date);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay() : 0;
}

/** A blank form: today, the next full hour, no repeat. */
export function emptyForm(now: number): ScheduleForm {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  const at = d.getTime();
  return {
    url: "", mode: "raw", name: "", date: localDate(at), time: `${pad2(d.getHours())}:00`,
    repeat: "none", every: "1", weekdays: 0, ends: "never", endDate: "", enabled: true, outputs: { ...NO_OUTPUTS },
  };
}

export function formFromSchedule(s: Schedule): ScheduleForm {
  return {
    url: s.startUrl, mode: s.mode, name: s.name, date: s.date, time: s.time, repeat: s.repeat, every: String(s.every),
    weekdays: s.weekdays, ends: s.endDate ? "on" : "never", endDate: s.endDate ?? "", enabled: s.enabled, outputs: s.outputs,
  };
}

/** The weekdays the form means: the chosen ones, or the start date's weekday when none was chosen. */
export function formWeekdays(form: ScheduleForm): number {
  return form.weekdays !== 0 ? form.weekdays : 1 << weekdayOf(form.date);
}

/** Flips one weekday in a mask; the last day cannot be switched off. */
export function toggleWeekday(mask: number, day: number): number {
  const next = (mask ^ (1 << day)) & ALL_WEEKDAYS;
  return next === 0 ? mask : next;
}

export function unitWord(repeat: Repeat, every: number): string {
  const base = repeat === "daily" ? "day" : repeat === "weekly" ? "week" : repeat === "monthly" ? "month" : "";
  return base === "" ? "" : every === 1 ? base : `${base}s`;
}

function parseEvery(s: string): number | null {
  if (!/^\d{1,3}$/.test(s.trim())) return null;
  const n = Number(s);
  return n >= SCHEDULE_LIMITS.every.min && n <= SCHEDULE_LIMITS.every.max ? n : null;
}

export function formError(form: ScheduleForm): FormErrors {
  const e: FormErrors = {};
  const url = parseStartUrl(form.url);
  if (!url.ok) e.url = url.error;
  if (!validDate(form.date)) e.date = "Pick a date";
  if (!TIME_RE.test(form.time)) e.time = "Pick a time";
  if (form.repeat !== "none" && parseEvery(form.every) === null) {
    e.every = `Use a number from ${SCHEDULE_LIMITS.every.min} to ${SCHEDULE_LIMITS.every.max}`;
  }
  if (form.repeat !== "none" && form.ends === "on") {
    if (!validDate(form.endDate)) e.endDate = "Pick an end date";
    else if (validDate(form.date) && form.endDate < form.date) e.endDate = "End on or after the start date";
  }
  return e;
}

export const hasErrors = (e: FormErrors): boolean => Object.keys(e).length > 0;

/** What to send to main, or null when the form is not valid. */
export function toInput(form: ScheduleForm, id?: string): ScheduleInput | null {
  if (hasErrors(formError(form))) return null;
  const url = parseStartUrl(form.url);
  if (!url.ok) return null;
  const repeating = form.repeat !== "none";
  const input: ScheduleInput = {
    url: url.url, mode: form.mode, name: form.name.trim().slice(0, SCHEDULE_LIMITS.name), enabled: form.enabled, outputs: form.outputs,
    date: form.date, time: form.time, repeat: form.repeat,
    every: repeating ? (parseEvery(form.every) ?? 1) : 1,
    weekdays: form.repeat === "weekly" ? formWeekdays(form) : 0,
    endDate: repeating && form.ends === "on" ? form.endDate : null,
  };
  return id ? { ...input, id } : input;
}

/** The input that main would get for a saved schedule, with some fields changed (the row's on/off switch). */
export function inputFromSchedule(s: Schedule, patch: Partial<ScheduleInput> = {}): ScheduleInput {
  return {
    id: s.id, name: s.name, url: s.startUrl, mode: s.mode, enabled: s.enabled, outputs: s.outputs,
    date: s.date, time: s.time, repeat: s.repeat, every: s.every, weekdays: s.weekdays, endDate: s.endDate,
    ...patch,
  };
}

/** Soonest next run first; schedules with no next run last, by name. */
export function sortSchedules(list: readonly Schedule[]): Schedule[] {
  return [...list].sort((a, b) => {
    const an = a.nextRunAt ?? Infinity;
    const bn = b.nextRunAt ?? Infinity;
    return an !== bn ? (an < bn ? -1 : 1) : a.name.localeCompare(b.name);
  });
}

export interface StateText { next: string; off: boolean; missed: string | null }

/** The row's state words: "Next: Tomorrow 09:00", "Off" or "No runs left", and "Missed 9 Dec 2026" when a run was skipped after the last one. */
export function stateText(s: Schedule, now: number): StateText {
  const off = !s.enabled;
  const next = off ? "Off" : s.nextRunAt === null ? "No runs left" : `Next: ${whenLabel(s.nextRunAt, now)}`;
  const missed = s.lastMissedAt !== null && s.lastMissedAt > (s.lastRunAt ?? 0) ? `Missed ${isoDateLabel(localDate(s.lastMissedAt))}` : null;
  return { next, off, missed };
}

/** Whether the row shows a week strip: daily and weekly rules only. */
export const showsStrip = (repeat: Repeat): boolean => repeat === "daily" || repeat === "weekly";
