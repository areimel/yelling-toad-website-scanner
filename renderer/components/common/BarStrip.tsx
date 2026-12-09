import type { CSSProperties } from "react";
import { cx } from "../../utils/cx";

export interface BarStripValue { key: string; value: number; title?: string }

interface Props {
  values: BarStripValue[];
  /** Height of the strip in px. */
  height?: number;
  ariaLabel: string;
  highlightLast?: boolean;
  className?: string;
}

type StripStyle = CSSProperties & { "--strip-h": string };
type BarStyle = CSSProperties & { "--bar": number };

/** Vertical micro-bars for a time series. A zero shows a 1 px tick on the baseline. */
export function BarStrip({ values, height = 48, ariaLabel, highlightLast, className }: Props) {
  const top = Math.max(0, ...values.map((v) => v.value));
  const style: StripStyle = { "--strip-h": `${height}px` };
  return (
    <div className={cx("bar-strip", className)} role="img" aria-label={ariaLabel} style={style}>
      <div className="bar-strip-bars" aria-hidden="true">
        {values.map((v, n) => {
          const bar: BarStyle = { "--bar": top > 0 ? v.value / top : 0 };
          const last = highlightLast && n === values.length - 1;
          return <span key={v.key} className={cx("bar-strip-bar", v.value <= 0 && "is-zero", last && "is-last")} style={bar} title={v.title} />;
        })}
      </div>
      <ul className="visually-hidden">
        {values.map((v) => <li key={v.key}>{v.title ?? v.key}: {v.value}</li>)}
      </ul>
    </div>
  );
}
