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
  return (
    <li className="jobs-row">
      <span className="jobs-num" aria-hidden="true">{position}</span>
      <span className="jobs-main">
        <span className="jobs-host">{jobHost(job.startUrl)}</span>
        <span className="jobs-url" title={job.startUrl}>{job.startUrl}</span>
        {job.lastError && (
          <span className="jobs-error" role="status">
            {job.lastError} <Button variant="link" onClick={onRetry}>Retry</Button>
          </span>
        )}
      </span>
      <span className="jobs-meta">
        <span>{CRAWL_MODE_LABELS[job.mode]}</span>
        {source && <span className="jobs-source">{source}</span>}
      </span>
      <span className="jobs-actions">
        <Button variant="link" disabled={first} onClick={onUp}>Move up</Button>
        <Button variant="link" disabled={last} onClick={onDown}>Move down</Button>
        <Button variant="link" className="jobs-remove" onClick={onRemove}>Remove</Button>
      </span>
    </li>
  );
}
