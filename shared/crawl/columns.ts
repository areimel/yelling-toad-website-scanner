// Every column a results grid or a CSV export can show. One entry per `urls` column the page may see; the views
// (views.ts) pick and order them. Labels are short and sentence case; widths are px defaults the grid starts with.

/**
 * How a cell is drawn: `text` plain, `url` an address, `int` a count, `bytes` a size, `ms` a duration,
 * `status` an HTTP status code, `bool` 0/1/null, `enum` a fixed token (kind, index reason, error kind),
 * `time` a moment as ms since the epoch.
 */
export type ColumnType = "text" | "url" | "int" | "bytes" | "ms" | "status" | "bool" | "enum" | "time";

export interface ColumnDef {
  label: string;
  type: ColumnType;
  width: number;
  align: "start" | "end";
}

const text = (label: string, width = 240): ColumnDef => ({ label, type: "text", width, align: "start" });
const url = (label: string, width = 320): ColumnDef => ({ label, type: "url", width, align: "start" });
const int = (label: string, width = 80): ColumnDef => ({ label, type: "int", width, align: "end" });
const en = (label: string, width = 110): ColumnDef => ({ label, type: "enum", width, align: "start" });

export const COLUMNS = {
  address: url("Address", 380),
  status: { label: "Status", type: "status", width: 70, align: "end" },
  statusText: text("Status text", 130),
  contentType: text("Content type", 170),
  kind: en("Kind", 80),
  indexable: { label: "Indexable", type: "bool", width: 90, align: "start" },
  indexReason: en("Indexability", 130),
  title: text("Title", 300),
  titleLen: int("Title length", 90),
  titleCount: int("Titles", 70),
  metaDesc: text("Meta description", 320),
  descLen: int("Desc. length", 90),
  descCount: int("Descriptions", 90),
  h1: text("H1", 260),
  h1Len: int("H1 length", 80),
  h1Count: int("H1s", 60),
  h2: text("First H2", 240),
  h2Count: int("H2s", 60),
  canonical: url("Canonical", 300),
  canonicalCount: int("Canonicals", 90),
  metaRobots: text("Meta robots", 160),
  xRobots: text("X-Robots-Tag", 160),
  wordCount: int("Words", 80),
  size: { label: "Size", type: "bytes", width: 90, align: "end" },
  responseMs: { label: "Response time", type: "ms", width: 110, align: "end" },
  depth: int("Depth", 70),
  inlinks: int("Inlinks", 80),
  outlinks: int("Outlinks", 80),
  extOutlinks: int("External outlinks", 120),
  redirectUrl: url("Redirect to", 300),
  lang: text("Language", 90),
  rendered: { label: "Rendered", type: "bool", width: 90, align: "start" },
  error: en("Error", 100),
  crawledAt: { label: "Crawled", type: "time", width: 150, align: "start" },
} as const satisfies Record<string, ColumnDef>;

export type ColumnId = keyof typeof COLUMNS;

/** Every column id, in the order above. Usable with `v.oneOf(COLUMN_IDS)`. */
export const COLUMN_IDS = Object.keys(COLUMNS) as readonly ColumnId[] as readonly [ColumnId, ...ColumnId[]];

export const isColumnId = (x: unknown): x is ColumnId => typeof x === "string" && Object.hasOwn(COLUMNS, x);
