// The per-severity issue counts, named `issueCounts` in every JSON result (`totals` always means OverviewTotals).
import type { OverviewTotals } from "../shared/crawl/types";

export interface IssueCounts { error: number; warning: number; notice: number }

export const issueCounts = (t: OverviewTotals): IssueCounts => ({ error: t.errors, warning: t.warnings, notice: t.notices });
