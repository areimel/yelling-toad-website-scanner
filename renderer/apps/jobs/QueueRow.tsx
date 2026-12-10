import type { Job } from "../../../shared/collections/jobs";
import { Button } from "../../components/common/Button";
import { CRAWL_MODE_LABELS } from "../../../shared/crawl/labels";
import { jobHost } from "./jobsModel";

interface Props {
  job: Job; position: number; first: boolean; last: boolean; source: string | null;
  onUp(): void; onDown(): void; onRemove(): void; onRetry(): void;
}

/** One waiting job: its place in the run order, where and how it crawls, then the actions. */
export function QueueRow({ job, position, first, last, source, onUp, onDown, onRemove, onRetry }: Props) {
  const host = jobHost(job.startUrl);
  return (
    <li className="jobs-row">
      <span className="jobs-num" aria-hidden="true">{position}</span>
      <span className="jobs-main">
        <span className="jobs-host">{host}</span>
        <span className="jobs-url" title={job.startUrl}>{job.startUrl}</span>
        {job.lastError && (
          <span className="jobs-error" role="status">
            {job.lastError} <Button variant="link" aria-label={`Retry ${host}`} onClick={onRetry}>Retry</Button>
          </span>
        )}
      </span>
      <span className="jobs-meta">
        <span>{CRAWL_MODE_LABELS[job.mode]}</span>
        {source && <span className="jobs-source">{source}</span>}
      </span>
      <span className="jobs-actions">
        <Button variant="link" disabled={first} aria-label={`Move ${host} up`} onClick={onUp}>Move up</Button>
        <Button variant="link" disabled={last} aria-label={`Move ${host} down`} onClick={onDown}>Move down</Button>
        <Button variant="link" className="jobs-remove" aria-label={`Remove ${host}`} onClick={onRemove}>Remove</Button>
      </span>
    </li>
  );
}
