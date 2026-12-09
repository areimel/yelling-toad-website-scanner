import type { InputHTMLAttributes } from "react";
import { cx } from "../../utils/cx";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange" | "checked"> {
  checked: boolean;
  label: string;
  onChange(checked: boolean): void;
  /** Show only the box; the label stays as the accessible name. */
  hideLabel?: boolean;
}

/** A native checkbox drawn as a square, with its label beside it. */
export function Checkbox({ checked, label, onChange, hideLabel, className, ...rest }: Props) {
  return (
    <label className={cx("checkbox", className)}>
      <input {...rest} type="checkbox" className="checkbox-input" checked={checked} aria-label={hideLabel ? label : undefined}
        onChange={(e) => onChange(e.currentTarget.checked)} />
      <span className="checkbox-box" aria-hidden="true" />
      {!hideLabel && <span className="checkbox-label">{label}</span>}
    </label>
  );
}
