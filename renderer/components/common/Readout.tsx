import type { ReactNode } from "react";
import { cx } from "../../utils/cx";
import type { StatusTone } from "./StatusDot";

interface ReadoutProps {
  value: ReactNode;
  label: string;
  tone?: StatusTone;
  size?: "md" | "lg";
  className?: string;
}

/** A big mono numeral with a small label under it. Source order is value then label, so it reads "24 Total". */
export function Readout({ value, label, tone, size = "md", className }: ReadoutProps) {
  return (
    <div className={cx("readout", `readout-${size}`, tone && `tone-${tone}`, className)}>
      <div className="readout-value">{value}</div>
      <div className="readout-label label">{label}</div>
    </div>
  );
}

/** Readouts side by side, separated by hairlines; the row wraps on narrow widths. */
export function ReadoutRow({ children, className, ariaLabel }: { children: ReactNode; className?: string; ariaLabel?: string }) {
  return <div className={cx("readout-row", className)} role={ariaLabel ? "group" : undefined} aria-label={ariaLabel}>{children}</div>;
}
