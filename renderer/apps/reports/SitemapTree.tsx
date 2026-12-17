import { useEffect, useState } from "react";
import type { SitemapOrigin, TreeNodeRow } from "../../../shared/crawl/outputModel";
import { Icon } from "../../components/common/Icon";
import { Spinner } from "../../components/common/Spinner";
import { errorMessage } from "../../utils/errorMessage";
import { formatCount } from "../../utils/format";

interface Loaded { nodes: TreeNodeRow[]; more: number }
interface NodeProps { crawlId: string; origin: string; path: string; label: string; title: string | null; count: number; expandable: boolean; depth: number; open?: boolean }

/** One row of the tree. Children are asked for the first time the row opens. */
function TreeNode(p: NodeProps) {
  const [open, setOpen] = useState(p.open ?? false);
  const [kids, setKids] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open || kids || error) return;
    let live = true;
    window.app.invoke("outputs:sitemap-tree", { crawlId: p.crawlId, outputId: "sitemap", origin: p.origin, path: p.path })
      .then((r) => { if (live) setKids(r); }, (e: unknown) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [open, kids, error, p.crawlId, p.origin, p.path]);

  return (
    <li role="treeitem" aria-expanded={p.expandable ? open : undefined} aria-level={p.depth + 1}>
      <div className="reports-node" style={{ paddingInlineStart: `calc(var(--sp-3) + ${p.depth} * var(--sp-5))` }}>
        {p.expandable ? (
          <button type="button" className="reports-twisty" aria-label={`${open ? "Collapse" : "Expand"} ${p.label}`} onClick={() => setOpen(!open)}>
            <Icon name={open ? "chevronDown" : "chevronRight"} size={14} />
          </button>
        ) : <span className="reports-twisty" aria-hidden="true" />}
        <span className="reports-node-seg">{p.label}</span>
        {p.title && <span className="reports-node-title">{p.title}</span>}
        <span className="reports-num">{formatCount(p.count)}</span>
      </div>
      {open && (
        <ul role="group" className="reports-tree-group">
          {error && <li className="reports-note reports-tree-msg">{error}</li>}
          {!kids && !error && <li className="reports-tree-msg"><Spinner label="Loading pages" /></li>}
          {kids?.nodes.map((n) => (
            <TreeNode key={n.path} crawlId={p.crawlId} origin={p.origin} path={n.path} label={n.segment + (n.hasChildren ? "/" : "")} title={n.title}
              count={n.count} expandable={n.hasChildren} depth={p.depth + 1} />
          ))}
          {kids && kids.more > 0 && <li className="reports-note reports-tree-msg">{formatCount(kids.more)} more not shown. Use the Table tab to see every page.</li>}
        </ul>
      )}
    </li>
  );
}

/** One root per origin, each opening to the folders and pages below it. */
export function SitemapTree({ crawlId }: { crawlId: string }) {
  const [origins, setOrigins] = useState<SitemapOrigin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setOrigins(null); setError(null);
    window.app.invoke("outputs:sitemap-origins", { crawlId, outputId: "sitemap" }).then((o) => { if (live) setOrigins(o); }, (e: unknown) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [crawlId]);

  if (error) return <p className="reports-note">{error}</p>;
  if (!origins) return <div className="reports-wait"><Spinner label="Reading sitemap" /></div>;
  if (origins.length === 0) return <p className="reports-note reports-pad">This sitemap has no pages. Nothing was indexable on the site.</p>;
  return (
    <ul role="tree" aria-label="Sitemap tree" className="reports-tree">
      {origins.map((o, i) => (
        <TreeNode key={o.origin} crawlId={crawlId} origin={o.origin} path="/" label={o.origin} title={o.title} count={o.count} expandable depth={0} open={i === 0} />
      ))}
    </ul>
  );
}
