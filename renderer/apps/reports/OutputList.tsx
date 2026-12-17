import type { OutputKind } from "../../../shared/crawl/outputs";
import { isoDateLabel } from "../../../shared/format";
import { StatusDot } from "../../components/common/StatusDot";
import { hostOfUrl } from "../../../shared/crawl/startUrl";
import { entryNote, entryTitle, type OutputGroup, type Selection } from "./reportsModel";

const dayLabel = (ms: number): string => isoDateLabel(new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 10));

interface Props { groups: readonly OutputGroup[]; selected: Selection | null; onSelect(s: Selection): void }

/** Outputs grouped by crawl: the site and the day, then one line per output with its state when it is not ready. */
export function OutputList({ groups, selected, onSelect }: Props) {
  return (
    <nav className="reports-list" aria-label="Outputs">
      {groups.map((g) => (
        <section key={g.crawlId} className="reports-group" aria-label={g.name}>
          <h2 className="reports-group-head">
            <span className="reports-group-name" title={g.startUrl}>{hostOfUrl(g.startUrl) || g.name}</span>
            <span className="reports-group-day">{dayLabel(g.when)}</span>
          </h2>
          <ul className="reports-entries">
            {g.entries.map((e) => {
              const on = selected?.crawlId === g.crawlId && selected.outputId === e.kind;
              const note = entryNote(e);
              const bad = e.state === "failed" || e.state === "partial";
              return (
                <li key={e.id}>
                  <button type="button" className={on ? "reports-entry is-selected" : "reports-entry"} aria-current={on || undefined}
                    onClick={() => onSelect({ crawlId: g.crawlId, outputId: e.kind as OutputKind })}>
                    <span className="reports-entry-title">{entryTitle(e)}</span>
                    {note && <span className="reports-entry-note"><StatusDot tone={bad ? "danger" : "muted"}>{e.state === "pending" ? "Making" : e.state === "failed" ? "Failed" : "Partial"}</StatusDot></span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
