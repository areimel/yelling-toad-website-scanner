import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ColumnId } from "../../../shared/crawl/columns";
import { hostOfUrl } from "../../../shared/crawl/startUrl";
import { VIEWS } from "../../../shared/crawl/views";
import { isSuperseded } from "../../../shared/superseded";
import { Button } from "../../components/common/Button";
import { EmptyState } from "../../components/common/EmptyState";
import { Spinner } from "../../components/common/Spinner";
import { SplitPane } from "../../components/common/SplitPane";
import { Tabs } from "../../components/common/Tabs";
import { useCrawlActions } from "../../hooks/useCrawlActions";
import { useLatest } from "../../hooks/useLatest";
import { useCommandHandlers, useShell, useTitleInfo } from "../../shell/ShellContext";
import { errorMessage } from "../../utils/errorMessage";
import { formatCount } from "../../utils/format";
import { originOf } from "./cellFormat";
import {
  actionsFor, exportQuery, initialQuery, isLive, queryReducer, reconcileSelection, summarise, titleCount, type CrawlActionId, type CrawlSummary,
} from "./crawlerModel";
import { DetailPane } from "./DetailPane";
import { GridToolbar } from "./GridToolbar";
import { IssuesPanel } from "./IssuesPanel";
import { ResultsGrid, useResultRows } from "./ResultsGrid";
import { MakeOutputsDialog } from "../reports/MakeOutputsDialog";
import { canMakeOutputs, hasOutputsFor } from "../reports/reportsModel";
import { useOutputs } from "../reports/useOutputs";
import { TopBar } from "./TopBar";
import { useCrawlProgress, useCrawlRecord } from "./useCrawlProgress";
import { useOverview } from "./useOverview";
import "./crawler.css";

const CALL: Record<CrawlActionId, (id: string) => Promise<void>> = {
  pause: (id) => window.app.invoke("crawl:pause", id),
  resume: (id) => window.app.invoke("crawl:resume", id),
  stop: (id) => window.app.invoke("crawl:stop", id),
};

/** The crawl workspace: the top bar, and under it the table, the Issues panel and the detail pane of the open crawl. */
export default function CrawlerApp() {
  const { route, navigate, toast, hint } = useShell();
  const crawlId = route.view === "app" && route.recordId ? route.recordId : null;
  const { progress, epoch, busy } = useCrawlProgress(crawlId);
  const { record, loading, missing } = useCrawlRecord(crawlId, progress !== null);
  const summary = summarise(crawlId, record, progress);
  const plan = actionsFor(summary?.status ?? null, busy !== null);
  const urlRef = useRef<HTMLInputElement>(null);

  // No crawl open but one is running: show it.
  useEffect(() => {
    if (!crawlId && busy) navigate({ type: "open", appId: "crawler", recordId: busy.crawlId });
  }, [crawlId, busy, navigate]);

  const { start, enqueue } = useCrawlActions();

  const act = useCallback(async (action: CrawlActionId) => {
    if (!crawlId) return;
    try { await CALL[action](crawlId); } catch (e) { if (!isSuperseded(e)) toast("error", errorMessage(e)); }
  }, [crawlId, toast]);

  const handlers: Record<string, () => void> = {};
  if (plan.form && !busy) handlers["crawler.start"] = () => urlRef.current?.focus();
  for (const a of plan.actions) if (a.enabled) handlers[`crawler.${a.id}`] = () => void act(a.id);
  useCommandHandlers(handlers);
  useTitleInfo({ count: summary ? titleCount(summary.urls) : undefined });

  let body;
  if (crawlId === null) {
    body = <EmptyState icon="crawl" title="Enter a web address to start a crawl" body="Yelling Toad follows every link on the site and lists what it finds." />;
  } else if (summary) {
    body = <Workspace key={crawlId} crawlId={crawlId} summary={summary} epoch={epoch} />;
  } else if (missing) {
    body = (
      <EmptyState icon="warning" title="This crawl is no longer saved"
        body="It may have been deleted. Start a new crawl, or pick another from the list."
        action={<Button variant="quiet" onClick={() => navigate({ type: "open", appId: "crawls" })}>Back to Crawls</Button>} />
    );
  } else {
    body = <div className="crawler-wait">{loading && <Spinner label="Opening crawl" />}</div>;
  }

  return (
    <div className="app-root crawler">
      <TopBar summary={summary} plan={plan} blocked={busy !== null} hint={hint} urlRef={urlRef} onStart={start} onQueue={enqueue} onAction={(a) => void act(a)} />
      <div className="crawler-body">{body}</div>
    </div>
  );
}

/** About a third of the window, so a small window keeps rows in the table. */
const initialDetailH = (): number => Math.min(300, Math.max(160, Math.round(window.innerHeight * 0.34)));
/** With nothing selected the detail pane is a one-line prompt, so the table keeps the room. */
const DETAIL_EMPTY_H = 52;
const ISSUES_W = 300;

function Workspace({ crawlId, summary, epoch }: { crawlId: string; summary: CrawlSummary; epoch: number }) {
  const { navigate, toast, confirm, hint } = useShell();
  const [query, dispatch] = useReducer(queryReducer, undefined, initialQuery);
  const [detailH, setDetailH] = useState(initialDetailH);
  const [issuesW, setIssuesW] = useState(ISSUES_W);
  const [exporting, setExporting] = useState(false);
  const [making, setMaking] = useState(false);
  const { manifests } = useOutputs();
  const searchRef = useRef<HTMLInputElement>(null);
  const overview = useOverview(crawlId, epoch, summary.status);
  const rows = useResultRows(crawlId, query, epoch);
  const origin = originOf(summary.startUrl);

  // Rows reorder while a crawl is live: the id is the truth, so the highlight follows it (see reconcileSelection).
  useEffect(() => {
    const next = reconcileSelection(query.selected, rows.idAt, rows.total);
    if (next !== query.selected) dispatch({ type: "reconcile", selected: next });
  });

  const doExport = useCallback(async () => {
    setExporting(true);
    try {
      const r = await window.app.invoke("crawl:export-csv", exportQuery(crawlId, query));
      if (r.saved) toast("success", `Exported ${formatCount(r.rows)} ${r.rows === 1 ? "row" : "rows"}`);
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setExporting(false);
    }
  }, [crawlId, query, toast]);

  // Stable callbacks (rows is a new object every render), so the grid's memoised rows skip a re-render per tick.
  const rowsRef = useLatest(rows);
  const openUrl = useCallback((index: number) => {
    const id = rowsRef.current.idAt(index);
    if (id === undefined) return;
    window.app.invoke("crawl:open-url", crawlId, id).catch((e: unknown) => toast("error", errorMessage(e)));
  }, [crawlId, toast, rowsRef]);

  const select = useCallback((index: number) => {
    const id = rowsRef.current.idAt(index);
    if (id !== undefined) dispatch({ type: "select", index, id });
  }, [rowsRef]);
  const sortBy = useCallback((column: ColumnId) => dispatch({ type: "sort", column }), []);

  const remove = async () => {
    const ok = await confirm({
      title: "Delete this crawl?", body: "Its saved pages are removed from this computer. This can't be undone.",
      confirmLabel: "Delete crawl", danger: true,
    });
    if (!ok) return;
    try {
      await window.app.invoke("crawl:delete", crawlId);
      navigate({ type: "open", appId: "crawls" });
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const handlers: Record<string, () => void> = { "crawler.focusSearch": () => searchRef.current?.focus() };
  if (rows.total > 0 && !exporting) handlers["crawler.export"] = () => void doExport();
  useCommandHandlers(handlers);

  const live = isLive(summary.status);
  const empty = rows.status === "loading"
    ? <Spinner label="Loading rows" />
    : <p className="crawler-empty">{live ? "Pages appear here as the crawl finds them." : query.filter !== "all" || query.search !== "" ? "No URLs match. Try another filter or search." : "Nothing to show in this view."}</p>;

  const table = rows.status === "error" ? (
    <EmptyState icon="warning" title="Can't read this crawl" body={rows.error ?? "Its saved data could not be read."}
      action={<Button variant="danger" icon="trash" onClick={() => void remove()}>Delete this crawl</Button>} />
  ) : (
    <div className="crawler-table">
      <Tabs label="Views" size="sm" className="crawler-tabs" panelId="crawler-table-panel" value={query.view}
        tabs={VIEWS.map((v) => ({ id: v.id, label: v.label, count: overview?.views[v.id] }))}
        onChange={(view) => dispatch({ type: "view", view })} />
      <GridToolbar
        view={query.view} filter={query.filter} search={query.search} overview={overview} total={rows.total}
        viewTotal={overview?.views[query.view] ?? null} exporting={exporting} searchRef={searchRef} exportHint={hint("crawler.export")}
        onFilter={(filter) => dispatch({ type: "filter", filter })} onSearch={(search) => dispatch({ type: "search", search })}
        onExport={() => void doExport()}
        onMakeOutputs={canMakeOutputs(summary.status) ? () => setMaking(true) : null}
        onViewOutputs={hasOutputsFor(manifests, crawlId) ? () => navigate({ type: "open", appId: "reports", recordId: crawlId }) : null}
      />
      <div className="crawler-panel" id="crawler-table-panel" role="tabpanel">
        <ResultsGrid
          rows={rows} view={query.view} sort={query.sort} dir={query.dir} selectedIndex={query.selected?.index ?? null}
          origin={origin} empty={empty} onSelect={select} onActivate={openUrl} onSort={sortBy}
        />
      </div>
    </div>
  );

  return (
    <>
    {making && <MakeOutputsDialog crawlId={crawlId} crawlName={hostOfUrl(summary.startUrl) || summary.startUrl} onClose={() => setMaking(false)} />}
    <SplitPane
      className="crawler-split" orientation="column" fixed="end" size={query.selected ? detailH : DETAIL_EMPTY_H} onSizeChange={query.selected ? setDetailH : undefined} min={query.selected ? 120 : DETAIL_EMPTY_H}
      dividerLabel="Resize detail pane" label="Crawl workspace"
      start={(
        <SplitPane
          className="crawler-split" fixed="end" size={issuesW} onSizeChange={setIssuesW} min={220}
          dividerLabel="Resize issues panel" label="Table and issues"
          start={table}
          end={<IssuesPanel overview={overview} view={query.view} filter={query.filter} onPick={(view, filter) => dispatch({ type: "pick", view, filter })} />}
        />
      )}
      end={<DetailPane crawlId={crawlId} urlId={query.selected?.id ?? null} epoch={epoch} />}
    />
    </>
  );
}
