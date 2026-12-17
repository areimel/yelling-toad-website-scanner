import type { OutputSpec } from "../../../shared/crawl/outputs";
import { Checkbox } from "../common/Checkbox";
import {
  FORMAT_BOXES, isBoxOn, OUTPUT_BOXES, OUTPUT_HINTS, setAll, setBox, setFormat,
} from "./outputRowModel";
import "./outputRow.css";

interface Props {
  value: OutputSpec;
  onChange(spec: OutputSpec): void;
  disabled?: boolean;
  /** Shows the "Output" label in front of the boxes (the start form's row); off where a field supplies one. */
  showLabel?: boolean;
  className?: string;
}

/** What a crawl makes when it ends: the two reports and a sitemap with its formats. Controlled; it knows nothing of settings. */
export function OutputChoices({ value, onChange, disabled, showLabel = true, className }: Props) {
  const sitemap = value.sitemap;
  return (
    <div role="group" aria-label="What to make when the crawl ends" className={className ? `output-row ${className}` : "output-row"}>
      {showLabel && <span className="output-row-label" aria-hidden="true">Output</span>}
      {OUTPUT_BOXES.map((b) => (
        <Checkbox key={b.id} label={b.label} title={b.hint} checked={isBoxOn(value, b.id)} disabled={disabled}
          onChange={(on) => onChange(setBox(value, b.id, on))} />
      ))}
      {sitemap && (
        <div role="group" aria-label={OUTPUT_HINTS.formats} className="output-row-sub">
          <span className="output-row-sublabel" aria-hidden="true">{OUTPUT_HINTS.formats}</span>
          {FORMAT_BOXES.map((f) => (
            <Checkbox key={f.id} label={f.label} checked={sitemap.formats.includes(f.id)} disabled={disabled}
              onChange={(on) => onChange(setFormat(value, f.id, on))} />
          ))}
          <Checkbox label={OUTPUT_HINTS.all} title={OUTPUT_HINTS.allHint} checked={sitemap.all} disabled={disabled}
            onChange={(on) => onChange(setAll(value, on))} />
        </div>
      )}
    </div>
  );
}
