import { headerRows } from "./detailModel";

/** The Headers tab: name and value rows in response order. */
export function HeadersTable({ headers }: { headers: readonly [string, string][] }) {
  const rows = headerRows(headers);
  if (rows.length === 0) return <p className="crawler-detail-quiet is-center">No response headers were recorded</p>;
  return (
    <dl className="crawler-detail-headers" aria-label="Response headers">
      {rows.map((h, i) => (
        <div key={i} className="crawler-detail-header-row">
          <dt>{h.name}</dt>
          <dd>{h.value}</dd>
        </div>
      ))}
    </dl>
  );
}
