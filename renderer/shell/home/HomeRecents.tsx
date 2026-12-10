import type { Crawl } from "../../../shared/collections/crawls";
import { canResume, startedLabel } from "../../../shared/crawl/crawlRecord";
import { crawlStatusLabel, crawlStatusTone } from "../../../shared/crawl/labels";
import { Button } from "../../components/common/Button";
import { Ledger, LedgerRow } from "../../components/common/Ledger";
import { SectionHead } from "../../components/common/SectionHead";
import { StatusDot } from "../../components/common/StatusDot";
import { useCrawlActions } from "../../hooks/useCrawlActions";
import { useNow } from "../../hooks/useNow";
import { formatCount } from "../../utils/format";
import { useShell } from "../ShellContext";

interface Props { crawls: readonly Crawl[]; loading: boolean; failed: boolean; blocked: boolean }

/** The newest crawls: open one, resume it, or crawl its address again. */
export function HomeRecents({ crawls, loading, failed, blocked }: Props) {
  const { navigate } = useShell();
  const actions = useCrawlActions();
  const now = useNow();

  return (
    <section className="home-recents" aria-labelledby="home-recents">
      <SectionHead
        title="Recent crawls" id="home-recents"
        end={<Button variant="link" onClick={() => navigate({ type: "open", appId: "crawls" })}>See all crawls</Button>}
      />
      {crawls.length > 0 ? (
        <Ledger ariaLabel="Recent crawls">
          {crawls.map((c) => (
            <LedgerRow
              key={c.id}
              lead={<StatusDot tone={crawlStatusTone(c.status)}>{crawlStatusLabel(c.status)}</StatusDot>}
              title={c.name}
              onTitle={() => navigate({ type: "open", appId: "crawler", recordId: c.id })}
              meta={(
                <>
                  <span className="home-fact">{c.startUrl}</span>
                  <span className="home-fact">{formatCount(c.urlCount)} URLs</span>
                  <span className="home-fact">{formatCount(c.issueCount)} issues</span>
                  <span className="home-fact">{startedLabel(c.startedAt, now)}</span>
                </>
              )}
              end={canResume(c.status)
                ? <Button variant="quiet" icon="play" disabled={blocked || actions.pending} onClick={() => void actions.resume(c.id)}>Resume</Button>
                : <Button variant="quiet" icon="refresh" disabled={blocked || actions.pending} onClick={() => void actions.start(c.startUrl, c.mode)}>Crawl again</Button>}
            />
          ))}
        </Ledger>
      ) : (
        <p className="home-empty">{loading ? "" : failed ? "Your crawls could not be read." : "No crawls yet. Enter an address above to start one."}</p>
      )}
    </section>
  );
}
