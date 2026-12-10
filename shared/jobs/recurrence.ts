// When a schedule runs next, and its rule in words. Pure: local time through plain Date, no dependency.
import { isoDateLabel, WEEKDAYS_SHORT } from "../format";
import type { ScheduleRule } from "./types";

const DAY_MS = 86400000;
const MAX_STEPS = 5000;
const ALL_DAYS = 127;

interface Parsed {
  startDay: number;       // civil day number (days since 1970-01-01, no time zone)
  hh: number;
  mm: number;
  every: number;
  endDay: number | null;
}

function parseDay(iso: string | null | undefined): number | null {
  const m = typeof iso === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 100) return null;
  const t = Date.UTC(y, mo - 1, d);
  const u = new Date(t);
  if (u.getUTCFullYear() !== y || u.getUTCMonth() !== mo - 1 || u.getUTCDate() !== d) return null;
  return t / DAY_MS;
}

function parse(rule: ScheduleRule): Parsed | null {
  const startDay = parseDay(rule.date);
  const t = typeof rule.time === "string" ? /^(\d{2}):(\d{2})$/.exec(rule.time) : null;
  if (startDay === null || !t) return null;
  const hh = Number(t[1]);
  const mm = Number(t[2]);
  if (hh > 23 || mm > 59) return null;
  const every = Number.isFinite(rule.every) ? Math.min(99, Math.max(1, Math.floor(rule.every))) : 1;
  return { startDay, hh, mm, every, endDay: parseDay(rule.endDate) };
}

const civil = (day: number): Date => new Date(day * DAY_MS);
const weekdayOf = (day: number): number => civil(day).getUTCDay();
const daysIn = (y: number, m: number): number => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const atTime = (day: number, p: Parsed): number => {
  const u = civil(day);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), p.hh, p.mm).getTime();
};

/** The weekdays a rule runs on as a bitmask (bit 0 Sunday): all seven for daily, the chosen days for weekly, 0 otherwise. */
export function effectiveWeekdays(rule: ScheduleRule): number {
  if (rule.repeat === "daily") return ALL_DAYS;
  if (rule.repeat !== "weekly") return 0;
  const mask = (Number.isFinite(rule.weekdays) ? Math.floor(rule.weekdays) : 0) & ALL_DAYS;
  if (mask !== 0) return mask;
  const start = parseDay(rule.date);
  return start === null ? 0 : 1 << weekdayOf(start);
}

/** Civil days a rule may run on, increasing, none before `from` (a day number) and none before the start date. */
function* candidateDays(rule: ScheduleRule, p: Parsed, from: number): Generator<number> {
  const first = Math.max(from, p.startDay);
  if (rule.repeat === "daily") {
    for (let d = p.startDay + Math.ceil((first - p.startDay) / p.every) * p.every; ; d += p.every) yield d;
  } else if (rule.repeat === "weekly") {
    const mask = effectiveWeekdays(rule);
    const week0 = p.startDay - weekdayOf(p.startDay);
    let d = first;
    for (;;) {
      const week = Math.floor((d - week0) / 7);
      if (week % p.every !== 0) {
        d = week0 + (week + p.every - (week % p.every)) * 7;
        continue;
      }
      if (mask & (1 << weekdayOf(d))) yield d;
      d += 1;
    }
  } else if (rule.repeat === "monthly") {
    const s = civil(p.startDay);
    const month0 = s.getUTCFullYear() * 12 + s.getUTCMonth();
    const dom = s.getUTCDate();
    const f = civil(first);
    const fMonth = f.getUTCFullYear() * 12 + f.getUTCMonth();
    for (let k = Math.max(0, Math.floor((fMonth - month0) / p.every) - 1); ; k++) {
      const mi = month0 + k * p.every;
      const y = Math.floor(mi / 12);
      const m = mi - y * 12;
      yield Date.UTC(y, m, Math.min(dom, daysIn(y, m))) / DAY_MS;
    }
  } else {
    yield p.startDay;
  }
}

/** The first run strictly after `afterMs` (ms since epoch), or null when the rule has none left. */
export function nextOccurrence(rule: ScheduleRule, afterMs: number): number | null {
  const p = parse(rule);
  if (!p || !Number.isFinite(afterMs)) return null;
  const a = new Date(afterMs);
  if (Number.isNaN(a.getTime())) return null;
  // One day of slack: a wall-clock time that rolled over a daylight saving change may belong to the day before.
  const from = Math.round(Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) / DAY_MS) - 1;
  let steps = 0;
  for (const day of candidateDays(rule, p, from)) {
    if (p.endDay !== null && day > p.endDay) return null;
    if (++steps > MAX_STEPS) return null;
    if (day < p.startDay || (rule.repeat !== "none" && day < from)) continue;
    const at = atTime(day, p);
    if (at > afterMs) return at;
    if (rule.repeat === "none") return null;
  }
  return null;
}

/** The next `n` runs strictly after `afterMs`, oldest first (fewer when the rule ends). */
export function upcoming(rule: ScheduleRule, afterMs: number, n: number): number[] {
  const out: number[] = [];
  let at = afterMs;
  while (out.length < n) {
    const next = nextOccurrence(rule, at);
    if (next === null) break;
    out.push(next);
    at = next;
  }
  return out;
}

function listWeekdays(mask: number): string {
  const names: string[] = [];
  for (const i of [1, 2, 3, 4, 5, 6, 0]) if (mask & (1 << i)) names.push(WEEKDAYS_SHORT[i] ?? "");
  const last = names.pop();
  return names.length === 0 ? (last ?? "") : `${names.join(", ")} and ${last}`;
}

/** The rule in words: "Once on 14 Dec 2026 at 09:00", "Every day at 09:00", "Every 2 weeks on Mon and Thu at 09:00". */
export function describeRule(rule: ScheduleRule): string {
  const every = Number.isFinite(rule.every) ? Math.min(99, Math.max(1, Math.floor(rule.every))) : 1;
  const unit = (word: string): string => (every === 1 ? `Every ${word}` : `Every ${every} ${word}s`);
  const until = rule.endDate ? `, until ${isoDateLabel(rule.endDate)}` : "";
  const at = ` at ${rule.time}`;
  if (rule.repeat === "none") return `Once on ${isoDateLabel(rule.date)}${at}`;
  if (rule.repeat === "daily") return `${unit("day")}${at}${until}`;
  if (rule.repeat === "weekly") {
    const days = listWeekdays(effectiveWeekdays(rule));
    return `${unit("week")}${days ? ` on ${days}` : ""}${at}${until}`;
  }
  const start = parseDay(rule.date);
  const day = start === null ? "" : ` on day ${civil(start).getUTCDate()}`;
  return `${unit("month")}${day}${at}${until}`;
}
