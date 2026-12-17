// The pages of a sitemap as a folder tree, one root per origin. Pure; never imports electron.
import type { SitemapPage } from "./outputModel";

export interface TreeNode {
  segment: string; path: string; title: string | null; url: string | null; count: number; children: TreeNode[];
}

function segmentsOf(p: SitemapPage): string[] {
  let pathname = p.path;
  let search = "";
  const q = p.path.indexOf("?");
  if (q >= 0) { pathname = p.path.slice(0, q); search = p.path.slice(q); }
  const segs = pathname.split("/").filter((s) => s !== "");
  if (search !== "") segs[Math.max(segs.length - 1, 0)] = (segs[segs.length - 1] ?? "") + search;
  return segs;
}

export function buildTree(pages: Iterable<SitemapPage>): TreeNode[] {
  const roots = new Map<string, TreeNode>();
  const index = new Map<TreeNode, Map<string, TreeNode>>();
  const child = (parent: TreeNode, segment: string, path: string): TreeNode => {
    let kids = index.get(parent);
    if (kids === undefined) { kids = new Map(); index.set(parent, kids); }
    let node = kids.get(segment);
    if (node === undefined) {
      node = { segment, path, title: null, url: null, count: 0, children: [] };
      kids.set(segment, node);
      parent.children.push(node);
    }
    return node;
  };
  for (const p of pages) {
    let node = roots.get(p.origin);
    if (node === undefined) {
      node = { segment: p.origin, path: "/", title: null, url: null, count: 0, children: [] };
      roots.set(p.origin, node);
    }
    node.count++;
    let path = "";
    for (const seg of segmentsOf(p)) {
      path += `/${seg}`;
      node = child(node, seg, path);
      node.count++;
    }
    if (node.url === null) { node.url = p.url; node.title = p.title; node.path = p.path; }
  }
  return [...roots.values()];
}
