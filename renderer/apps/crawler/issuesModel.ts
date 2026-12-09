// Pure model of the Issues panel: the overview's issue counts grouped by severity, the meter maths, and the
// keyboard moves of the row list. No React, no electron.
import { ISSUE_BY_ID, ISSUE_IDS, SEVERITIES, type IssueId } from "../../../shared/crawl/issues";
import type { Overview, OverviewTotals, Severity } from "../../../shared/crawl/types";
import type { FilterId, ViewId } from "../../../shared/crawl/views";

export interface IssueRowModel {
  id: IssueId;
  label: string;
  help: string;
  count: number;
  /** count / the largest issue count in the whole panel, 0..1: one scale across the three sections. */
  share: number;
  view: ViewId;
}

export interface SeverityGroup {
  severity: Severity;
  label: string;
  /** Sum of the counts of this severity's issues. */
  total: number;
  /** Lit segments of this severity's level meter (see litSegments). */
  lit: number;
  rows: IssueRowModel[];
}

/** Segments in a level meter. */
export const METER_SEGMENTS = 20;

const CATALOGUE_ORDER = new Map<string, number>(ISSUE_IDS.map((id, i) => [id, i]));

/** Severity sections in the order Errors, Warnings, Notices. Unknown ids and counts of 0 or less are ignored. */
export function groupIssues(overview: Overview): SeverityGroup[] {
  const known = overview.issues.filter((i) => Object.hasOwn(ISSUE_BY_ID, i.id) && Number.isFinite(i.count) && i.count > 0);
  const grand = known.reduce((n, i) => n + i.count, 0);
  const top = known.reduce((n, i) => Math.max(n, i.count), 0);
  return SEVERITIES.map(({ id: severity, label }) => {
    const rows = known
      .filter((i) => ISSUE_BY_ID[i.id].severity === severity)
      .sort((a, b) => b.count - a.count || (CATALOGUE_ORDER.get(a.id) ?? 0) - (CATALOGUE_ORDER.get(b.id) ?? 0))
      .map((i): IssueRowModel => {
        const def = ISSUE_BY_ID[i.id];
        return { id: def.id, label: def.label, help: def.help, count: i.count, share: top > 0 ? i.count / top : 0, view: def.view };
      });
    const total = rows.reduce((n, r) => n + r.count, 0);
    return { severity, label, total, lit: litSegments(total, grand), rows };
  });
}

export function totalIssues(groups: readonly SeverityGroup[]): number {
  return groups.reduce((n, g) => n + g.total, 0);
}

/**
 * Lit segments of a level meter, on a logarithmic scale like a real one: log(1 + count) against log(1 + total), so a
 * small but serious count still reads as loud. 0 for no issues, at least 1 for any, at most `segments`.
 */
export function litSegments(count: number, total: number, segments = METER_SEGMENTS): number {
  if (!Number.isFinite(count) || !Number.isFinite(total) || count <= 0 || total <= 0) return 0;
  const lit = Math.round((segments * Math.log1p(count)) / Math.log1p(total));
  return Math.min(segments, Math.max(1, lit));
}

/** The row ids in panel order (the order of the roving focus). */
export function rowOrder(groups: readonly SeverityGroup[]): IssueId[] {
  return groups.flatMap((g) => g.rows.map((r) => r.id));
}

/** Whether this issue row is the table's current filter. */
export function isSelectedIssue(row: Pick<IssueRowModel, "id" | "view">, view: ViewId, filter: FilterId): boolean {
  return row.id === filter && row.view === view;
}

/** What a click on a row asks for: pick the issue, or clear the filter when it is already the one shown. */
export function pickTarget(row: Pick<IssueRowModel, "id" | "view">, view: ViewId, filter: FilterId): { view: ViewId; filter: FilterId } {
  return isSelectedIssue(row, view, filter) ? { view: row.view, filter: "all" } : { view: row.view, filter: row.id };
}

/** The help sentence of the selected issue, or null. */
export function selectedHelp(groups: readonly SeverityGroup[], view: ViewId, filter: FilterId): string | null {
  for (const g of groups) for (const r of g.rows) if (isSelectedIssue(r, view, filter)) return r.help;
  return null;
}

/** Index the roving focus moves to for Up/Down/Home/End; null for any other key. Clamped, not wrapped. */
export function moveFocus(current: number, count: number, key: string): number | null {
  if (count <= 0) return null;
  const at = Math.min(Math.max(current, 0), count - 1);
  if (key === "ArrowDown") return Math.min(count - 1, at + 1);
  if (key === "ArrowUp") return Math.max(0, at - 1);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * Whether the crawl looks unfinished, judged from the overview alone: some discovered URLs are not crawled yet,
 * or nothing has been counted. Used to word the "no issues" state.
 */
export function looksUnfinished(totals: OverviewTotals): boolean {
  return totals.discovered === 0 || totals.crawled < totals.discovered;
}
