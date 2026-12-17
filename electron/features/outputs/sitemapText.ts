// The Markdown tree, CSV and JSON sitemaps. Pure; never imports electron.
import { CSV_BOM, csvLine } from "../crawl/csvCore";
import { mdEscape, mdLinkUrl } from "./escape";
import type { CrawlFacts, SitemapPage } from "./outputModel";
import type { TreeNode } from "./sitemapTree";

const iso = (ms: number): string => new Date(ms).toISOString();

function walk(n: TreeNode, depth: number, out: string[]): void {
  const pad = "  ".repeat(depth);
  const label = n.title !== null && n.title.trim() !== "" ? n.title : n.segment;
  const text = n.url === null ? `**${mdEscape(n.segment)}/**` : `[${mdEscape(label)}](${mdLinkUrl(n.url)})`;
  out.push(`${pad}- ${text} (${n.count})`);
  for (const c of n.children) walk(c, depth + 1, out);
}

export function writeSitemapMd(tree: TreeNode[], facts: CrawlFacts, generatedAt: number): string {
  const out = [`# Sitemap: ${mdEscape(new URL(facts.siteOrigin || "https://unknown.invalid").host)}`, "",
    `Generated ${iso(generatedAt)} from the crawl of ${mdEscape(facts.startUrl)}.`, ""];
  if (tree.length === 0) out.push("No pages to list: the crawl found no pages for this sitemap.", "");
  for (const root of tree) {
    out.push(`## ${mdEscape(root.segment)} (${root.count})`, "");
    if (root.url !== null) out.push(`- [${mdEscape(root.title ?? "/")}](${mdLinkUrl(root.url)})`);
    for (const c of root.children) walk(c, 0, out);
    out.push("");
  }
  return `${out.join("\n")}\n`;
}

export const CSV_HEADER = ["url", "path", "depth", "title", "status", "indexable", "index_reason", "inlinks", "last_modified"] as const;

/** Lines of the CSV file, the first with the BOM. */
export function* sitemapCsvLines(pages: Iterable<SitemapPage>): Iterable<string> {
  yield CSV_BOM + csvLine([...CSV_HEADER]);
  for (const p of pages) {
    yield csvLine([p.url, p.path, p.depth, p.title, p.status, p.indexable ? 1 : 0, p.indexReason, p.inlinks, p.lastModified]);
  }
}

export function writeSitemapJson(pages: Iterable<SitemapPage>, facts: CrawlFacts, generatedAt: number): string {
  const list = [...pages].map((p) => ({
    url: p.url, path: p.path, depth: p.depth, title: p.title, status: p.status, indexable: p.indexable,
    indexReason: p.indexReason, inlinks: p.inlinks, lastModified: p.lastModified,
  }));
  return `${JSON.stringify({ site: facts.siteOrigin, generatedAt: iso(generatedAt), crawlId: facts.crawlId, pages: list }, null, 2)}\n`;
}
