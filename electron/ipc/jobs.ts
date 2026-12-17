import { enqueueJob, queueStatus, retryJob, setQueueHold } from "../features/jobs/jobQueue";
import { removeSchedule, runScheduleNow, saveSchedule } from "../features/jobs/scheduleRunner";
import { handle } from "./handle";
import { jobsArgs as a } from "./jobsArgs";

export function register(): void {
  handle("jobs:add", a.add, ({ url, mode }) => ({ jobId: enqueueJob({ url, mode, source: "manual", scheduleId: null, outputs: null }) }));
  handle("jobs:retry", a.id, (id) => retryJob(id));
  handle("jobs:hold", a.hold, (held) => setQueueHold(held, "manual"));
  handle("jobs:status", a.none, () => queueStatus());
  handle("jobs:save-schedule", a.schedule, (input) => saveSchedule(input));
  handle("jobs:remove-schedule", a.id, (id) => removeSchedule(id));
  handle("jobs:run-schedule", a.id, (id) => runScheduleNow(id));
}
