import { WEEKDAYS_SHORT } from "../../../shared/format";

/** Monday first, as a person reads a week; values are Date#getDay numbers. */
const ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

interface Props {
  /** Bitmask: bit 0 Sunday .. bit 6 Saturday. */
  mask: number;
  /** Set: the strip is a row of toggle buttons. Unset: it is a read-only picture with a text alternative. */
  onToggle?(day: number): void;
  label?: string;
}

/** Seven equal cells, one per weekday, filled when the rule fires that day. */
export function WeekStrip({ mask, onToggle, label = "Days" }: Props) {
  if (!onToggle) {
    const names = ORDER.filter((d) => mask & (1 << d)).map((d) => WEEKDAYS_SHORT[d]);
    return (
      <span className="jobs-week" role="img" aria-label={names.length === 7 ? "Every day" : `${label}: ${names.join(", ")}`}>
        {ORDER.map((d) => (
          <span key={d} className={`jobs-week-cell ${mask & (1 << d) ? "is-on" : ""}`} aria-hidden="true">{WEEKDAYS_SHORT[d].slice(0, 1)}</span>
        ))}
      </span>
    );
  }
  return (
    <div className="jobs-week is-picker" role="group" aria-label={label}>
      {ORDER.map((d) => {
        const on = (mask & (1 << d)) !== 0;
        return (
          <button key={d} type="button" aria-pressed={on} className={`jobs-week-cell ${on ? "is-on" : ""}`} onClick={() => onToggle(d)}>
            {WEEKDAYS_SHORT[d]}
          </button>
        );
      })}
    </div>
  );
}
