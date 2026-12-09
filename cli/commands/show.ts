// `show <id>`: one crawl: its record, what its file says (meta), totals, view counts and issue counts by severity.
// Read only (the file is opened read-only, so it works while the crawl runs). The crawl file's meta is the truth; the
// shown status is the meta's, or `interrupted` when it says running/analysing and no live crawl.lock backs it.
//
// JSON: `{ crawl: <record as stored>, file: path, displayStatus, meta: { startUrl, mode, status, startedAt, finishedAt,
// elapsedMs, config } (null for a missing value), totals: OverviewTotals, views: { <viewId>: count },
// issues: { error, warning, notice, distinct } }`.
import type { DatabaseSync } from "node:sqlite";
import { META_KEYS } from "../../electron/engine/schema";
import { queryOverview } from "../../electron/features/crawl/crawlQuery";
import { brand } from "../../shared/brand";
import { CRAWL_STATUSES, RESUMABLE, type CrawlStatus } from "../../shared/crawl/status";
import { crawlStatusLabel } from "../../shared/crawl/labels";
import { isCrawlConfig } from "../../shared/crawl/protocol";
import type { CrawlConfig } from "../../shared/crawl/types";
import { VIEWS } from "../../shared/crawl/views";
import { durationLabel, formatCount } from "../../shared/format";
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { withCrawl } from "../crawlAccess";
import { safeText } from "../output/safeText";
import { renderKeyValues, renderTable } from "../output/table";
import { displayStatus, liveCrawlId, localTime, shortId } from "./crawlView";

const BIN = brand.packageName;

interface Meta {
  startUrl: string | null; mode: string | null; status: CrawlStatus | null;
  startedAt: number | null; finishedAt: number | null; elapsedMs: number | null; config: CrawlConfig | null;
}

const num = (s: string | undefined): number | null => {
  const n = s === undefined || s.trim() === "" ? NaN : Number(s);
  return Number.isFinite(n) ? n : null;
};

function readMeta(db: DatabaseSync): Meta {
  const m = new Map((db.prepare("SELECT key, value FROM meta").all() as { key: string; value: string }[]).map((r) => [r.key, r.value]));
  let config: CrawlConfig | null = null;
  try {
    const parsed: unknown = JSON.parse(m.get(META_KEYS.config) ?? "null");
    if (isCrawlConfig(parsed)) config = parsed;
  } catch { /* not JSON: no config */ }
  const status = m.get(META_KEYS.status);
  return {
    startUrl: m.get(META_KEYS.startUrl) ?? null, mode: m.get(META_KEYS.mode) ?? null,
    status: CRAWL_STATUSES.find((s) => s === status) ?? null,
    startedAt: num(m.get(META_KEYS.startedAt)), finishedAt: num(m.get(META_KEYS.finishedAt)), elapsedMs: num(m.get(META_KEYS.elapsedMs)), config,
  };
}

const settingsLine = (c: CrawlConfig): string =>
  [`concurrency ${c.concurrency}`, `delay ${c.delayMs} ms`, `max URLs ${c.maxUrls === 0 ? "no limit" : formatCount(c.maxUrls)}`,
    `max depth ${c.maxDepth === 0 ? "no limit" : c.maxDepth}`, `robots.txt ${c.respectRobots ? "respected" : "ignored"}`].join(", ");

export async function show(ctx: Context, args: ParsedCommand<"show">): Promise<number> {
  const live = liveCrawlId(ctx);
  return withCrawl(ctx, args.positionals.id, ({ record, path, db }) => {
    const meta = readMeta(db);
    const overview = queryOverview(db);
    const status = displayStatus(meta.status ?? record.status, record.id, live);
    const bySeverity = { error: overview.totals.errors, warning: overview.totals.warnings, notice: overview.totals.notices };
    const json = {
      crawl: record, file: path, displayStatus: status, meta, totals: overview.totals, views: overview.views,
      issues: { ...bySeverity, distinct: overview.issues.length },
    };
    ctx.out.result(json, () => {
      const a = ctx.out.ansi;
      const t = overview.totals;
      const id8 = shortId(record.id);
      const pairs: [string, string][] = [
        ["Name", safeText(record.name)], ["Id", record.id], ["Address", safeText(meta.startUrl ?? record.startUrl)], ["Mode", meta.mode ?? record.mode],
        ["Status", crawlStatusLabel(status)], ["Started", localTime(meta.startedAt ?? record.startedAt)], ["Duration", durationLabel(meta.elapsedMs)],
        ["URLs crawled", `${formatCount(t.crawled)} of ${formatCount(t.discovered)} discovered`],
        ["Internal", formatCount(t.internal)], ["External", formatCount(t.external)],
        ["Errors", t.errors > 0 ? a.red(formatCount(t.errors)) : formatCount(t.errors)],
        ["Warnings", t.warnings > 0 ? a.yellow(formatCount(t.warnings)) : formatCount(t.warnings)],
        ["Notices", formatCount(t.notices)],
        ["Settings", meta.config ? settingsLine(meta.config) : "—"],
      ];
      const views = renderTable(["View", "URLs"], VIEWS.map((v) => [v.label, formatCount(overview.views[v.id])]), { ansi: a, align: ["start", "end"] });
      const next = [`${BIN} issues ${id8}`, `${BIN} export ${id8} -o site.csv`, ...(RESUMABLE.includes(status) ? [`${BIN} resume ${id8}`] : [])];
      return `${renderKeyValues(pairs, a)}\n\n${views}\n\n${a.dim(`Next: ${next.join("   |   ")}`)}`;
    });
    return 0;
  });
}
