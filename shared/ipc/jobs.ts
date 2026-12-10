import type { AddJobArgs, AddJobResult, QueueStatus, ScheduleInput } from "../jobs/types";
import { event, invoke } from "./define";

// The job queue and scheduled crawls. The page reads both lists with data:list on the `jobs` and `schedules` collections
// (pushed by data:changed); it may remove and reorder jobs through data:*, and every other write goes through these.
// jobs:add and jobs:save-schedule take an address from the page, as crawl:start does: { url <= 2048 }, then parseStartUrl.
export const jobsIpc = {
  "jobs:add": invoke<[AddJobArgs], AddJobResult>(),                  // to the end of the queue; starts at once if nothing runs
  "jobs:retry": invoke<[jobId: string], void>(),                      // a job that could not start: try it again, in its place
  "jobs:hold": invoke<[held: boolean], void>(),                      // false also starts the next job
  "jobs:status": invoke<[], QueueStatus>(),
  "jobs:save-schedule": invoke<[ScheduleInput], { scheduleId: string }>(),   // create, or change the one named by `id`
  "jobs:remove-schedule": invoke<[scheduleId: string], void>(),      // jobs it already queued stay in the queue
  "jobs:run-schedule": invoke<[scheduleId: string], void>(),         // queue a job from it now; its next time is unchanged
  "jobs:status-changed": event<QueueStatus>(),
} as const;
