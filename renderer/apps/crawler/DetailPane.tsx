import { useId, useState } from "react";
import { Spinner } from "../../components/common/Spinner";
import { Tabs } from "../../components/common/Tabs";
import { DetailSummary } from "./DetailSummary";
import { HeadersTable } from "./HeadersTable";
import { LinksTable } from "./LinksTable";
import { detailTabs, type DetailTab } from "./detailModel";
import { useUrlDetail } from "./useUrlDetail";
import "./crawler-detail.css";

export interface DetailPaneProps {
  crawlId: string;
  /** The selected row's URL id; null when nothing is selected. */
  urlId: number | null;
  /** Rises when the crawl's data changes, so open detail can refresh. */
  epoch: number;
}

export function DetailPane({ crawlId, urlId, epoch }: DetailPaneProps) {
  const [tab, setTab] = useState<DetailTab>("details");
  const panelId = useId();
  const { detail, status, error } = useUrlDetail(crawlId, urlId, epoch);

  if (urlId === null) {
    return <section className="crawler-detail" aria-label="URL details"><p className="crawler-detail-quiet is-center">Select a row to see its details</p></section>;
  }

  return (
    <section className="crawler-detail" aria-label="URL details">
      <Tabs<DetailTab> label="URL details" size="sm" tabs={detailTabs(detail)} value={tab} onChange={setTab} panelId={panelId} />
      <div className="crawler-detail-panel" id={panelId} role="tabpanel">
        {error && <p className="crawler-detail-error" role="alert">{`Could not load this URL: ${error}`}</p>}
        {status === "loading" && <div className="crawler-detail-quiet is-center"><Spinner label="Loading details" /></div>}
        {status === "missing" && <p className="crawler-detail-quiet is-center">This URL is no longer in the crawl</p>}
        {detail && tab === "details" && <DetailSummary crawlId={crawlId} detail={detail} />}
        {detail && tab === "inlinks" && <LinksTable crawlId={crawlId} urlId={urlId} epoch={epoch} use="inlinks" />}
        {detail && tab === "outlinks" && <LinksTable crawlId={crawlId} urlId={urlId} epoch={epoch} use="outlinks" />}
        {detail && tab === "images" && <LinksTable crawlId={crawlId} urlId={urlId} epoch={epoch} use="images" />}
        {detail && tab === "headers" && <HeadersTable headers={detail.headers} />}
      </div>
    </section>
  );
}
