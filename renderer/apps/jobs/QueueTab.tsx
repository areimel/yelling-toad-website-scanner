import { useMemo } from "react";
import type { Job } from "../../../shared/collections/jobs";
import { isActive } from "../../../shared/crawl/crawlRecord";
import { crawlStatusLabel, crawlStatusTone } from "../../../shared/crawl/labels";
import type { CrawlMode } from "../../../shared/crawl/types";
import { Button } from "../../components/common/Button";
import { EmptyState } from "../../components/common/EmptyState";
import { StatusDot } from "../../components/common/StatusDot";
import { StartForm } from "../../components/crawl/StartForm";
import { useAttempt } from "../../hooks/useAttempt";
import { useCollection } from "../../hooks/useCollection";
import { useQueueStatus } from "../../hooks/useQueueStatus";
import { useShell } from "../../shell/ShellContext";
import { QueueRow } from "./QueueRow";
import { holdText, moved, sourceText } from "./jobsModel";

export function QueueTab() {
  const jobs = useCollection("jobs");
  const crawls = useCollection("crawls");
  const schedules = useCollection("schedules");
  const status = useQueueStatus();
  const { navigate } = useShell();

  const running = useMemo(() => crawls.items.find((c) => isActive(c.status)) ?? null, [crawls.items]);
  const ids = useMemo(() => jobs.items.map((j) => j.id), [jobs.items]);

  const attempt = useAttempt();
  const add = (url: string, mode: CrawlMode) => attempt("add the crawl to the queue", () => window.app.invoke("jobs:add", { url, mode }));
  const hold = (held: boolean) => attempt(held ? "hold the queue" : "continue the queue", () => window.app.invoke("jobs:hold", held));
  const move = (id: string, dir: "up" | "down") => attempt("move the job", () => jobs.reorder(moved(ids, id, dir)));
  const remove = (id: string) => attempt("remove the job", () => jobs.remove(id));
  const retry = (job: Job) => attempt("retry the job", () => window.app.invoke("jobs:retry", job.id));

  return (
    <div className="jobs-queue">
      <div className="jobs-add">
        <StartForm initialUrl="" initialMode="raw" blocked={false} submitLabel="Add to queue" onStart={async (url, mode) => { await add(url, mode); }} />
      </div>

      {running && (
        <div className="jobs-running">
          <StatusDot tone={crawlStatusTone(running.status)} className="jobs-running-status">{crawlStatusLabel(running.status)}</StatusDot>
          <span className="jobs-main">
            <span className="jobs-host">{running.name}</span>
            <span className="jobs-url" title={running.startUrl}>{running.startUrl}</span>
          </span>
          <Button variant="link" onClick={() => navigate({ type: "open", appId: "crawler", recordId: running.id })}>Open</Button>
        </div>
      )}

      {status.held && (
        <div className="jobs-hold" role="status">
          <span>{holdText(status.reason)}</span>
          <Button variant="primary" onClick={() => void hold(false)}>Continue queue</Button>
        </div>
      )}

      {jobs.status === "error" ? (
        <EmptyState icon="warning" title="The queue could not be read" body={jobs.error ?? undefined} />
      ) : jobs.items.length === 0 ? (
        <EmptyState title="Nothing is waiting" body="Add a crawl here, or from the start form while another crawl is running." />
      ) : (
        <>
          {!status.held && (
            <div className="jobs-tools"><Button variant="quiet" onClick={() => void hold(true)}>Hold queue</Button></div>
          )}
          <ol className="jobs-list" aria-label="Waiting jobs, in run order">
            {jobs.items.map((j, i) => (
              <QueueRow key={j.id} job={j} position={i + 1} first={i === 0} last={i === jobs.items.length - 1}
                source={sourceText(j, schedules.items)}
                onUp={() => void move(j.id, "up")} onDown={() => void move(j.id, "down")}
                onRemove={() => void remove(j.id)} onRetry={() => void retry(j)} />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
