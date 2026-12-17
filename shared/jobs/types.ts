// The contracts of the job queue and of scheduled crawls. A job is a crawl waiting its turn (the `jobs` collection, in run
// order); a schedule is a rule that puts a job in the queue when it comes due (the `schedules` collection).
import type { OutputSpec } from "../crawl/outputs";
import type { CrawlMode } from "../crawl/status";

/** Where a queued job came from. */
export const JOB_SOURCES = ["manual", "schedule"] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

/** How a schedule repeats. `none` runs once, at its date and time. */
export const REPEATS = ["none", "daily", "weekly", "monthly"] as const;
export type Repeat = (typeof REPEATS)[number];

export const SCHEDULE_LIMITS = { every: { min: 1, max: 99 }, name: 120 } as const;
/** `weekdays` is a bitmask: bit 0 is Sunday ... bit 6 is Saturday (Date#getDay). */
export const ALL_WEEKDAYS = 0b1111111;

/**
 * When a schedule runs. `date` and `time` are local wall-clock strings (the first run), so a 09:00 rule stays 09:00 across
 * a daylight saving change. `weekdays` counts only for `weekly`; 0 there means the weekday of `date`. `monthly` runs on
 * the day of the month of `date`, or on the last day of a shorter month. `endDate` is the last day a run may start on.
 */
export interface ScheduleRule {
  date: string;              // YYYY-MM-DD
  time: string;              // HH:MM, 24 hour
  repeat: Repeat;
  every: number;             // every N days, weeks or months; 1..99
  weekdays: number;          // 0..127
  endDate: string | null;    // YYYY-MM-DD
}

/** What the page sends to create a schedule or change one (`id` set). Main owns every other field. */
export interface ScheduleInput extends ScheduleRule {
  id?: string;
  name: string;              // "" means the host of the address
  url: string;               // <= 2048, checked by parseStartUrl in main
  mode: CrawlMode;
  enabled: boolean;
  outputs: OutputSpec;
}

export interface AddJobArgs { url: string; mode: CrawlMode }
export interface AddJobResult { jobId: string }

/** Why the queue is not starting its next job: you paused a crawl, jobs were left from the last run, or you held it. */
export const HOLD_REASONS = ["paused", "startup", "manual"] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];
export interface QueueStatus { held: boolean; reason: HoldReason | null }
