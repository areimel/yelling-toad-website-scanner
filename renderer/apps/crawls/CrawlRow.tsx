import type { Crawl } from "../../../shared/collections/crawls";
import { CRAWL_MODE_LABELS, crawlStatusLabel, crawlStatusTone } from "../../../shared/crawl/labels";
import { Button } from "../../components/common/Button";
import { StatusDot } from "../../components/common/StatusDot";
import { canMakeOutputs } from "../reports/reportsModel";
import { formatCount } from "../../utils/format";
import { canDelete, canResume, crawlDuration, startedLabel } from "../../../shared/crawl/crawlRecord";
import { durationLabel } from "../../../shared/format";

interface Props {
  crawl: Crawl; now: number;
  /** Outputs exist for this crawl. */
  outputs: boolean;
  onMakeOutputs(): void; onViewOutputs(): void;
  onOpen(): void; onResume(): void; onRename(): void; onDelete(): void;
}

/** One crawl as a register row: status, name and address, then the figures, then the actions. */
export function CrawlRow({ crawl: c, now, outputs, onMakeOutputs, onViewOutputs, onOpen, onResume, onRename, onDelete }: Props) {
  const deletable = canDelete(c.status);
  return (
    <li className="crawls-row">
      <StatusDot tone={crawlStatusTone(c.status)} className="crawls-status">{crawlStatusLabel(c.status)}</StatusDot>
      <span className="crawls-main">
        <button type="button" className="crawls-name" onClick={onOpen}>{c.name}</button>
        <span className="crawls-url" title={c.startUrl}>{c.startUrl}</span>
      </span>
      <span className="crawls-fig">{formatCount(c.urlCount)}</span>
      <span className="crawls-fig">{formatCount(c.issueCount)}</span>
      <span className="crawls-mode">{CRAWL_MODE_LABELS[c.mode]}</span>
      <span className="crawls-when">{startedLabel(c.startedAt, now)}</span>
      <span className="crawls-took">{durationLabel(crawlDuration(c))}</span>
      <span className="crawls-actions">
        {canResume(c.status) && <Button variant="link" onClick={onResume}>Resume</Button>}
        {outputs && <Button variant="link" onClick={onViewOutputs}>View outputs</Button>}
        {canMakeOutputs(c.status) && <Button variant="link" onClick={onMakeOutputs}>Make outputs…</Button>}
        <Button variant="link" onClick={onRename}>Rename</Button>
        <Button variant="link" className="crawls-delete" disabled={!deletable} onClick={onDelete}
          title={deletable ? undefined : "Stop the crawl before deleting it"}>Delete</Button>
      </span>
    </li>
  );
}
