import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { Settings } from "../../../shared/settings";
import { useSettings } from "../../hooks/useSettings";
import { Checkbox } from "../common/Checkbox";
import { TextField } from "../common/TextField";
import { EXTENSIONS_HINT, extensionsCommit, FETCH_TYPE_BOXES } from "./fetchTypesModel";
import "./fetchTypes.css";

export interface FetchTypesHandle {
  /** Saves an edited extensions draft and resolves when every write this component started has been sent. */
  flush(): Promise<void>;
}

interface Props {
  /** A crawl is running: the choice applies to the next one. */
  disabled?: boolean;
  className?: string;
  ref?: Ref<FetchTypesHandle>;
}

/** What a crawl fetches besides pages: one box per file type and a list of other extensions. Saves to settings as you go. */
export function FetchTypes({ disabled, className, ref }: Props) {
  const [settings, update] = useSettings();
  const saved = settings.crawlExtensions;
  const [draft, setDraft] = useState(saved);
  const edited = useRef(false);
  const pending = useRef(new Set<Promise<void>>());

  const write = (patch: Partial<Settings>): Promise<void> => {
    const p = update(patch).catch((e: unknown) => console.error("Could not save the fetch types:", e));
    pending.current.add(p);
    void p.finally(() => pending.current.delete(p));
    return p;
  };

  // A saved value from elsewhere (reset, the other copy of this control) shows unless the user is typing.
  useEffect(() => { if (!edited.current) setDraft(saved); }, [saved]);

  const commit = () => {
    if (!edited.current) return;
    edited.current = false;
    const next = extensionsCommit(draft, saved);
    setDraft(next ?? saved);
    if (next !== null) void write({ crawlExtensions: next });
  };

  useImperativeHandle(ref, () => ({
    flush: async () => {
      commit();
      await Promise.all([...pending.current]);
    },
  }));

  return (
    <div role="group" aria-label="What to fetch" className={className ? `fetch-types ${className}` : "fetch-types"}>
      <span className="fetch-types-label" aria-hidden="true">Fetch</span>
      <Checkbox label="Pages" checked disabled title="Pages are always fetched" onChange={() => {}} />
      {FETCH_TYPE_BOXES.map((b) => (
        <Checkbox key={b.cls} label={b.label} title={b.hint} checked={settings[b.key]} disabled={disabled}
          onChange={(on) => void write({ [b.key]: on })} />
      ))}
      <TextField className="fetch-types-ext" label="Other extensions" hideLabel placeholder="Other: zip, docx" title={EXTENSIONS_HINT}
        value={draft} maxLength={1000} spellCheck={false} disabled={disabled}
        onChange={(v) => { edited.current = true; setDraft(v); }} onBlur={commit} onEnter={commit} />
    </div>
  );
}
