import { EmptyState } from "../../components/common/EmptyState";
import "./crawler.css";

export default function CrawlerApp() {
  return (
    <div className="app-root crawler">
      <EmptyState title="No crawl open" />
    </div>
  );
}
