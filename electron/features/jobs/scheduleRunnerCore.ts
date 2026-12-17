// Pure part of the schedule runner: which schedules are due, what to write for each, and how a saved schedule is built.
// No electron; the clock and the recurrence function come in as arguments so tests run it with fixed times.
import { schedules as scheduleSpec, type Schedule, type ScheduleFields } from "../../../shared/collections/schedules";
import { parseStartUrl } from "../../../shared/crawl/startUrl";
import { nextOccurrence } from "../../../shared/jobs/recurrence";
import type { ScheduleInput, ScheduleRule } from "../../../shared/jobs/types";
import { hostName } from "../crawl/crawlManagerCore";

/** A run later than this after its time is skipped, not started (the app was closed or the computer asleep). */
export const MISSED_AFTER_MS = 5 * 60_000;
export const CHECK_MS = 30_000;

export type NextFn = (rule: ScheduleRule, afterMs: number) => number | null;
export type TimePatch = Partial<Pick<ScheduleFields, "enabled" | "nextRunAt" | "lastRunAt" | "lastMissedAt">>;

/**
 * run: queue a job. skip: due, but a job of this schedule still waits, so only the times move. missed: too late, nothing
 * is queued. Every action also moves `nextRunAt` on (or switches the schedule off when no run is left).
 */
export interface DueAction { id: string; action: "run" | "skip" | "missed"; patch: TimePatch }
export interface TimeFix { id: string; patch: TimePatch }

const advance = (rule: ScheduleRule, now: number, next: NextFn): TimePatch => {
  const at = next(rule, now);
  return at === null ? { enabled: false, nextRunAt: null } : { nextRunAt: at };
};

/** What the 30 second check must write: one action for each enabled schedule whose time has come. */
export function duePlan(
  list: readonly Schedule[], now: number, waitingScheduleIds: ReadonlySet<string>, next: NextFn = nextOccurrence,
): DueAction[] {
  const out: DueAction[] = [];
  for (const s of list) {
    if (!s.enabled || s.nextRunAt === null || s.nextRunAt > now) continue;
    const moved = advance(s, now, next);
    if (now - s.nextRunAt > MISSED_AFTER_MS) out.push({ id: s.id, action: "missed", patch: { ...moved, lastMissedAt: s.nextRunAt } });
    else if (waitingScheduleIds.has(s.id)) out.push({ id: s.id, action: "skip", patch: moved });
    else out.push({ id: s.id, action: "run", patch: { ...moved, lastRunAt: now } });
  }
  return out;
}

/**
 * The correct times for every schedule, from its rule alone; a stored `nextRunAt` is never trusted (an import can carry
 * any number). A run still inside the grace stays due, so the check starts it; a run the app slept through is recorded as
 * missed, once, and only when the stored time really was an occurrence of the rule. Returns the schedules that change.
 */
export function reconcilePlan(list: readonly Schedule[], now: number, next: NextFn = nextOccurrence): TimeFix[] {
  const out: TimeFix[] = [];
  for (const s of list) {
    const patch: TimePatch = {};
    if (!s.enabled) {
      if (s.nextRunAt !== null) patch.nextRunAt = null;
    } else {
      const base = Math.max(now - MISSED_AFTER_MS, s.lastRunAt ?? 0);
      const at = next(s, base);
      const stored = s.nextRunAt;
      if (stored !== null && stored < now - MISSED_AFTER_MS && stored > (s.lastRunAt ?? 0)
        && s.lastMissedAt !== stored && next(s, stored - 1) === stored) {
        patch.lastMissedAt = stored;
      }
      if (at === null) patch.enabled = false;
      if (at !== stored) patch.nextRunAt = at;
    }
    if (Object.keys(patch).length > 0) out.push({ id: s.id, patch });
  }
  return out;
}

/** The record fields for a schedule the page sent, or a thrown Error with words for the person. */
export function buildScheduleFields(input: ScheduleInput, now: number, existing: Schedule | null, next: NextFn = nextOccurrence): ScheduleFields {
  const parsed = parseStartUrl(input.url);
  if (!parsed.ok) throw new Error(parsed.error);
  const name = (typeof input.name === "string" ? input.name.trim() : "") || hostName(parsed.url);
  const candidate = {
    name, startUrl: parsed.url, mode: input.mode, enabled: input.enabled === true, outputs: input.outputs,
    date: input.date, time: input.time, repeat: input.repeat, every: input.every, weekdays: input.weekdays, endDate: input.endDate,
    nextRunAt: null, lastRunAt: existing?.lastRunAt ?? null, lastMissedAt: null,
  };
  const fields = scheduleSpec.heal(candidate);
  if (fields === null) throw new Error("That schedule is not valid.");
  if (!fields.enabled) return { ...fields, nextRunAt: null };
  const at = next(fields, now);
  if (at === null) throw new Error(fields.repeat === "none" ? "That time has already passed." : "That schedule has no runs left.");
  return { ...fields, nextRunAt: at };
}
