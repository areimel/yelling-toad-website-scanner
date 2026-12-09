import { DataGrid, type GridColumn } from "../../../../components/common/DataGrid";
import { Live } from "../../Live";
import type { CatalogueEntry } from "../../types";
import type { Cell } from "../../../../../shared/crawl/types";

const COLUMNS: GridColumn[] = [
  { id: "address", label: "Address", width: 300, sortable: true },
  { id: "status", label: "Status", width: 80, align: "end", sortable: true },
  { id: "title", label: "Title", width: 260, sortable: true },
  { id: "words", label: "Word count", width: 110, align: "end", sortable: true },
  { id: "inlinks", label: "Inlinks", width: 90, align: "end", sortable: true },
];

const SECTIONS = ["blog", "products", "docs", "about", "support", "careers", "press"];
const STATUSES = [200, 200, 200, 200, 200, 301, 404, 200, 500, 200];

/** Deterministic crawl-like rows, built once. */
const ROWS: Cell[][] = Array.from({ length: 2000 }, (_, i) => {
  const section = SECTIONS[i % SECTIONS.length];
  return [
    `https://example.com/${section}/page-${i + 1}`,
    STATUSES[(i * 7) % STATUSES.length],
    i % 23 === 0 ? null : `${section[0].toUpperCase()}${section.slice(1)} page ${i + 1} | Example`,
    (i * 37) % 1900 + 20,
    (i * 13) % 140,
  ];
});

type Sort = { column: string; dir: "asc" | "desc" } | null;

function sorted(sort: Sort): Cell[][] {
  if (!sort) return ROWS;
  const i = COLUMNS.findIndex((c) => c.id === sort.column);
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...ROWS].sort((a, b) => {
    const x = a[i], y = b[i];
    if (x === y) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (x < y ? -1 : 1) * sign;
  });
}

export const entry = {
  id: "data-grid",
  title: "DataGrid",
  family: "display",
  source: "renderer/components/common/DataGrid.tsx",
  exports: ["DataGrid", "GridColumn", "DataGridProps"],
  purpose: "A virtualized table for very many rows: fixed row height, a sticky header, sortable and resizable columns, one selected row and keyboard movement. Only the rows in view are in the page, so hundreds of thousands of rows stay smooth.",
  useFor: [
    "The crawl results: one row per address, loaded in pages through rowAt and onRange.",
    "Any long list of records with several columns that the reader sorts and scans.",
  ],
  notFor: [
    "A short list of one-line items: use List or Ledger.",
    "Rows of different heights or rows that expand: the height is fixed by --row-h.",
    "Editing cells in place.",
  ],
  snippet: "<DataGrid ariaLabel=\"Pages\" columns={columns} rowCount={total} rowAt={rowAt} onRange={onRange}\n  selectedIndex={sel} onSelect={setSel} sort={sort} onSort={toggleSort} />",
  specimens: [
    {
      label: "2,000 rows, sort and select", wide: true, minHeight: 340,
      render: () => (
        <Live<{ sort: Sort; sel: number | null }> initial={{ sort: null, sel: 3 }}>
          {(s, set) => {
            const rows = sorted(s.sort);
            return (
              <div style={{ height: 320 }}>
                <DataGrid
                  ariaLabel="Crawled pages" columns={COLUMNS} rowCount={rows.length} rowAt={(i) => rows[i]}
                  selectedIndex={s.sel} onSelect={(sel) => set({ ...s, sel })}
                  sort={s.sort}
                  onSort={(column) => set({ ...s, sort: s.sort?.column === column ? { column, dir: s.sort.dir === "asc" ? "desc" : "asc" } : { column, dir: "asc" } })}
                />
              </div>
            );
          }}
        </Live>
      ),
    },
    {
      label: "Loading rows", wide: true, minHeight: 200,
      render: () => (
        <div style={{ height: 180 }}>
          <DataGrid
            ariaLabel="Loading pages" columns={COLUMNS} rowCount={40}
            rowAt={(i) => (i < 3 ? ROWS[i] : undefined)}
            selectedIndex={null} onSelect={() => {}} sort={null} onSort={() => {}}
          />
        </div>
      ),
    },
    {
      label: "Empty", wide: true, minHeight: 200,
      render: () => (
        <div style={{ height: 180 }}>
          <DataGrid
            ariaLabel="No pages" columns={COLUMNS} rowCount={0} rowAt={() => undefined}
            selectedIndex={null} onSelect={() => {}} sort={null} onSort={() => {}}
            empty="No pages match this filter."
          />
        </div>
      ),
    },
  ],
  notes: [
    "Row height is the --row-h token, read once. The grid fills its parent: give the parent a height.",
    "rowAt(i) returning undefined draws a quiet placeholder row; onRange(first, last) tells the data hook which rows to load.",
    "Drag the right edge of a header to resize (60 to 1200 px); double-click the edge to reset. Widths are kept by column id.",
    "The grid is one tab stop. With focus in it: Up, Down, PageUp, PageDown, Home and End move the selection, Enter activates.",
    "Cells are single-line text; pass renderCell to draw a badge or a link. Crawled strings are rendered as text only.",
    "Styles are in renderer/styles/grid.css; the maths is in gridModel.ts.",
  ],
} satisfies CatalogueEntry;
