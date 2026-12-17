// The shapes the output builders read a crawl into, and what the Reports sheet reads back over IPC. Types only.
import type { IssueId } from "./issues";
import type { CrawlMode, CrawlStatus } from "./status";
import type { CrawlConfig, OverviewTotals, Severity } from "./types";

export interface SitemapPage {
  id: number; url: string; origin: string; path: string; depth: number; title: string | null; status: number | null;
  indexable: boolean; indexReason: string | null; inlinks: number; lastModified: string | null;
}

export interface CrawlFacts {
  crawlId: string; startUrl: string; siteOrigin: string; mode: CrawlMode; status: CrawlStatus;
  startedAt: number | null; finishedAt: number | null; config: CrawlConfig;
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

/** One child in the sitemap tree, without its own children (the page asks for them when a node opens). */
export interface TreeNodeRow {
  segment: string; path: string; title: string | null; url: string | null; count: number; hasChildren: boolean;
}

/** A site the sitemap lists pages of: its origin, the page count and the home page's address and title, when crawled. */
export interface SitemapOrigin { origin: string; count: number; title: string | null; url: string | null }
