import { useRef, useState, type KeyboardEvent } from "react";
import { EmptyState } from "../../components/common/EmptyState";
import { Spinner } from "../../components/common/Spinner";
import type { Overview } from "../../../shared/crawl/types";
import type { FilterId, ViewId } from "../../../shared/crawl/views";
import { cx } from "../../utils/cx";
import {
  METER_SEGMENTS, groupIssues, isSelectedIssue, litSegments, looksUnfinished, moveFocus, pickTarget, rowOrder, selectedHelp, totalIssues,
  type SeverityGroup,
} from "./issuesModel";
import "./crawler-issues.css";

export interface IssuesPanelProps {
  /** Counts for the open crawl; null while they load. */
  overview: Overview | null;
  /** The table's current view and filter, so the matching issue row shows as selected. */
  view: ViewId;
  filter: FilterId;
  /** The user picked an issue (or cleared it): show that view with that filter. */
  onPick(view: ViewId, filter: FilterId): void;
}

const SEGMENTS = Array.from({ length: METER_SEGMENTS }, (_, i) => i);

/** A stepped level meter: lit segments from the left, the rest unlit. Decorative; the count is in the text. */
function Meter({ share }: { share: number }) {
  const lit = litSegments(share);
  return (
    <span className="crawler-issues-meter" aria-hidden="true">
      {SEGMENTS.map((i) => <span key={i} className={cx("crawler-issues-seg", i < lit && "is-lit")} />)}
    </span>
  );
}

export function IssuesPanel({ overview, view, filter, onPick }: IssuesPanelProps) {
  const body = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState<string | null>(null); // the row that holds the one tab stop

  if (!overview) {
    return <aside className="crawler-issues" aria-label="Issues"><div className="crawler-issues-center"><Spinner label="Counting issues" /><span>Counting issues</span></div></aside>;
  }

  const groups = groupIssues(overview);
  const total = totalIssues(groups);
  const order: string[] = rowOrder(groups);
  const help = selectedHelp(groups, view, filter);
  const selectedId = order.find((id) => id === filter) ?? null;
  const tabStop = stop && order.includes(stop) ? stop : selectedId ?? order[0] ?? null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const at = order.indexOf(tabStop ?? "");
    const next = moveFocus(at, order.length, e.key);
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation(); // arrows must not also reach window-level shortcuts
    setStop(order[next]);
    body.current?.querySelector<HTMLElement>(`[data-issue="${order[next]}"]`)?.focus();
  };

  return (
    <aside className="crawler-issues" aria-label="Issues">
      <header className="crawler-issues-head">
        <h2 className="crawler-issues-title">Issues</h2>
        <span className="crawler-issues-total">{total.toLocaleString()}</span>
      </header>
      <div className="crawler-issues-body" ref={body} onKeyDown={onKeyDown}>
        {total === 0 ? (
          looksUnfinished(overview.totals)
            ? <p className="crawler-issues-quiet">No issues so far</p>
            : <EmptyState title="No issues found" body="Nothing on this site tripped a check." />
        ) : groups.map((g) => (
          <Section key={g.severity} group={g} view={view} filter={filter} tabStop={tabStop}
            onPick={(row) => { const t = pickTarget(row, view, filter); setStop(row.id); onPick(t.view, t.filter); }} />
        ))}
      </div>
      {help && <p className="crawler-issues-help">{help}</p>}
    </aside>
  );
}

interface SectionProps {
  group: SeverityGroup;
  view: ViewId;
  filter: FilterId;
  tabStop: string | null;
  onPick(row: SeverityGroup["rows"][number]): void;
}

function Section({ group, view, filter, tabStop, onPick }: SectionProps) {
  return (
    <section className={cx("crawler-issues-section", `is-${group.severity}`)} aria-label={group.label}>
      <div className="crawler-issues-sechead">
        <h3 className="crawler-issues-secname">{group.label}</h3>
        <span className="crawler-issues-seccount">{group.total.toLocaleString()}</span>
      </div>
      <Meter share={group.share} />
      {group.rows.length > 0 && (
        <ul className="crawler-issues-rows">
          {group.rows.map((r) => {
            const on = isSelectedIssue(r, view, filter);
            return (
              <li key={r.id}>
                <button type="button" data-issue={r.id} className={cx("crawler-issues-row", on && "is-selected")} aria-pressed={on}
                  tabIndex={r.id === tabStop ? 0 : -1} title={r.help} onClick={() => onPick(r)}>
                  <span className="crawler-issues-label">{r.label}</span>
                  <span className="crawler-issues-count">{r.count.toLocaleString()}</span>
                  <span className="crawler-issues-track" aria-hidden="true">
                    <span className="crawler-issues-fill" style={{ width: `${Math.max(r.share * 100, 1)}%` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
