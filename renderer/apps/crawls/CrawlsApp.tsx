import { EmptyState } from "../../components/common/EmptyState";
import "./crawls.css";

export default function CrawlsApp() {
  return (
    <div className="app-root crawls">
      <EmptyState title="No crawls yet" />
    </div>
  );
}
