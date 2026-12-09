import type { ReactNode } from "react";
import { cx } from "../../utils/cx";

interface Props {
  start: ReactNode;
  end: ReactNode;
  startWidth?: string;
  label?: string;
  className?: string;
  /** Id of the start column, for a toggle's aria-controls. */
  startId?: string;
  /** Element of the start column: "aside" for a sidebar. */
  startAs?: "div" | "aside";
  startLabel?: string;
}

/** A fixed start column and a flexible end column, each scrolling on its own. A change of startWidth animates. */
export function SplitPane({ start, end, startWidth = "280px", label, className, startId, startAs: Start = "div", startLabel }: Props) {
  return (
    <div className={cx("split-pane", className)} role="group" aria-label={label} style={{ gridTemplateColumns: `${startWidth} minmax(0, 1fr)` }}>
      <Start className="split-pane-start" id={startId} aria-label={startLabel}>{start}</Start>
      <div className="split-pane-end">{end}</div>
    </div>
  );
}
