// The argument checks of the jobs:* channels. Kept apart from electron/ipc/jobs.ts so tests can run them without electron.
// They check shape and size only: the address goes through parseStartUrl and the rule through the schedules heal() in main.
import { CRAWL_MODES } from "../../shared/crawl/status";
import { ALL_WEEKDAYS, REPEATS, SCHEDULE_LIMITS } from "../../shared/jobs/types";
import type { Check } from "./handle";
import { v } from "./validate";

const url = v.string({ max: 2048 });
const mode = v.oneOf(CRAWL_MODES);
const date = v.string({ max: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ });
const optionalId: Check<string | undefined> = (x, at) => (x === undefined ? undefined : v.recordId(x, at));

export const jobsArgs = {
  none: v.none,
  add: v.args(v.object({ url, mode })),
  hold: v.args(v.bool),
  id: v.args(v.recordId),
  schedule: v.args(v.object({
    id: optionalId,
    name: v.line({ max: SCHEDULE_LIMITS.name }),
    url, mode,
    enabled: v.bool,
    date,
    time: v.string({ max: 5, pattern: /^\d{2}:\d{2}$/ }),
    repeat: v.oneOf(REPEATS),
    every: v.int(SCHEDULE_LIMITS.every.min, SCHEDULE_LIMITS.every.max),
    weekdays: v.int(0, ALL_WEEKDAYS),
    endDate: v.nullable(date),
  })),
};
