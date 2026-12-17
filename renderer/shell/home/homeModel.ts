import { hostOfUrl } from "../../../shared/crawl/startUrl";
import type { Job } from "../../../shared/collections/jobs";
import type { Crawl } from "../../../shared/collections/crawls";
import { canResume, isActive, sortCrawls } from "../../../shared/crawl/crawlRecord";
import type { ChangelogEntry } from "../../../shared/changelog";
import type { UpdateStatus } from "../../../shared/ipc/app";

/** The newest `n` crawls. */
export const recentCrawls = (items: readonly Crawl[], n: number): Crawl[] => sortCrawls(items).slice(0, n);

/** The newest crawl that is fetching or analysing, or null. */
export const activeCrawl = (items: readonly Crawl[]): Crawl | null => sortCrawls(items).find((c) => isActive(c.status)) ?? null;

/** The newest crawl that can be resumed (paused or interrupted), or null. */
export const resumeCandidate = (items: readonly Crawl[]): Crawl | null => sortCrawls(items).find((c) => canResume(c.status)) ?? null;

/** The newest `n` changelog entries; the changelog is already newest first. */
export const newsEntries = (entries: readonly ChangelogEntry[], n: number): ChangelogEntry[] => entries.slice(0, n);

/** The first waiting job that has not failed to start, and how many others wait; null when none can go. */
export function upNext(jobs: readonly Job[]): { host: string; more: number } | null {
  const ok = jobs.filter((j) => j.lastError === "");
  if (ok.length === 0) return null;
  return { host: hostOfUrl(ok[0].startUrl) || ok[0].startUrl, more: ok.length - 1 };
}

export type TileAction = "crawls" | "jobs" | "reports" | "settings" | "data-folder" | "shortcuts";
export interface HomeTile { action: TileAction; label: string; commandId?: string }

/** The shortcut tiles. `commandId` names the command whose key is shown; the key itself comes from the command table. */
export const HOME_TILES: readonly HomeTile[] = [
  { action: "crawls", label: "All crawls", commandId: "go.crawls" },
  { action: "jobs", label: "Jobs", commandId: "go.jobs" },
  { action: "reports", label: "Reports", commandId: "go.reports" },
  { action: "settings", label: "Settings", commandId: "shell.settings" },
  { action: "data-folder", label: "Data folder" },
  { action: "shortcuts", label: "Keyboard shortcuts", commandId: "shell.shortcuts" },
];

/** The words of the update notice, or null when there is nothing to say (off, checking, current, failed). */
export function updateNotice(status: UpdateStatus | null): { title: string; name: string; version: string } | null {
  if (!status || status.state !== "available" || !status.latest) return null;
  return { title: `Version ${status.latest.version} is available`, name: status.latest.name, version: status.latest.version };
}

/** How long to wait before asking again when the first check was still running; null when no second ask is needed. */
export const RECHECK_MS = 10_000;
export const shouldRecheck = (status: UpdateStatus | null): boolean => status?.state === "checking";
