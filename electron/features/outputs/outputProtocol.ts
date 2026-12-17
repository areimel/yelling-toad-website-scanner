// Messages between main (or the CLI) and the output worker. Strict guards on both sides.
import { healManifest, type OutputEntry } from "../../../shared/crawl/outputManifest";
import { isOutputSpec, type OutputSpec } from "../../../shared/crawl/outputs";

export interface BuildMessage { t: "build"; crawlId: string; dbPath: string; dir: string; spec: OutputSpec; now: number }
export type WorkerReply = { t: "built"; entries: OutputEntry[]; reportHtml: string | null } | { t: "error"; message: string };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === "string";

export function isBuildMessage(x: unknown): x is BuildMessage {
  return isObj(x) && x.t === "build" && isStr(x.crawlId) && isStr(x.dbPath) && isStr(x.dir) && isOutputSpec(x.spec)
    && typeof x.now === "number" && Number.isFinite(x.now);
}

/** Entries are healed on the way in, so a bad one is rejected rather than passed on. */
export function isWorkerReply(x: unknown): x is WorkerReply {
  if (!isObj(x)) return false;
  if (x.t === "error") return isStr(x.message);
  if (x.t !== "built" || !Array.isArray(x.entries) || !(x.reportHtml === null || isStr(x.reportHtml))) return false;
  const healed = healManifest({ version: 1, entries: x.entries }, "x").entries;
  return healed.length === x.entries.length;
}
