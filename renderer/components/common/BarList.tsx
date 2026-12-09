import type { CSSProperties } from "react";
import { cx } from "../../utils/cx";

export interface BarListItem { id: string; label: string; count: number }

interface Props {
  items: BarListItem[];
  /** Full-bar count; defaults to the largest count. */
  max?: number;
  /** Given, a row whose id is not "" is a button. */
  onSelect?(id: string): void;
  ariaLabel: string;
  /** "quiet" fills the bars with the text colour instead of the accent; "danger" uses the danger colour. */
  tone?: "accent" | "quiet" | "danger";
  className?: string;
}

type BarStyle = CSSProperties & { "--bar": number };

/** Horizontal labelled bars: label, thin track filled to count / max, mono count. */
export function BarList({ items, max, onSelect, ariaLabel, tone = "accent", className }: Props) {
  const top = max ?? Math.max(0, ...items.map((i) => i.count));
  return (
    <ul className={cx("bar-list", tone === "quiet" && "bar-list-quiet", tone === "danger" && "bar-list-danger", className)} aria-label={ariaLabel}>
      {items.map((i) => {
        const style: BarStyle = { "--bar": top > 0 ? Math.min(1, Math.max(0, i.count / top)) : 0 };
        const body = (
          <>
            <span className="bar-list-label">{i.label}</span>
            <span className="bar-list-track" aria-hidden="true"><span className="bar-list-fill" /></span>
            <span className="bar-list-count">{i.count}</span>
          </>
        );
        return (
          <li key={i.id} style={style}>
            {onSelect && i.id !== ""
              ? <button type="button" className="bar-list-row" onClick={() => onSelect(i.id)}>{body}</button>
              : <div className="bar-list-row">{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}
