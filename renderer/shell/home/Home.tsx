import { useMemo } from "react";
import { brand } from "../../../shared/brand";
import toadMark from "../../../shared/brand-assets/toad-mark.png";
import { useCollection } from "../../hooks/useCollection";
import { HomeActions } from "./HomeActions";
import { HomeNews } from "./HomeNews";
import { HomeRecents } from "./HomeRecents";
import { activeCrawl, recentCrawls, resumeCandidate, upNext } from "./homeModel";
import "./home.css";

const RECENT_COUNT = 5;

/** The landing screen: start a crawl, pick up recent work, see what changed in the app. */
export function Home({ openHelp }: { openHelp(): void }) {
  const { items, status } = useCollection("crawls");
  const jobs = useCollection("jobs").items;
  const next = useMemo(() => upNext(jobs), [jobs]);
  const view = useMemo(() => ({
    recent: recentCrawls(items, RECENT_COUNT), active: activeCrawl(items), resumable: resumeCandidate(items),
  }), [items]);

  return (
    <div className="home">
      <div className="home-sheet">
        <header className="home-head">
          <h1 className="home-title">
            <img className="home-mark" src={toadMark} alt="" width={48} height={48} />
            {brand.name}
          </h1>
          <p className="home-tagline">{brand.tagline}</p>
        </header>
        <div className="home-body">
          <div className="home-main">
            <HomeActions active={view.active} resumable={view.resumable} next={next} openHelp={openHelp} />
            <HomeRecents crawls={view.recent} loading={status === "loading"} failed={status === "error"} blocked={view.active !== null} />
          </div>
          <HomeNews />
        </div>
      </div>
    </div>
  );
}
