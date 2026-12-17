import { useEffect, useMemo, useState } from "react";
import { Button } from "../../components/common/Button";
import { EmptyState } from "../../components/common/EmptyState";
import { Spinner } from "../../components/common/Spinner";
import { Toolbar } from "../../components/common/Toolbar";
import { useAttempt } from "../../hooks/useAttempt";
import { useCollection } from "../../hooks/useCollection";
import { useCommandHandlers, useShell, useTitleInfo } from "../../shell/ShellContext";
import { whenLabel } from "../../../shared/format";
import { MakeOutputsDialog } from "./MakeOutputsDialog";
import { OutputList } from "./OutputList";
import { ReaderFrame } from "./ReaderFrame";
import { ReportView } from "./ReportView";
import { SitemapView } from "./SitemapView";
import { canMakeOutputs, entryNote, entryTitle, groupOutputs, pagesLabel, pickSelection, type Selection } from "./reportsModel";
import { useOutputs } from "./useOutputs";
import "./reports.css";
import "./reportsReader.css";

const EMPTY_BODY = "No outputs yet. Tick Report or Sitemap under Output when you start a crawl, or use Make outputs… on a finished crawl.";

export default function ReportsApp() {
  const { route, confirm, navigate } = useShell();
  const wanted = route.view === "app" && route.recordId ? route.recordId : null;
  const { manifests, status, error, reload } = useOutputs();
  const crawls = useCollection("crawls");
  const attempt = useAttempt();
  const [chosen, setChosen] = useState<Selection | null>(null);
  const [making, setMaking] = useState(false);

  const groups = useMemo(() => groupOutputs(manifests, crawls.items), [manifests, crawls.items]);
  const [seenWanted, setSeenWanted] = useState<string | null>(null);
  const selection = pickSelection(groups, null, chosen);
  // A crawl named in the route is selected once it has outputs; after that the person's own pick stands.
  useEffect(() => {
    if (wanted === null || wanted === seenWanted || !groups.some((g) => g.crawlId === wanted)) return;
    setSeenWanted(wanted);
    setChosen(pickSelection(groups, wanted, null));
  }, [wanted, seenWanted, groups]);

  const group = groups.find((g) => g.crawlId === selection?.crawlId);
  const entry = group?.entries.find((e) => e.kind === selection?.outputId);
  const crawl = crawls.items.find((c) => c.id === (selection?.crawlId ?? wanted));
  const makeFor = crawl && canMakeOutputs(crawl.status) ? crawl : null;

  useTitleInfo({ count: `${groups.length} ${groups.length === 1 ? "crawl" : "crawls"}` });
  useCommandHandlers(makeFor ? { "reports.make": () => setMaking(true) } : {});

  const remove = async () => {
    if (!selection || !entry) return;
    const ok = await confirm({ title: `Delete this ${entry.kind}?`, body: "Its files are removed from this computer. The crawl stays.", confirmLabel: "Delete", danger: true });
    if (ok) await attempt("delete the output", () => window.app.invoke("outputs:remove", selection));
  };
  const saveAs = () => selection && void attempt("save the output", () => window.app.invoke("outputs:save-as", selection));
  const show = () => selection && void attempt("show the files", () => window.app.invoke("outputs:show", selection));

  if (status === "loading") return <div className="app-root reports reports-center"><Spinner label="Loading outputs" /></div>;
  if (status === "error") {
    return <div className="app-root reports reports-center"><EmptyState icon="warning" title="Outputs could not be loaded" body={error ?? undefined} action={<Button onClick={reload}>Try again</Button>} /></div>;
  }

  const dialog = making && makeFor && <MakeOutputsDialog crawlId={makeFor.id} crawlName={makeFor.name} onClose={() => setMaking(false)} />;
  if (groups.length === 0) {
    return (
      <div className="app-root reports reports-center">
        <EmptyState icon="report" title="Reports and sitemaps" body={EMPTY_BODY}
          action={makeFor ? <Button icon="plus" onClick={() => setMaking(true)}>Make outputs…</Button> : <Button variant="quiet" onClick={() => navigate({ type: "open", appId: "crawls" })}>Open crawls</Button>} />
        {dialog}
      </div>
    );
  }

  const ready = entry && (entry.state === "ready" || entry.state === "partial");
  const note = entry ? entryNote(entry) : null;
  return (
    <div className="app-root reports">
      <Toolbar label="Reports" inset="page" className="reports-bar" end={makeFor && <Button variant="quiet" icon="plus" onClick={() => setMaking(true)}>Make outputs…</Button>}>
        <h1 className="reports-title">Reports</h1>
      </Toolbar>
      <div className="reports-split">
        <OutputList groups={groups} selected={selection} onSelect={setChosen} />
        {group && entry && selection && (
          <ReaderFrame key={`${selection.crawlId}-${selection.outputId}-${entry.createdAt}`} title={`${group.name}: ${entryTitle(entry)}`}
            meta={`${whenLabel(entry.createdAt, Date.now())} · ${pagesLabel(entry.urlCount)}`}
            actions={<>
              <Button variant="quiet" icon="save" disabled={!ready} onClick={saveAs}>Save as</Button>
              <Button variant="quiet" icon="folder" disabled={entry.files.length === 0} onClick={show}>Show in folder</Button>
              <Button variant="quiet" icon="trash" disabled={entry.state === "pending"} onClick={() => void remove()}>Delete</Button>
            </>}
            notice={note && (
              <div className={entry.state === "pending" ? "reports-notice" : "reports-notice is-bad"} role="status">
                <strong>{note.split(":")[0]}</strong>
                {entry.errors.length > 0 && <ul>{entry.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
              </div>
            )}>
            {entry.state === "pending" || entry.state === "failed" ? null
              : entry.kind === "report" ? <ReportView crawlId={selection.crawlId} outputId="report" /> : <SitemapView crawlId={selection.crawlId} />}
          </ReaderFrame>
        )}
      </div>
      {dialog}
    </div>
  );
}
