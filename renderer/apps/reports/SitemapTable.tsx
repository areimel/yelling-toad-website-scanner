import { useEffect, useState } from "react";
import { DataGrid, type GridColumn } from "../../components/common/DataGrid";
import { TextField } from "../../components/common/TextField";
import { usePagedRows } from "../../hooks/usePagedRows";
import { sitemapRowCells } from "./reportsModel";

const COLUMNS: GridColumn[] = [
  { id: "url", label: "Address", width: 420 },
  { id: "title", label: "Title", width: 280 },
  { id: "status", label: "Status", width: 70, align: "end" },
  { id: "indexable", label: "Indexable", width: 90 },
  { id: "inlinks", label: "Inlinks", width: 80, align: "end" },
];
const NO_SORT = null;
const noop = (): void => undefined;

/** Every page of the sitemap in a grid, in address order, with a search over addresses and titles. */
export function SitemapTable({ crawlId }: { crawlId: string }) {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => { const t = setTimeout(() => { setSearch(draft); setSelected(null); }, 250); return () => clearTimeout(t); }, [draft]);

  const rows = usePagedRows({
    queryKey: `${crawlId}|${search}`, epoch: 0,
    fetchPage: async (offset, limit) => {
      const r = await window.app.invoke("outputs:sitemap-rows", { crawlId, outputId: "sitemap", offset, limit, search });
      return { total: r.total, offset, ids: r.rows.map((p) => p.id), rows: r.rows.map(sitemapRowCells) };
    },
  });

  return (
    <div className="reports-table">
      <div className="reports-table-bar">
        <TextField type="search" label="Search the sitemap" hideLabel placeholder="Search address or title" value={draft} onChange={setDraft} className="reports-search" />
        <span className="reports-count" aria-live="polite">{rows.status === "ready" ? `${rows.total.toLocaleString()} ${rows.total === 1 ? "page" : "pages"}` : ""}</span>
      </div>
      <DataGrid className="reports-grid" ariaLabel="Sitemap pages" columns={COLUMNS} rowCount={rows.total} rowAt={rows.rowAt} onRange={rows.onRange}
        selectedIndex={selected} onSelect={setSelected} sort={NO_SORT} onSort={noop}
        empty={<p className="reports-note">{rows.status === "error" ? rows.error : rows.status === "loading" ? "Loading…" : "No page matches."}</p>} />
    </div>
  );
}
