import { useEffect, useRef } from "react";
import { SHELL_COMMANDS, goCommands, keysOf } from "../../../shared/commands";
import type { Crawl } from "../../../shared/collections/crawls";
import { crawlStatusLabel, crawlStatusTone } from "../../../shared/crawl/labels";
import { APPS } from "../../apps/registry";
import { Button } from "../../components/common/Button";
import { Kbd } from "../../components/common/Kbd";
import { SectionHead } from "../../components/common/SectionHead";
import { StatusDot } from "../../components/common/StatusDot";
import { StartForm } from "../../components/crawl/StartForm";
import { useCrawlActions } from "../../hooks/useCrawlActions";
import { plural } from "../../utils/format";
import { useShell } from "../ShellContext";
import { HOME_TILES, type TileAction } from "./homeModel";

const COMMANDS = [...SHELL_COMMANDS, ...goCommands(APPS)];
const keyOf = (id: string | undefined): string | undefined => {
  const c = COMMANDS.find((x) => x.id === id);
  return c ? keysOf(c)[0] : undefined;
};

interface Props { active: Crawl | null; resumable: Crawl | null; next: { host: string; more: number } | null; openHelp(): void }

/** The title block of the page: the address form, the one line about unfinished work, and the shortcut tiles. */
export function HomeActions({ active, resumable, next, openHelp }: Props) {
  const { navigate, toast } = useShell();
  const actions = useCrawlActions();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current?.focus(); }, []);

  const openCrawl = (id: string) => navigate({ type: "open", appId: "crawler", recordId: id });
  const run = (action: TileAction) => {
    if (action === "crawls") navigate({ type: "open", appId: "crawls" });
    else if (action === "jobs") navigate({ type: "open", appId: "jobs" });
    else if (action === "reports") navigate({ type: "open", appId: "reports" });
    else if (action === "settings") navigate({ type: "settings" });
    else if (action === "shortcuts") openHelp();
    else window.app.invoke("data:show-folder").catch(() => toast("error", "Could not open the data folder. Open it from your file manager instead."));
  };

  return (
    <section className="home-actions" aria-labelledby="home-start">
      <SectionHead title="Start a crawl" id="home-start" />
      <StartForm className="home-form" initialUrl="" initialMode="raw" blocked={active !== null} inputRef={field} onStart={actions.start} onQueue={actions.enqueue} />
      {active ? (
        <p className="home-strip">
          <StatusDot tone="accent">Crawling</StatusDot>
          <span className="home-strip-name">{active.name}</span>
          <Button variant="quiet" onClick={() => openCrawl(active.id)}>Open</Button>
        </p>
      ) : resumable && (
        <p className="home-strip">
          <StatusDot tone={crawlStatusTone(resumable.status)}>{crawlStatusLabel(resumable.status)}</StatusDot>
          <span className="home-strip-name">{resumable.name}</span>
          <span className="home-strip-meta">{plural(resumable.urlCount, "URL")}</span>
          <Button variant="quiet" icon="play" disabled={actions.pending} onClick={() => void actions.resume(resumable.id)}>Resume</Button>
        </p>
      )}
      {next && (
        <p className="home-strip">
          <StatusDot tone="muted">Up next</StatusDot>
          <span className="home-strip-name">{next.host}</span>
          {next.more > 0 && <span className="home-strip-meta">and {next.more} more</span>}
          <Button variant="quiet" onClick={() => navigate({ type: "open", appId: "jobs" })}>Open queue</Button>
        </p>
      )}
      <ul className="home-tiles" aria-label="Shortcuts">
        {HOME_TILES.map((t) => {
          const key = keyOf(t.commandId);
          return (
            <li key={t.action}>
              <Button variant="quiet" className="home-tile" onClick={() => run(t.action)}>
                <span>{t.label}</span>
                {key && <Kbd k={key} />}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
