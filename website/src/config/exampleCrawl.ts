// The example crawl the home page's app replicas show: a small business site, numbers that add up.
// Labels come from shared/crawl/ so the replicas never invent a tab, column, severity or issue name.
import { COLUMNS, type ColumnId } from "../../../shared/crawl/columns";
import { ISSUES, SEVERITIES } from "../../../shared/crawl/issues";
import { INDEX_REASON_LABEL } from "../../../shared/crawl/labels";
import { PREDICATES, VIEWS } from "../../../shared/crawl/views";
import type { Severity } from "../../../shared/crawl/types";
import { durationLabel, formatCount } from "../../../shared/format";

export const EXAMPLE_ADDRESS = "https://example.com";
export const EXAMPLE_CRAWLED = 312;

export interface ExampleIssue { id: string; label: string; count: number; severity: Severity }
const issue = (id: string, count: number): ExampleIssue => {
  const def = ISSUES.find((i) => i.id === id);
  if (!def) throw new Error(`Unknown issue ${id}`);
  return { id, label: def.label, count, severity: def.severity };
};

/** Every issue the example crawl found, most common first within its severity. */
export const EXAMPLE_ISSUES: readonly ExampleIssue[] = [
  issue("broken_internal_link", 14), issue("status_4xx", 6), issue("title_missing", 3), issue("status_5xx", 1),
  issue("desc_missing", 31), issue("img_missing_alt", 22), issue("title_duplicate", 18), issue("h1_missing", 9),
  issue("title_long", 26), issue("thin_content", 15), issue("redirect_3xx", 11), issue("url_params", 8),
];

export const EXAMPLE_SEVERITIES = SEVERITIES.map((s) => {
  const issues = EXAMPLE_ISSUES.filter((i) => i.severity === s.id);
  return { id: s.id, label: s.label, count: issues.reduce((n, i) => n + i.count, 0), issues };
});
export const EXAMPLE_ISSUE_TOTAL = EXAMPLE_ISSUES.reduce((n, i) => n + i.count, 0);
export const EXAMPLE_ERROR_COUNT = EXAMPLE_SEVERITIES.find((s) => s.id === "error")?.count ?? 0;
/** The issue row drawn as selected in the panel. */
export const EXAMPLE_SELECTED_ISSUE = "title_duplicate";

const TAB_COUNTS: Record<string, number> = {
  internal: 312, external: 47, response: 359, url: 312, titles: 268, descriptions: 268, headings: 268,
  canonicals: 268, directives: 268, images: 94,
};
export const EXAMPLE_TABS = VIEWS.map((v) => ({ id: v.id, label: v.label, count: TAB_COUNTS[v.id] ?? 0 }));
export const EXAMPLE_SELECTED_TAB = "internal";
export const EXAMPLE_FILTER = PREDICATES.all.label;

export const EXAMPLE_STATS = [
  { label: "Crawled", value: formatCount(EXAMPLE_CRAWLED), danger: false },
  { label: "Queued", value: "0", danger: false },
  { label: "Errors", value: formatCount(EXAMPLE_ERROR_COUNT), danger: true },
  { label: "Issues", value: formatCount(EXAMPLE_ISSUE_TOTAL), danger: false },
  { label: "Elapsed", value: durationLabel(108_000), danger: false },
] as const;

export const EXAMPLE_COLUMNS: readonly { id: ColumnId; label: string; align: "start" | "end" }[] = (
  ["address", "status", "indexReason", "title", "titleLen", "wordCount", "responseMs", "inlinks"] as const
).map((id) => ({ id, label: COLUMNS[id].label, align: COLUMNS[id].align }));

export interface ExampleRow {
  address: string; status: number; indexReason: string; title: string; titleLen: number;
  wordCount: number; responseMs: number; inlinks: number;
}
const row = (address: string, status: number, reason: keyof typeof INDEX_REASON_LABEL, title: string,
  words: number, ms: number, inlinks: number): ExampleRow => ({
  address, status, indexReason: INDEX_REASON_LABEL[reason], title, titleLen: title.length, wordCount: words,
  responseMs: ms, inlinks,
});

export const EXAMPLE_ROWS: readonly ExampleRow[] = [
  row("/", 200, "ok", "Harbour Street Studio | Web design in Leeds", 642, 184, 311),
  row("/services/", 200, "ok", "Our services | Harbour Street Studio", 518, 203, 96),
  row("/services/web-design/", 200, "ok", "Web design for small businesses", 934, 241, 58),
  row("/blog/choosing-a-domain-name/", 200, "ok", "How to choose a domain name that lasts", 1288, 312, 24),
  row("/old-pricing", 301, "redirect", "", 0, 96, 12),
  row("/team/jane", 404, "client_error", "Page not found", 38, 121, 3),
  row("/contact/", 200, "ok", "Contact us | Harbour Street Studio", 164, 177, 140),
  row("/blog/", 200, "ok", "Blog | Harbour Street Studio", 402, 266, 77),
  row("/about/", 200, "ok", "About the studio", 756, 198, 85),
];
export const EXAMPLE_SELECTED_ROW = 2;

export const EXAMPLE_DETAIL_TABS = ["Details", "Inlinks", "Outlinks", "Images", "Headers"] as const;
export const EXAMPLE_DETAIL: readonly { key: string; value: string }[] = [
  { key: "Address", value: "https://example.com/services/web-design/" },
  { key: "Status", value: "200 OK" },
  { key: "Indexability", value: INDEX_REASON_LABEL.ok },
  { key: "Canonical", value: "https://example.com/services/web-design/" },
  { key: "H1", value: "Web design for small businesses" },
];
