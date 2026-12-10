import { hostOfUrl } from "../../../shared/crawl/startUrl";
import type { HoldReason } from "../../../shared/jobs/types";

/** Moves `id` one place up or down in `ids`; the same array when it cannot move. */
export function moved(ids: readonly string[], id: string, dir: "up" | "down"): string[] {
  const from = ids.indexOf(id);
  const to = dir === "up" ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** Why the queue is not starting its next job, in words. */
export function holdText(reason: HoldReason | null): string {
  if (reason === "paused") return "The queue is on hold because you paused a crawl.";
  if (reason === "startup") return "These jobs were waiting when the app last closed.";
  return "The queue is on hold.";
}

/** Where a job came from; null for one added by hand. */
export function sourceText(job: { source: string; scheduleId: string | null }, schedules: readonly { id: string; name: string }[]): string | null {
  if (job.source !== "schedule") return null;
  const s = job.scheduleId === null ? undefined : schedules.find((x) => x.id === job.scheduleId);
  return s ? `From schedule: ${s.name}` : "From a deleted schedule";
}

/** The host of an address, for the job's headline; the address itself when it does not parse. */
export const jobHost = (url: string): string => hostOfUrl(url) || url;


export const tabCounts = (jobs: readonly unknown[], schedules: readonly unknown[]): { queue: number; schedules: number } =>
  ({ queue: jobs.length, schedules: schedules.length });
