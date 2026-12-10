// What the page may do to the app-owned collections through the generic data:* channels. A crawl record is owned by the
// crawl manager (it ties to a database file and a worker): the page may list the records and rename one, nothing else.
// A queued job may be removed or reordered; a schedule is changed only through the jobs:* channels.
import type { CollectionName } from "../../../shared/collections";
import { cliLockRefusal } from "./crawlManagerCore";

export type DataOp = "create" | "update" | "remove" | "restore" | "reorder";

/** Collections that are not part of an export or an import: their records are backed by files a bundle does not carry. */
export const BUNDLE_EXCLUDED: readonly CollectionName[] = ["crawls", "jobs"];

const REFUSED = "Crawls are managed by the crawler: they can be renamed but not created, removed or reordered here.";
const JOBS_REFUSED = "Queued jobs are added by the app: they can be removed or reordered here, nothing else.";
const SCHEDULES_REFUSED = "Schedules are changed on the Schedules tab.";

/**
 * null when the operation is allowed; else the plain message to refuse it with. `patch` is the raw update patch.
 * `cliHolder` is the live holder of the crawl lock, if any: while the command line tool runs a crawl the list is its to write.
 */
export function checkDataWrite(name: string, op: DataOp, patch?: unknown, cliHolder: { owner: "app" | "cli" } | null = null): string | null {
  if (name === "jobs") return op === "remove" || op === "reorder" ? null : JOBS_REFUSED;
  if (name === "schedules") return SCHEDULES_REFUSED;
  if (name !== "crawls") return null;
  const busy = cliLockRefusal(cliHolder);
  if (busy !== null) return busy;
  if (op !== "update") return REFUSED;
  if (typeof patch !== "object" || patch === null || Array.isArray(patch)) return REFUSED;
  const keys = Object.keys(patch);
  if (keys.length !== 1 || keys[0] !== "name" || typeof (patch as { name: unknown }).name !== "string") {
    return "Only the name of a crawl can be changed.";
  }
  return null;
}
