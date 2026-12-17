import { useRef, useState, type Ref } from "react";
import { CRAWL_MODE_OPTIONS } from "../../../shared/crawl/labels";
import { parseStartUrl } from "../../../shared/crawl/startUrl";
import type { CrawlMode } from "../../../shared/crawl/types";
import { Button } from "../common/Button";
import { Segmented } from "../common/Segmented";
import { TextField } from "../common/TextField";
import { FetchTypes, type FetchTypesHandle } from "./FetchTypes";
import { OutputRow, type OutputRowHandle } from "./OutputRow";
import "./startForm.css";

const QUEUE_NOTE = "A crawl is running. This one will start when it ends.";

interface Props {
  initialUrl: string;
  initialMode: CrawlMode;
  /** A finished crawl is on screen and prefilled the form: starting is a new crawl, so the button stays quiet. */
  fromCrawl?: boolean;
  /** Another crawl is running: only one can run at a time. With `onQueue` the form adds to the queue instead of refusing. */
  blocked: boolean;
  /** The button's words when nothing is blocked. */
  submitLabel?: string;
  /** Tooltip for the button, with its shortcut. */
  hint?: string;
  inputRef?: Ref<HTMLInputElement>;
  /** Extra class on the form, for the screen's own layout. */
  className?: string;
  /** Resolves when main has answered; the caller shows its own errors. */
  onStart(url: string, mode: CrawlMode): Promise<void>;
  /** Given while a crawl runs: the form then queues the crawl through this instead of starting it. */
  onQueue?(url: string, mode: CrawlMode): Promise<void>;
}

/** The address field, the Raw or Rendered switch and the Start button. The address is checked here before main sees it. */
export function StartForm({ initialUrl, initialMode, fromCrawl = false, blocked, hint = "", submitLabel = "Start crawl", inputRef, className, onStart, onQueue }: Props) {
  const [url, setUrl] = useState(initialUrl);
  const [mode, setMode] = useState<CrawlMode>(initialMode);
  const [error, setError] = useState<string | undefined>();
  const [starting, setStarting] = useState(false);
  const fetchTypes = useRef<FetchTypesHandle>(null);
  const outputRow = useRef<OutputRowHandle>(null);
  const queueing = blocked && onQueue !== undefined;
  const refused = blocked && !queueing;

  const submit = async () => {
    if (starting || refused) return;
    const parsed = parseStartUrl(url);
    if (!parsed.ok) { setError(parsed.error); return; }
    setError(undefined);
    setStarting(true);
    try {
      await Promise.all([fetchTypes.current?.flush(), outputRow.current?.flush()]);   // main reads the settings when it launches, so they must be saved first
      await (queueing ? onQueue : onStart)(parsed.url, mode);
    } finally { setStarting(false); }
  };

  return (
    <form className={className ? `start-form ${className}` : "start-form"} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="start-form-main">
        <TextField
          className="start-form-url" label="Web address" hideLabel type="url" placeholder="https://example.com"
          value={url} onChange={(v) => { setUrl(v); setError(undefined); }} onEnter={() => void submit()}
          error={error} ref={inputRef} maxLength={2048}
        />
        <Segmented options={CRAWL_MODE_OPTIONS} value={mode} label="How pages are fetched" onChange={setMode} />
        <Button type="submit" icon="play" variant={fromCrawl ? "quiet" : "primary"} disabled={starting || refused}
          title={refused ? "Another crawl is running. Pause or stop it first." : queueing ? QUEUE_NOTE : fromCrawl ? `A new crawl of this address; the saved crawl stays as it is. ${hint}`.trim() : hint}>
          {queueing ? "Add to queue" : submitLabel}
        </Button>
      </div>
      <FetchTypes ref={fetchTypes} disabled={refused} />
      <OutputRow ref={outputRow} disabled={refused} />
      {queueing && <p className="start-form-note">{QUEUE_NOTE}</p>}
    </form>
  );
}
