import { useEffect, useRef, useState, type Ref } from "react";
import type { Overview } from "../../../shared/crawl/types";
import type { FilterId, ViewId } from "../../../shared/crawl/views";
import { filterLabel } from "../../../shared/crawl/views";
import { Button } from "../../components/common/Button";
import { Dropdown } from "../../components/common/Dropdown";
import { TextField } from "../../components/common/TextField";
import { Toolbar } from "../../components/common/Toolbar";
import { SEARCH_MAX, countSummary, filterOptions } from "./crawlerModel";

const SEARCH_DEBOUNCE_MS = 250;

interface Props {
  view: ViewId;
  filter: FilterId;
  search: string;
  overview: Overview | null;
  /** Rows matching the query, and the view's own total. */
  total: number;
  viewTotal: number | null;
  exporting: boolean;
  searchRef: Ref<HTMLInputElement>;
  exportHint: string;
  onFilter(filter: FilterId): void;
  onSearch(search: string): void;
  onExport(): void;
  /** Outputs: null hides the button. */
  onMakeOutputs: (() => void) | null;
  onViewOutputs: (() => void) | null;
}

/** Filter, search (debounced), the row count and Export CSV. */
export function GridToolbar(p: Props) {
  const [draft, setDraft] = useState(p.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };

  // A search set from outside (a view change clears it) replaces what is typed; one this bar just sent does not.
  const sent = useRef(p.search);
  useEffect(() => {
    if (p.search === sent.current) return;
    sent.current = p.search;
    clear();
    setDraft(p.search);
  }, [p.search]);
  const commit = (v: string) => { sent.current = v; p.onSearch(v); };
  useEffect(() => clear, []);

  const type = (v: string) => {
    setDraft(v);
    clear();
    timer.current = setTimeout(() => { timer.current = null; commit(v); }, SEARCH_DEBOUNCE_MS);
  };

  return (
    <Toolbar
      label="Table controls" className="crawler-gridbar"
      end={(
        <>
          <span className="crawler-count" aria-live="polite">{countSummary(p.total, p.viewTotal)}</span>
          {p.onViewOutputs && <Button variant="quiet" icon="report" onClick={p.onViewOutputs}>View outputs</Button>}
          {p.onMakeOutputs && <Button variant="quiet" icon="plus" onClick={p.onMakeOutputs}>Make outputs…</Button>}
          <Button variant="quiet" icon="download" disabled={p.total === 0 || p.exporting} title={p.exportHint} onClick={p.onExport}>
            Export CSV
          </Button>
        </>
      )}
    >
      <Dropdown
        icon="filter" label="Filter rows" buttonText={filterLabel(p.filter)} className="crawler-filter"
        options={filterOptions(p.view, p.overview)} selected={p.filter} onSelect={p.onFilter}
      />
      <TextField
        className="crawler-search" label="Search this table" hideLabel type="search" placeholder="Search this table"
        value={draft} onChange={type} maxLength={SEARCH_MAX} ref={p.searchRef}
        onEnter={() => { clear(); commit(draft); }}
      />
    </Toolbar>
  );
}
