import { useEffect, useState } from "react";
import type { UpdateStatus } from "../../../shared/ipc/app";
import { isoDateLabel } from "../../../shared/format";
import { Button } from "../../components/common/Button";
import { SectionHead } from "../../components/common/SectionHead";
import { CHANGELOG } from "../../utils/changelog";
import { RECHECK_MS, newsEntries, shouldRecheck, updateNotice } from "./homeModel";

const NEWS_COUNT = 4;
const openRelease = (version: string) => { window.app.invoke("links:open-release", version).catch((e: unknown) => console.warn("Opening the release page failed:", e)); };

/** Asks main for the update check once, and once more after a while if the first answer was "checking". */
function useUpdateStatus(): UpdateStatus | null {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = (again: boolean) => {
      window.app.invoke("app:update-status").then((s) => {
        if (!alive) return;
        setStatus(s);
        if (again && shouldRecheck(s)) timer = setTimeout(() => ask(false), RECHECK_MS);
      }, () => { /* the notice is optional: say nothing */ });
    };
    ask(true);
    return () => { alive = false; clearTimeout(timer); };
  }, []);
  return status;
}

/** What changed in the app: a notice when a newer version exists, then the newest changelog entries. */
export function HomeNews() {
  const notice = updateNotice(useUpdateStatus());
  const entries = newsEntries(CHANGELOG, NEWS_COUNT);

  return (
    <section className="home-news" aria-labelledby="home-news">
      <SectionHead title="App news" id="home-news" />
      {notice && (
        <div className="home-update" role="status">
          <p className="home-update-title">{notice.title}</p>
          {notice.name && <p className="home-update-name">{notice.name}</p>}
          <Button variant="primary" icon="download" onClick={() => openRelease(notice.version)}>Get it</Button>
        </div>
      )}
      {entries.length > 0 ? (
        <ol className="home-entries">
          {entries.map((e) => (
            <li key={e.version} className="home-entry">
              <p className="home-entry-version">Version {e.version}<span className="home-entry-date">{isoDateLabel(e.date)}</span></p>
              <h3 className="home-entry-headline">{e.headline}</h3>
              {e.summary && <p className="home-entry-summary">{e.summary}</p>}
              <Button variant="link" onClick={() => openRelease(e.version)}>Release notes</Button>
            </li>
          ))}
        </ol>
      ) : <p className="home-empty">No release notes yet.</p>}
    </section>
  );
}
