import { useCallback, useMemo, type ReactNode } from "react";
import { COLUMNS, isColumnId } from "../../../shared/crawl/columns";
import type { ViewId } from "../../../shared/crawl/views";
import { isColumnOfView, viewById } from "../../../shared/crawl/views";
import { DataGrid, type GridColumn } from "../../components/common/DataGrid";
import { usePagedRows, type PagedRows } from "../../hooks/usePagedRows";
import { cx } from "../../utils/cx";
import { formatCell } from "./cellFormat";
import { queryKey, rowsQuery, type QueryState } from "./crawlerModel";

/** The rows of the current query, a page at a time. `epoch` rises while the crawl adds data. */
export function useResultRows(crawlId: string, query: QueryState, epoch: number): PagedRows {
  return usePagedRows({
    queryKey: queryKey(crawlId, query),
    epoch,
    fetchPage: (offset, limit) => window.app.invoke("crawl:rows", rowsQuery(crawlId, query, offset, limit)),
  });
}

interface Props {
  rows: PagedRows;
  view: ViewId;
  sort: QueryState["sort"];
  dir: QueryState["dir"];
  selectedIndex: number | null;
  /** The crawl's start origin: addresses on it show as paths. */
  origin: string | null;
  empty: ReactNode;
  onSelect(index: number): void;
  onActivate(index: number): void;
  onSort(column: QueryState["sort"]): void;
}

/** The view's columns, drawn by type. Selecting a row reports its index; the caller reads its url id from `rows`. */
export function ResultsGrid({ rows, view, sort, dir, selectedIndex, origin, empty, onSelect, onActivate, onSort }: Props) {
  const columns = useMemo<GridColumn[]>(
    () => viewById(view).columns.map((id) => ({ id, label: COLUMNS[id].label, width: COLUMNS[id].width, align: COLUMNS[id].align, sortable: true })),
    [view],
  );
  const gridSort = useMemo(() => ({ column: sort, dir }), [sort, dir]);
  const renderCell = useCallback((columnId: string, value: Parameters<typeof formatCell>[1]) => {
    if (!isColumnId(columnId)) return null;
    const f = formatCell(COLUMNS[columnId].type, value, origin, columnId);
    return <span className={cx("crawler-cell", f.tone && `is-${f.tone}`)}>{f.text}</span>;
  }, [origin]);
  const sortBy = useCallback((column: string) => { if (isColumnOfView(view, column)) onSort(column); }, [view, onSort]);

  return (
    <DataGrid
      className="crawler-grid" ariaLabel="Crawled URLs" columns={columns} rowCount={rows.total}
      rowAt={rows.rowAt} onRange={rows.onRange} selectedIndex={selectedIndex} onSelect={onSelect} onActivate={onActivate}
      sort={gridSort} onSort={sortBy} renderCell={renderCell} empty={empty}
    />
  );
}
