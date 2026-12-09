// `list`: the saved crawls, newest first. Read only: works while the app or a crawl runs, never creates the data
// folder, and shows a record left `running`/`analysing` with no live crawl.lock as `interrupted` (nothing is written).
//
// JSON: `{ "crawls": [ { id, name, startUrl, mode, status, urlCount, issueCount, startedAt, finishedAt, file,
// missing } ] }`. `status` is what is shown (see crawlView.ts), `storedStatus` the record's; times are ms since the
// epoch as stored; `file` is whether the crawl file exists and `missing` is its opposite.
import { existsSync } from "node:fs";
import { brand } from "../../shared/brand";
import { crawlStatusLabel, crawlStatusTone, type StatusToneName } from "../../shared/crawl/labels";
import { durationLabel, formatCount } from "../../shared/format";
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { crawlPathOf } from "../dataDir";
import { safeText } from "../output/safeText";
import { renderTable } from "../output/table";
import { displayStatus, liveCrawlId, localTime, shortId } from "./crawlView";

const BIN = brand.packageName;

export async function list(ctx: Context, _args: ParsedCommand<"list">): Promise<number> {
  const live = liveCrawlId(ctx);
  const crawls = [...ctx.records.list()]
    .sort((a, b) => b.startedAt - a.startedAt || (a.id < b.id ? -1 : 1))
    .map((r) => {
      const file = existsSync(crawlPathOf(ctx.dataDir, r.id));
      return {
        id: r.id, name: r.name, startUrl: r.startUrl, mode: r.mode, status: displayStatus(r.status, r.id, live), storedStatus: r.status,
        urlCount: r.urlCount, issueCount: r.issueCount, startedAt: r.startedAt, finishedAt: r.finishedAt, file, missing: !file,
      };
    });
  if (crawls.length === 0) ctx.out.info(`No crawls yet. Start one with \`${BIN} crawl <url>\`.`);
  ctx.out.result({ crawls }, () => {
    if (crawls.length === 0) return "";
    const a = ctx.out.ansi;
    const tone: Record<StatusToneName, (s: string) => string> = { success: a.green, danger: a.red, muted: a.dim, accent: a.cyan };
    const rows = crawls.map((c) => {
      const status = `${tone[crawlStatusTone(c.status)](crawlStatusLabel(c.status))}${c.missing ? ` ${a.dim("(data missing)")}` : ""}`;
      return [
        shortId(c.id), safeText(c.name), status, c.mode, formatCount(c.urlCount), formatCount(c.issueCount),
        localTime(c.startedAt), c.finishedAt === null ? "—" : durationLabel(c.finishedAt - c.startedAt),
      ];
    });
    return renderTable(["Id", "Name", "Status", "Mode", "URLs", "Issues", "Started", "Duration"], rows, {
      ansi: a, maxWidth: ctx.io.stdout.columns, align: ["start", "start", "start", "start", "end", "end", "start", "end"],
    });
  });
  return 0;
}
