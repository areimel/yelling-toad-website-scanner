import { useEffect, useState } from "react";
import { CRAWL_LIMITS, defaultCrawlSettings, type CrawlSettings } from "../../shared/crawl/crawlSettings";
import { Button } from "../components/common/Button";
import { FetchTypes } from "../components/crawl/FetchTypes";
import { OutputRow } from "../components/crawl/OutputRow";
import { Field } from "../components/common/Field";
import { Switch } from "../components/common/Switch";
import { TextField } from "../components/common/TextField";
import { useSettings } from "../hooks/useSettings";
import { crawlSettingsChanged, parseCrawlNumber, parseUserAgent, rangeHint, type NumericCrawlKey } from "./crawlSectionModel";

type BooleanKey = { [K in keyof CrawlSettings]: CrawlSettings[K] extends boolean ? K : never }[keyof CrawlSettings];

/** A number that is saved on blur or Enter, clamped into its range; anything that is not a number reverts. */
function NumberSetting({ k, label, hint, zeroMeansNone }: { k: NumericCrawlKey; label: string; hint: string; zeroMeansNone?: boolean }) {
  const [settings, update] = useSettings();
  const saved = settings[k];
  const [draft, setDraft] = useState(String(saved));
  useEffect(() => { setDraft(String(saved)); }, [saved]);
  const id = `crawl-${k}`;

  const commit = () => {
    const n = parseCrawlNumber(k, draft);
    if (n === null || n === saved) { setDraft(String(saved)); return; }
    setDraft(String(n));
    update({ [k]: n }).catch((e: unknown) => console.error(`Could not save ${k}:`, e));
  };
  return (
    <Field label={label} hint={`${hint} ${rangeHint(k, zeroMeansNone)}`} htmlFor={id}>
      <TextField id={id} label={label} hideLabel type="number" className="crawl-number" value={draft}
        min={CRAWL_LIMITS[k].min} max={CRAWL_LIMITS[k].max} onChange={setDraft} onBlur={commit} onEnter={commit} />
    </Field>
  );
}

function SwitchSetting({ k, label, hint }: { k: BooleanKey; label: string; hint: string }) {
  const [settings, update] = useSettings();
  return (
    <Field label={label} hint={hint}>
      <Switch label={label} checked={settings[k]} onChange={(on) => { update({ [k]: on }).catch((e: unknown) => console.error(`Could not save ${k}:`, e)); }} />
    </Field>
  );
}

function UserAgentSetting() {
  const [settings, update] = useSettings();
  const [draft, setDraft] = useState(settings.crawlUserAgent);
  useEffect(() => { setDraft(settings.crawlUserAgent); }, [settings.crawlUserAgent]);
  const commit = () => {
    const ua = parseUserAgent(draft);
    if (ua === null || ua === settings.crawlUserAgent) { setDraft(settings.crawlUserAgent); return; }
    update({ crawlUserAgent: ua }).catch((e: unknown) => console.error("Could not save crawlUserAgent:", e));
  };
  return (
    <Field label="User agent" hint="The name the crawler sends to each site. Some servers answer differently by name." htmlFor="crawl-user-agent">
      <TextField id="crawl-user-agent" label="User agent" hideLabel className="crawl-ua" value={draft} maxLength={200}
        spellCheck={false} onChange={setDraft} onBlur={commit} onEnter={commit} />
    </Field>
  );
}

/** Settings > Crawling. Each control saves on its own; "Reset crawl settings" restores the defaults. */
export function CrawlSection() {
  const [settings, update] = useSettings();
  const reset = () => { update(defaultCrawlSettings()).catch((e: unknown) => console.error("Could not reset crawl settings:", e)); };
  return (
    <section className="settings-section" aria-labelledby="set-crawling">
      <h2 id="set-crawling">Crawling</h2>
      <NumberSetting k="crawlConcurrency" label="Concurrent requests" hint="How many pages are requested at once. Lower it for small servers." />
      <NumberSetting k="crawlDelayMs" label="Delay between requests (ms)" hint="How long each request waits before it starts. Raise it to be gentler." />
      <NumberSetting k="crawlTimeoutMs" label="Request timeout (ms)" hint="How long to wait for a page before counting it as unreachable." />
      <SwitchSetting k="crawlRespectRobots" label="Respect robots.txt" hint="Skip pages the site asks crawlers not to visit." />
      <UserAgentSetting />
      <SwitchSetting k="crawlCheckExternal" label="Check external links" hint="Request each link to another site once, to see whether it works." />
      <Field label="What to fetch" hint="Pages are always fetched. Everything else is found and listed, but only fetched when ticked.">
        <FetchTypes />
      </Field>
      <Field label="Output" hint="Made when a crawl finishes or is stopped. Scheduled crawls use their own choice.">
        <OutputRow showLabel={false} />
      </Field>
      <SwitchSetting k="crawlFollowNofollow" label="Follow nofollow links" hint="Crawl links marked rel=nofollow as if they were normal links." />
      <SwitchSetting k="crawlSubdomains" label="Include subdomains" hint="Treat pages on subdomains of the start site as part of the crawl." />
      <NumberSetting k="crawlMaxUrls" label="Maximum pages" hint="Stop adding pages after this many." zeroMeansNone />
      <NumberSetting k="crawlMaxDepth" label="Maximum depth" hint="How many links deep to follow from the start page." zeroMeansNone />
      <NumberSetting k="crawlRenderWaitMs" label="Render wait (ms)" hint="How long to wait after a page loads before reading it in rendered mode." />
      <Field label="Defaults" hint="Puts every crawling setting back to its starting value.">
        <Button variant="quiet" icon="refresh" disabled={!crawlSettingsChanged(settings)} onClick={reset}>Reset crawl settings</Button>
      </Field>
    </section>
  );
}
