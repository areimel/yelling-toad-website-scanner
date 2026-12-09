import { Badge } from "../../components/common/Badge";
import { IconButton } from "../../components/common/IconButton";
import { KeyValue, KeyValueList } from "../../components/common/KeyValue";
import { useShell } from "../../shell/ShellContext";
import type { UrlDetail } from "../../../shared/crawl/types";
import { chainRows, issueBadges, summarySections } from "./detailModel";

interface Props { crawlId: string; detail: UrlDetail }

/** The Details tab: the address with its two actions, three columns of facts, this URL's issues and its redirect chain. */
export function DetailSummary({ crawlId, detail }: Props) {
  const shell = useShell();
  const badges = issueBadges(detail);
  const chain = chainRows(detail.redirectChain);

  const open = () => {
    window.app.invoke("crawl:open-url", crawlId, detail.id).catch((e: unknown) => shell.toast("error", e instanceof Error ? e.message : "Could not open the address"));
  };
  const copy = () => {
    window.app.invoke("crawl:copy-url", crawlId, detail.id).then(
      () => shell.toast("success", "Address copied"),
      (e: unknown) => shell.toast("error", e instanceof Error ? e.message : "Could not copy the address"),
    );
  };

  return (
    <div className="crawler-detail-summary">
      <div className="crawler-detail-address">
        <span className="crawler-detail-url">{detail.url}</span>
        <IconButton icon="external" label="Open in browser" onClick={open} />
        <IconButton icon="copy" label="Copy address" onClick={copy} />
      </div>
      <div className="crawler-detail-cols">
        {summarySections(detail).map((s) => (
          <section key={s.id} className="crawler-detail-col" aria-label={s.title}>
            <h3 className="crawler-detail-head">{s.title}</h3>
            <KeyValueList className="crawler-detail-kv">
              {s.rows.map((r) => <KeyValue key={r.label} label={r.label}>{r.value}</KeyValue>)}
            </KeyValueList>
          </section>
        ))}
      </div>
      {(badges.length > 0 || chain.length > 0) && (
        <div className="crawler-detail-extra">
          {badges.length > 0 && (
            <section aria-label="Issues on this URL">
              <h3 className="crawler-detail-head">Issues on this URL</h3>
              <div className="crawler-detail-badges">
                {badges.map((b) => <Badge key={b.id} className={`crawler-detail-badge is-${b.severity}`} title={b.help}>{b.label}</Badge>)}
              </div>
            </section>
          )}
          {chain.length > 0 && (
            <section aria-label="Redirect chain">
              <h3 className="crawler-detail-head">Redirect chain</h3>
              <ol className="crawler-detail-chain">
                {chain.map((c) => (
                  <li key={c.n}><span className="crawler-detail-chain-url">{c.url}</span><span className="crawler-detail-chain-status">{c.status}</span></li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
