import { useState } from "react";
import { Tabs } from "../../components/common/Tabs";
import { SitemapTable } from "./SitemapTable";
import { SitemapTree } from "./SitemapTree";

type TabId = "tree" | "table";

/** The sitemap as a folder tree, or as a searchable table of every page. */
export function SitemapView({ crawlId }: { crawlId: string }) {
  const [tab, setTab] = useState<TabId>("tree");
  return (
    <div className="reports-sitemap">
      <Tabs<TabId> label="Sitemap views" size="sm" panelId="reports-sitemap-panel" value={tab} onChange={setTab}
        tabs={[{ id: "tree", label: "Tree" }, { id: "table", label: "Table" }]} />
      <div className="reports-sitemap-panel" id="reports-sitemap-panel" role="tabpanel">
        {tab === "tree" ? <SitemapTree crawlId={crawlId} /> : <SitemapTable crawlId={crawlId} />}
      </div>
    </div>
  );
}
