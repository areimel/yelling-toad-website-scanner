import { IssuesPanel } from "../../../crawler/IssuesPanel";
import type { Overview } from "../../../../../shared/crawl/types";
import { Live } from "../../Live";
import type { CatalogueEntry } from "../../types";

const SAMPLE = {
  issues: [
    { id: "status_4xx", count: 14 }, { id: "status_5xx", count: 2 }, { id: "broken_internal_link", count: 9 }, { id: "title_missing", count: 6 },
    { id: "title_duplicate", count: 38 }, { id: "desc_missing", count: 112 }, { id: "h1_missing", count: 21 }, { id: "http_url", count: 3 },
    { id: "redirect_3xx", count: 47 }, { id: "title_long", count: 64 }, { id: "title_short", count: 15 }, { id: "thin_content", count: 29 },
    { id: "img_large", count: 18 }, { id: "url_params", count: 8 },
  ],
  views: {}, filters: {},
  totals: { discovered: 1240, crawled: 1240, internal: 1100, external: 140, errors: 25, warnings: 183, notices: 181 },
} as unknown as Overview;

const frame = (children: React.ReactNode) => <div style={{ width: 300, height: 520, display: "flex" }}>{children}</div>;

export const entry = {
  id: "crawl-issues-panel",
  title: "Crawler issues panel",
  family: "patterns",
  source: "renderer/apps/crawler/IssuesPanel.tsx",
  exports: ["IssuesPanel"],
  purpose: "The crawler's signature panel: three stepped level meters (errors, warnings, notices) lit on a logarithmic scale of their share of all issues, with every issue under its severity as a button that filters the table.",
  useFor: [
    "Showing a crawl's problems by loudness, and filtering the results table to one of them.",
  ],
  notFor: [
    "A general breakdown of counts: use BarList.",
    "A single headline number: use Readout.",
  ],
  snippet: "<IssuesPanel overview={overview} view={view} filter={filter}\n  onPick={(v, f) => dispatch({ type: \"pick\", view: v, filter: f })} />",
  specimens: [
    { label: "Nothing selected", width: 300, render: () => frame(<IssuesPanel overview={SAMPLE} view="internal" filter="all" onPick={() => {}} />) },
    {
      label: "Interactive, one issue selected", width: 300,
      render: () => (
        <Live initial={{ view: "titles", filter: "title_duplicate" } as { view: "titles" | "internal" | "response"; filter: string }}>
          {(s, set) => frame(<IssuesPanel overview={SAMPLE} view={s.view} filter={s.filter as never} onPick={(view, filter) => set({ view: view as never, filter })} />)}
        </Live>
      ),
    },
    { label: "No issues, crawl finished", width: 300, render: () => frame(<IssuesPanel overview={{ ...SAMPLE, issues: [] }} view="internal" filter="all" onPick={() => {}} />) },
    { label: "Loading", width: 300, render: () => frame(<IssuesPanel overview={null} view="internal" filter="all" onPick={() => {}} />) },
  ],
  notes: [
    "Meters light up to 20 segments on a log scale (log of the severity's count over log of all issues), like a real level meter, so a small but serious count is never silent. Any non-empty severity lights at least one.",
    "Rows are one tab stop; Up, Down, Home and End move between them. Clicking the selected row clears the filter.",
  ],
} satisfies CatalogueEntry;
