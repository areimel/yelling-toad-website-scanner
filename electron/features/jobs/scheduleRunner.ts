// The schedule runner: puts a job in the queue when a schedule comes due. It checks every CHECK_MS and when the computer
// wakes. The decisions are in scheduleRunnerCore.ts; this file reads and writes the two collections.
import { powerMonitor } from "electron";
import { collection } from "../../store/collection";
import { log } from "../logger";
import type { ScheduleInput } from "../../../shared/jobs/types";
import { enqueueJob } from "./jobQueue";
import { buildScheduleFields, CHECK_MS, duePlan, reconcilePlan } from "./scheduleRunnerCore";

const schedules = () => collection("schedules");
const jobs = () => collection("jobs");
const BOOKKEEPING = { keepUpdatedAt: true } as const;

let timer: NodeJS.Timeout | null = null;
let onResume: (() => void) | null = null;

const waitingScheduleIds = (): Set<string> => {
  const ids = new Set<string>();
  for (const j of jobs().list()) if (j.scheduleId !== null) ids.add(j.scheduleId);
  return ids;
};

/** Starts what is due. Never throws: a failure is logged and the next check tries again. */
function check(): void {
  try {
    const now = Date.now();
    for (const a of duePlan(schedules().list(), now, waitingScheduleIds())) {
      try {
        let patch = a.patch;
        if (a.action === "run") {
          const s = schedules().get(a.id);
          try {
            if (s) enqueueJob({ url: s.startUrl, mode: s.mode, source: "schedule", scheduleId: s.id, outputs: s.outputs });
          } catch (e) {
            log.warn("jobs", "A scheduled run could not be queued", { id: a.id, error: (e as Error).message });
            const { lastRunAt: _lastRunAt, ...rest } = patch;
            patch = rest;
          }
        }
        schedules().update(a.id, patch, BOOKKEEPING);
      } catch (e) {
        log.error("jobs", "A schedule could not be updated", { id: a.id, error: (e as Error).message });
      }
    }
  } catch (e) {
    log.error("jobs", "The schedule check failed", { error: (e as Error).message });
  }
}

/** Recomputes every schedule's next run from its rule (startup, and when the computer wakes). */
export function reconcileSchedules(): void {
  try {
    for (const fix of reconcilePlan(schedules().list(), Date.now())) schedules().update(fix.id, fix.patch, BOOKKEEPING);
  } catch (e) {
    log.error("jobs", "Schedules could not be reconciled", { error: (e as Error).message });
  }
}

/**
 * After a data import: every schedule is switched off. A file from somewhere else must not start crawls by itself; the
 * person turns on the ones they want. One that cannot be switched off is removed instead.
 */
export function switchOffSchedules(): void {
  for (const s of schedules().list()) {
    if (!s.enabled && s.nextRunAt === null) continue;
    try {
      schedules().update(s.id, { enabled: false, nextRunAt: null }, BOOKKEEPING);
    } catch (e) {
      log.error("jobs", "An imported schedule could not be switched off and was removed", { id: s.id, error: (e as Error).message });
      try { schedules().remove(s.id); } catch { /* the next check logs it */ }
    }
  }
}

export function startScheduleRunner(): void {
  stopScheduleRunner();
  reconcileSchedules();
  check();
  timer = setInterval(check, CHECK_MS);
  timer.unref();
  onResume = () => { reconcileSchedules(); check(); };
  powerMonitor.on("resume", onResume);
}

export function stopScheduleRunner(): void {
  if (timer !== null) { clearInterval(timer); timer = null; }
  if (onResume !== null) { powerMonitor.removeListener("resume", onResume); onResume = null; }
}

export function saveSchedule(input: ScheduleInput): { scheduleId: string } {
  const existing = input.id !== undefined ? schedules().get(input.id) ?? null : null;
  if (input.id !== undefined && existing === null) throw new Error("That schedule no longer exists.");
  const fields = buildScheduleFields(input, Date.now(), existing);
  const saved = existing ? schedules().update(existing.id, fields) : schedules().create(fields);
  return { scheduleId: saved.id };
}

export function removeSchedule(scheduleId: string): void {
  schedules().remove(scheduleId);
}

export function runScheduleNow(scheduleId: string): void {
  const s = schedules().get(scheduleId);
  if (!s) throw new Error("That schedule no longer exists.");
  if (waitingScheduleIds().has(scheduleId)) throw new Error("This schedule already has a job waiting in the queue.");
  enqueueJob({ url: s.startUrl, mode: s.mode, source: "schedule", scheduleId: s.id, outputs: s.outputs });
  schedules().update(scheduleId, { lastRunAt: Date.now() }, BOOKKEEPING);
}
