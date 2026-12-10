import { useCallback, useMemo } from "react";
import { DataGrid } from "../../components/common/DataGrid";
import { usePagedRows } from "../../hooks/usePagedRows";
import type { Cell } from "../../../shared/crawl/types";
import { EMPTY, httpTone } from "../../../shared/crawl/labels";
import { cx } from "../../utils/cx";
import { LINKS_EMPTY, LINKS_QUERY, linkCells, linkColumns, statusCell, type LinksUse } from "./detailModel";

interface Props { crawlId: string; urlId: number; epoch: number; use: LinksUse }

const NO_SORT = null;
const noop = (): void => {};
/** Module scope, so the grid's memoised rows keep one renderCell across renders. */
const renderCell = (column: string, value: Cell) => {
  if (column === "status") return <span className={cx("crawler-detail-status", `is-${httpTone(value)}`)}>{statusCell(value)}</span>;
  if (value === null || value === "") return EMPTY;
  return String(value);
};

/** Inlinks, Outlinks and Images: one grid over `crawl:links`, paged as it scrolls. */
export function LinksTable({ crawlId, urlId, epoch, use }: Props) {
  const { dir, kind } = LINKS_QUERY[use];
  const fetchPage = useCallback(async (offset: number, limit: number) => {
    const page = await window.app.invoke("crawl:links", { crawlId, urlId, dir, kind, offset, limit });
    return { total: page.total, offset, ids: page.rows.map((r) => r.urlId), rows: page.rows.map(linkCells) };
  }, [crawlId, urlId, dir, kind]);
  const rows = usePagedRows({ queryKey: `${crawlId}:${urlId}:${dir}:${kind}`, epoch, fetchPage });

  const columns = useMemo(() => linkColumns(use), [use]);

  if (rows.status === "error") return <p className="crawler-detail-error" role="alert">{`Could not load these links: ${rows.error ?? "unknown error"}`}</p>;
  return (
    <DataGrid
      className="crawler-detail-grid"
      ariaLabel={use === "inlinks" ? "Inlinks" : use === "outlinks" ? "Outlinks" : "Images"}
      columns={columns} rowCount={rows.total} rowAt={rows.rowAt} onRange={rows.onRange}
      selectedIndex={null} onSelect={noop} sort={NO_SORT} onSort={noop} renderCell={renderCell}
      empty={rows.status === "loading" ? undefined : <p className="crawler-detail-quiet is-center">{LINKS_EMPTY[use]}</p>}
    />
  );
}
