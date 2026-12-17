import { CRAWL_MODES, type CrawlMode } from "../crawl/status";
import { healOutputSpec, type OutputSpec } from "../crawl/outputs";
import { parseStartUrl } from "../crawl/startUrl";
import { JOB_SOURCES, type JobSource } from "../jobs/types";
import { isRecordId, type CollectionSpec, type RecordBase } from "./base";
import { isObject, oneOf, str } from "./heal";

export interface JobFields {
  startUrl: string;            // <= 2048, passed parseStartUrl
  mode: CrawlMode;
  source: JobSource;
  scheduleId: string | null;   // the schedule that queued it, when source is "schedule"
  lastError: string;           // <= 200; why it could not start ("" = it has not been tried, or it is waiting)
  outputs: OutputSpec | null;  // a scheduled job's own outputs; null (manual) = read the settings when it starts
}
export type Job = RecordBase & JobFields;

/** The address of a queued job or a schedule: the parsed URL, or null when it is not one a crawl may start from. */
export function healStartUrl(x: unknown): string | null {
  const parsed = parseStartUrl(str(x, 2048));
  return parsed.ok ? parsed.url : null;
}

/** The queue: array order is the order the jobs run in. A job without a usable address or mode is dropped. */
export const jobs: CollectionSpec<JobFields> = {
  name: "jobs", version: 1, max: 200,
  heal: (raw) => {
    if (!isObject(raw)) return null;
    const startUrl = healStartUrl(raw.startUrl);
    const mode = oneOf(CRAWL_MODES, raw.mode);
    if (startUrl === null || mode === null) return null;
    const scheduleId = isRecordId(raw.scheduleId) ? raw.scheduleId : null;
    return {
      startUrl, mode, scheduleId,
      source: scheduleId === null ? "manual" : (oneOf(JOB_SOURCES, raw.source) ?? "schedule"),
      lastError: str(raw.lastError, 200),
      outputs: isObject(raw.outputs) ? healOutputSpec(raw.outputs) : null,
    };
  },
};
