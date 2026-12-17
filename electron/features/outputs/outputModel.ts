// Reads a crawl file into the models the sitemap and report writers use. Never imports electron.
import type { DatabaseSync } from "node:sqlite";
import { ISSUE_BY_ID, ISSUE_IDS, SEVERITIES, type IssueId } from "../../../shared/crawl/issues";
import { healSavedConfig } from "../../../shared/crawl/protocol";
import { CRAWL_MODES, CRAWL_STATUSES, type CrawlMode, type CrawlStatus } from "../../../shared/crawl/status";
import type { CrawlConfig, OverviewTotals, Severity } from "../../../shared/crawl/types";
import { META_KEYS } from "../../engine/schema";
import { queryOverview } from "../crawl/crawlQuery";
import {
  EXAMPLES_SQL, FIRST_ROW_SQL, INDEXABLE_SQL, META_ROWS_SQL, PAGES_ALL_SQL, PAGES_INDEXABLE_SQL, ROW_BY_ID_SQL,
  START_ROW_SQL, STATUS_CLASSES_SQL, TOP_PAGES_SQL,
} from "./outputSql";

export interface SitemapPage {
  id: number; url: string; origin: string; path: string; depth: number; title: string | null; status: number | null;
  indexable: boolean; indexReason: string | null; inlinks: number; lastModified: string | null;
}

export interface CrawlFacts {
  crawlId: string; startUrl: string; siteOrigin: string; mode: CrawlMode; status: CrawlStatus;
  startedAt: number | null; finishedAt: number | null; config: CrawlConfig;
}

export const EXAMPLES_PER_ISSUE = 5;
export const TOP_PAGES = 10;
const MAX_HOPS = 10;

type Raw = Record<string, unknown>;
const num = (x: unknown): number => (typeof x === "number" ? x : 0);
const numOrNull = (x: unknown): number | null => (typeof x === "number" ? x : null);
const strOrNull = (x: unknown): string | null => (typeof x === "string" ? x : null);

function originOf(url: string): string | null {
  try { return new URL(url).origin; } catch { return null; }
}

/** The origin of the page the start URL ends at (first 200 along redirect_to, at most 10 hops), else the start URL's own. */
function findSiteOrigin(db: DatabaseSync, startUrl: string): string {
  let row = (db.prepare(START_ROW_SQL).get(startUrl) ?? db.prepare(FIRST_ROW_SQL).get()) as Raw | undefined;
  for (let hop = 0; row !== undefined && hop <= MAX_HOPS; hop++) {
    if (row.status === 200 && typeof row.url === "string") return originOf(row.url) ?? originOf(startUrl) ?? "";
    const next = numOrNull(row.redirect_to);
    if (next === null) break;
    row = db.prepare(ROW_BY_ID_SQL).get(next) as Raw | undefined;
  }
  return originOf(startUrl) ?? "";
}

function parseConfig(text: string | undefined): CrawlConfig {
  let raw: unknown = null;
  try { raw = text === undefined ? null : JSON.parse(text); } catch { raw = null; }
  const config = healSavedConfig(raw);
  if (config === null) throw new Error("This crawl's settings could not be read");
  return config;
}

export function readCrawlFacts(db: DatabaseSync, crawlId: string): CrawlFacts {
  const meta = new Map<string, string>();
  for (const r of db.prepare(META_ROWS_SQL).all() as Raw[]) if (typeof r.key === "string" && typeof r.value === "string") meta.set(r.key, r.value);
  const startUrl = meta.get(META_KEYS.startUrl) ?? "";
  const mode = CRAWL_MODES.find((m) => m === meta.get(META_KEYS.mode)) ?? "raw";
  const status = CRAWL_STATUSES.find((s) => s === meta.get(META_KEYS.status)) ?? "done";
  const ms = (k: string): number | null => { const n = Number(meta.get(k)); return meta.has(k) && Number.isFinite(n) ? n : null; };
  return {
    crawlId, startUrl, siteOrigin: findSiteOrigin(db, startUrl), mode, status,
    startedAt: ms(META_KEYS.startedAt), finishedAt: ms(META_KEYS.finishedAt), config: parseConfig(meta.get(META_KEYS.config)),
  };
}

function isoDate(header: string | null): string | null {
  if (header === null) return null;
  const t = Date.parse(header);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

function toPage(r: Raw): SitemapPage | null {
  const url = strOrNull(r.url);
  if (url === null) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const depth = u.pathname.split("/").filter((s) => s !== "").length;
  return {
    id: num(r.id), url, origin: u.origin, path: u.pathname + u.search, depth, title: strOrNull(r.title), status: numOrNull(r.status),
    indexable: r.indexable === 1, indexReason: strOrNull(r.index_reason), inlinks: num(r.inlinks), lastModified: isoDate(strOrNull(r.last_modified)),
  };
}

/** Internal fetched HTML pages by url; unless `all`, only 200 and indexable; `xmlOnly` keeps the site's own origin. */
export function selectSitemapPages(db: DatabaseSync, facts: CrawlFacts, o: { all: boolean; xmlOnly: boolean }): Iterable<SitemapPage> {
  const stmt = db.prepare(o.all ? PAGES_ALL_SQL : PAGES_INDEXABLE_SQL);
  return (function* () {
    for (const r of stmt.iterate() as Iterable<Raw>) {
      const p = toPage(r);
      if (p !== null && (!o.xmlOnly || p.origin === facts.siteOrigin)) yield p;
    }
  })();
}

export type StatusClass = "2xx" | "3xx" | "4xx" | "5xx" | "none";
export interface ReportModel {
  facts: CrawlFacts; generatedAt: number; totals: OverviewTotals;
  statusClasses: { cls: StatusClass; count: number }[];
  indexable: { yes: number; no: number };
  issues: { id: IssueId; label: string; severity: Severity; count: number; examples: string[] }[];
  topPages: { url: string; issueCount: number; errors: number }[];
  otherOriginPages: number; sitemapFiles: string[];
}

const CLASS_ORDER: StatusClass[] = ["2xx", "3xx", "4xx", "5xx", "none"];

export function readReportModel(db: DatabaseSync, facts: CrawlFacts, generatedAt: number, sitemapFiles: string[]): ReportModel {
  const overview = queryOverview(db);
  const byClass = new Map<string, number>();
  for (const r of db.prepare(STATUS_CLASSES_SQL).all() as Raw[]) byClass.set(String(r.cls), num(r.n));
  const ind = db.prepare(INDEXABLE_SQL).get() as Raw;
  const examples = new Map<string, string[]>();
  for (const r of db.prepare(EXAMPLES_SQL).all(EXAMPLES_PER_ISSUE) as Raw[]) {
    if (typeof r.issue !== "string" || typeof r.url !== "string") continue;
    const list = examples.get(r.issue) ?? [];
    if (list.length < EXAMPLES_PER_ISSUE) list.push(r.url);
    examples.set(r.issue, list);
  }
  const catalogue = new Map(ISSUE_IDS.map((id, k) => [id, k]));
  const issues = overview.issues
    .map((i) => ({ id: i.id, label: ISSUE_BY_ID[i.id].label, severity: ISSUE_BY_ID[i.id].severity, count: i.count, examples: examples.get(i.id) ?? [] }))
    .sort((a, b) => SEVERITIES.findIndex((s) => s.id === a.severity) - SEVERITIES.findIndex((s) => s.id === b.severity)
      || (catalogue.get(a.id) ?? 0) - (catalogue.get(b.id) ?? 0));
  const topPages = (db.prepare(TOP_PAGES_SQL).all(TOP_PAGES) as Raw[]).flatMap((r) =>
    typeof r.url === "string" ? [{ url: r.url, issueCount: num(r.issue_count), errors: num(r.errors) }] : []);
  let otherOriginPages = 0;
  for (const p of selectSitemapPages(db, facts, { all: false, xmlOnly: false })) if (p.origin !== facts.siteOrigin) otherOriginPages++;
  return {
    facts, generatedAt, totals: overview.totals,
    statusClasses: CLASS_ORDER.map((cls) => ({ cls, count: byClass.get(cls) ?? 0 })).filter((c) => c.count > 0),
    indexable: { yes: num(ind.yes), no: num(ind.no) }, issues, topPages, otherOriginPages, sitemapFiles,
  };
}
