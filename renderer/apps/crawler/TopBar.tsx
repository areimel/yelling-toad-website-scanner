import type { Ref } from "react";
import { crawlStatusLabel, crawlStatusTone } from "../../../shared/crawl/labels";
import type { CrawlMode } from "../../../shared/crawl/types";
import { StartForm } from "../../components/crawl/StartForm";
import { Button } from "../../components/common/Button";
import { StatusDot } from "../../components/common/StatusDot";
import {
  ACTION_LABEL, statsFor, type ActionPlan, type CrawlActionId, type CrawlSummary,
} from "./crawlerModel";

const ICONS = { pause: "pause", resume: "play", stop: "stop" } as const;
const TITLES: Record<CrawlActionId, string> = {
  pause: "Stops fetching and keeps the queue, so you can resume later",
  resume: "Carries on from the queue",
  stop: "Ends the crawl and keeps every page found so far",
};

interface Props {
  summary: CrawlSummary | null;
  plan: ActionPlan;
  /** Another crawl is running or analysing. */
  blocked: boolean;
  hint(id: string): string;
  urlRef: Ref<HTMLInputElement>;
  onStart(url: string, mode: CrawlMode): Promise<void>;
  onQueue(url: string, mode: CrawlMode): Promise<void>;
  onAction(id: CrawlActionId): void;
}

/** Always visible: the form (or the running crawl's address with its buttons) and the progress numbers. */
export function TopBar({ summary, plan, blocked, hint, urlRef, onStart, onQueue, onAction }: Props) {
  return (
    <header className="crawler-topbar">
      {plan.form ? (
        <StartForm
          className="crawler-form"
          key={summary?.id ?? "new"} initialUrl={summary?.startUrl ?? ""} initialMode={summary?.mode ?? "raw"} fromCrawl={summary !== null}
          blocked={blocked} hint={hint("crawler.start")} inputRef={urlRef} onStart={onStart} onQueue={onQueue}
        />
      ) : (
        <div className="crawler-running">
          <span className="crawler-address" title={summary?.startUrl}>{summary?.startUrl}</span>
          <div className="crawler-actions">
            {plan.actions.map((a) => (
              <Button key={a.id} variant="quiet" icon={ICONS[a.id]} disabled={!a.enabled}
                title={`${hint(`crawler.${a.id}`)}. ${a.enabled ? TITLES[a.id] : "Another crawl is running."}`}
                onClick={() => onAction(a.id)}>
                {ACTION_LABEL[a.id]}
              </Button>
            ))}
          </div>
        </div>
      )}
      {summary && (
        <div className="crawler-progress" role="group" aria-label="Crawl progress">
          <StatusDot tone={crawlStatusTone(summary.status)}>{crawlStatusLabel(summary.status)}</StatusDot>
          <dl className="crawler-stats">
            {statsFor(summary).map((s) => (
              <div key={s.key} className={s.tone ? `crawler-stat tone-${s.tone}` : "crawler-stat"}>
                <dd>{s.value}</dd>
                <dt>{s.label}</dt>
              </div>
            ))}
          </dl>
        </div>
      )}
    </header>
  );
}
