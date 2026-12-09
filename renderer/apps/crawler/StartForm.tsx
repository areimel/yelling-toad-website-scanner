import { useState, type Ref } from "react";
import { parseStartUrl } from "../../../shared/crawl/startUrl";
import type { CrawlMode } from "../../../shared/crawl/types";
import { Button } from "../../components/common/Button";
import { Segmented, type SegmentOption } from "../../components/common/Segmented";
import { TextField } from "../../components/common/TextField";

const MODES: SegmentOption<CrawlMode>[] = [
  { value: "raw", label: "Raw" },
  { value: "rendered", label: "Rendered" },
];

interface Props {
  initialUrl: string;
  initialMode: CrawlMode;
  /** A finished crawl is on screen and prefilled the form: starting is a new crawl, so the button stays quiet. */
  fromCrawl?: boolean;
  /** Another crawl is running: only one can run at a time. */
  blocked: boolean;
  /** Tooltip for the button, with its shortcut. */
  hint: string;
  inputRef: Ref<HTMLInputElement>;
  /** Resolves when main has answered; the caller shows its own errors. */
  onStart(url: string, mode: CrawlMode): Promise<void>;
}

/** The address field, the Raw or Rendered switch and the Start button. The address is checked here before main sees it. */
export function StartForm({ initialUrl, initialMode, fromCrawl = false, blocked, hint, inputRef, onStart }: Props) {
  const [url, setUrl] = useState(initialUrl);
  const [mode, setMode] = useState<CrawlMode>(initialMode);
  const [error, setError] = useState<string | undefined>();
  const [starting, setStarting] = useState(false);

  const submit = async () => {
    if (starting || blocked) return;
    const parsed = parseStartUrl(url);
    if (!parsed.ok) { setError(parsed.error); return; }
    setError(undefined);
    setStarting(true);
    try { await onStart(parsed.url, mode); } finally { setStarting(false); }
  };

  return (
    <form className="crawler-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <TextField
        className="crawler-url" label="Web address" hideLabel type="url" placeholder="https://example.com"
        value={url} onChange={(v) => { setUrl(v); setError(undefined); }} onEnter={() => void submit()}
        error={error} ref={inputRef} maxLength={2048}
      />
      <Segmented options={MODES} value={mode} label="How pages are fetched" onChange={setMode} />
      <Button type="submit" icon="play" variant={fromCrawl ? "quiet" : "primary"} disabled={starting || blocked}
        title={blocked ? "Another crawl is running. Pause or stop it first." : fromCrawl ? `A new crawl of this address; the saved crawl stays as it is. ${hint}` : hint}>
        Start crawl
      </Button>
    </form>
  );
}
