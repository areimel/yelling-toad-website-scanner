import { useImperativeHandle, useRef, type Ref } from "react";
import type { Settings } from "../../../shared/settings";
import type { OutputSpec } from "../../../shared/crawl/outputs";
import { useSettings } from "../../hooks/useSettings";
import { OutputChoices } from "./OutputChoices";
import { settingsToSpec, specToSettings } from "./outputRowModel";

export interface OutputRowHandle {
  /** Resolves when every write this component started has been sent. */
  flush(): Promise<void>;
}

interface Props {
  /** A crawl is running: the choice applies to the next one. */
  disabled?: boolean;
  className?: string;
  /** Hide the "Output" label where a settings field names the row. */
  showLabel?: boolean;
  ref?: Ref<OutputRowHandle>;
}

/** The Output choices bound to the crawl settings; each tick is saved at once. */
export function OutputRow({ disabled, className, showLabel, ref }: Props) {
  const [settings, update] = useSettings();
  const pending = useRef(new Set<Promise<void>>());

  const write = (patch: Partial<Settings>): void => {
    const p = update(patch).catch((e: unknown) => console.error("Could not save the output choices:", e));
    pending.current.add(p);
    void p.finally(() => pending.current.delete(p));
  };

  useImperativeHandle(ref, () => ({ flush: async () => { await Promise.all([...pending.current]); } }));

  return (
    <OutputChoices className={className} showLabel={showLabel} disabled={disabled} value={settingsToSpec(settings)}
      onChange={(spec: OutputSpec) => write(specToSettings(spec))} />
  );
}
