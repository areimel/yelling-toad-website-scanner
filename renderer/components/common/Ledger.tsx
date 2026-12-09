import type { ReactNode } from "react";
import { cx } from "../../utils/cx";
import type { StatusTone } from "./StatusDot";

/** A dense list of one-line rows separated by hairlines. */
export function Ledger({ ariaLabel, children, className }: { ariaLabel: string; children: ReactNode; className?: string }) {
  return <ul className={cx("ledger", className)} aria-label={ariaLabel}>{children}</ul>;
}

interface RowProps {
  /** A StatusDot or a small mono code such as "T-12". */
  lead?: ReactNode;
  title: ReactNode;
  /** Given, the title is a button. */
  onTitle?(): void;
  /** Muted mono, one line, cut with an ellipsis. */
  meta?: ReactNode;
  /** Actions, at the right. */
  end?: ReactNode;
  muted?: boolean;
  tone?: StatusTone;
}

export function LedgerRow({ lead, title, onTitle, meta, end, muted, tone }: RowProps) {
  return (
    <li className={cx("ledger-row", muted && "is-muted", tone && `tone-${tone}`)}>
      {lead != null && <span className="ledger-lead">{lead}</span>}
      <span className="ledger-main">
        {onTitle
          ? <button type="button" className="ledger-title ledger-title-btn" onClick={onTitle}>{title}</button>
          : <span className="ledger-title">{title}</span>}
        {meta != null && <span className="ledger-meta">{meta}</span>}
      </span>
      {end != null && <span className="ledger-end">{end}</span>}
    </li>
  );
}
