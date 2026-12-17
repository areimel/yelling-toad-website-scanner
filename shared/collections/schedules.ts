import { healOutputSpec, type OutputSpec } from "../crawl/outputs";
import { CRAWL_MODES, type CrawlMode } from "../crawl/status";
import { ALL_WEEKDAYS, REPEATS, SCHEDULE_LIMITS, type ScheduleRule } from "../jobs/types";
import type { CollectionSpec, RecordBase } from "./base";
import { bool, clockTime, count, isObject, isoDate, oneOf, str, timeOrNull } from "./heal";
import { healStartUrl } from "./jobs";

export interface ScheduleFields extends ScheduleRule {
  name: string;                  // 1..120 characters, trimmed
  startUrl: string;              // <= 2048, passed parseStartUrl
  mode: CrawlMode;
  enabled: boolean;
  outputs: OutputSpec;           // what each run makes when it ends; a record saved before outputs reads as none
  nextRunAt: number | null;      // ms since epoch; set by main only. null: off, or no run is left
  lastRunAt: number | null;      // when it last put a job in the queue
  lastMissedAt: number | null;   // the time of the last run that was skipped because the app was not running
}
export type Schedule = RecordBase & ScheduleFields;

/**
 * A schedule without a usable name, address, mode, date, time or repeat is dropped (null): guessing when to crawl a site
 * would start crawls nobody asked for. Numbers are clamped.
 */
export const schedules: CollectionSpec<ScheduleFields> = {
  name: "schedules", version: 1, max: 200,
  heal: (raw) => {
    if (!isObject(raw)) return null;
    const name = str(raw.name, SCHEDULE_LIMITS.name).trim();
    const startUrl = healStartUrl(raw.startUrl);
    const mode = oneOf(CRAWL_MODES, raw.mode);
    const date = isoDate(raw.date);
    const time = clockTime(raw.time);
    const repeat = oneOf(REPEATS, raw.repeat);
    if (name === "" || startUrl === null || mode === null || date === null || time === null || repeat === null) return null;
    const { min, max } = SCHEDULE_LIMITS.every;
    return {
      name, startUrl, mode, enabled: bool(raw.enabled, true), outputs: healOutputSpec(raw.outputs),
      date, time, repeat,
      every: Math.min(max, Math.max(min, count(raw.every, min))),
      weekdays: count(raw.weekdays) & ALL_WEEKDAYS,
      endDate: isoDate(raw.endDate),
      nextRunAt: timeOrNull(raw.nextRunAt), lastRunAt: timeOrNull(raw.lastRunAt), lastMissedAt: timeOrNull(raw.lastMissedAt),
    };
  },
};
