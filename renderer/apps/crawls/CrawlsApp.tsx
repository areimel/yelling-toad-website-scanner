import { useEffect, useMemo, useState } from "react";
import type { Crawl } from "../../../shared/collections/crawls";
import { Button } from "../../components/common/Button";
import { EmptyState } from "../../components/common/EmptyState";
import { Spinner } from "../../components/common/Spinner";
import { TextField } from "../../components/common/TextField";
import { Toolbar } from "../../components/common/Toolbar";
import { useCollection } from "../../hooks/useCollection";
import { useCommandHandlers, useShell, useTitleInfo } from "../../shell/ShellContext";
import { errorMessage } from "../../utils/errorMessage";
import { CrawlRow } from "./CrawlRow";
import { RenameCrawlDialog } from "./RenameCrawlDialog";
import { countLabel, filterCrawls, SEARCH_FROM, sortCrawls } from "./crawlsModel";
import "./crawls.css";

export default function CrawlsApp() {
  const { items, status, error, reload, update } = useCollection("crawls");
  const { navigate, toast, confirm } = useShell();
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<Crawl | null>(null);
  // The relative start times are re-read once a minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);

  useTitleInfo({ count: countLabel(items.length) });
  const newCrawl = () => navigate({ type: "open", appId: "crawler" });
  useCommandHandlers({ "crawls.new": newCrawl });

  const sorted = useMemo(() => sortCrawls(items), [items]);
  const shown = useMemo(() => filterCrawls(sorted, query), [sorted, query]);

  async function attempt(what: string, work: () => Promise<unknown>): Promise<boolean> {
    try { await work(); return true; } catch (e) {
      toast("error", `Could not ${what}. ${errorMessage(e)}`);
      return false;
    }
  }
  const open = (id: string) => navigate({ type: "open", appId: "crawler", recordId: id });

  async function resume(c: Crawl) {
    if (await attempt("resume the crawl", () => window.app.invoke("crawl:resume", c.id))) open(c.id);
  }

  async function remove(c: Crawl) {
    const ok = await confirm({
      title: "Delete this crawl?", body: "Its pages, links and issues are removed from this computer.",
      confirmLabel: "Delete crawl", danger: true,
    });
    if (ok) await attempt("delete the crawl", () => window.app.invoke("crawl:delete", c.id));
  }

  if (status === "loading") return <div className="app-root crawls crawls-center"><Spinner label="Loading crawls" /></div>;
  if (status === "error") {
    return (
      <div className="app-root crawls crawls-center">
        <EmptyState icon="warning" title="Crawls could not be loaded"
          body={error ?? "The file could not be read."} action={<Button onClick={reload}>Try again</Button>} />
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="app-root crawls crawls-center">
        <EmptyState title="Crawl a website"
          body="Yelling Toad follows every link on a site and lists broken links, redirects, missing titles and other problems. Nothing is uploaded: crawls stay on this computer."
          action={<Button icon="plus" onClick={newCrawl}>New crawl</Button>} />
      </div>
    );
  }

  return (
    <div className="app-root crawls">
      <Toolbar label="Crawls" inset="page" className="crawls-bar"
        end={<>
          {items.length >= SEARCH_FROM && (
            <TextField type="search" label="Search crawls" hideLabel placeholder="Search name or address"
              className="crawls-search" value={query} onChange={setQuery} />
          )}
          <Button icon="plus" onClick={newCrawl}>New crawl</Button>
        </>}>
        <h1 className="crawls-count">{countLabel(items.length)}</h1>
      </Toolbar>

      <div className="crawls-scroll">
        <div className="crawls-head" aria-hidden="true">
          <span className="crawls-status">Status</span>
          <span className="crawls-main">Crawl</span>
          <span className="crawls-fig">URLs</span>
          <span className="crawls-fig">Issues</span>
          <span className="crawls-mode">Mode</span>
          <span className="crawls-when">Started</span>
          <span className="crawls-took">Took</span>
          <span className="crawls-actions" />
        </div>
        {shown.length === 0 ? (
          <p className="crawls-none">No crawl matches &ldquo;{query.trim()}&rdquo;.</p>
        ) : (
          <ul className="crawls-list" aria-label="Crawls">
            {shown.map((c) => (
              <CrawlRow key={c.id} crawl={c} now={now} onOpen={() => open(c.id)} onResume={() => void resume(c)}
                onRename={() => setRenaming(c)} onDelete={() => void remove(c)} />
            ))}
          </ul>
        )}
      </div>

      {renaming && (
        <RenameCrawlDialog name={renaming.name} onClose={() => setRenaming(null)}
          onSave={(name) => attempt("rename the crawl", () => update(renaming.id, { name }))} />
      )}
    </div>
  );
}
