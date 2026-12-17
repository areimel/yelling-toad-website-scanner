import type { Crawl } from "../../../shared/collections/crawls";
import type { OutputEntry, OutputManifest } from "../../../shared/crawl/outputManifest";
import type { SitemapPage } from "../../../shared/crawl/outputModel";
import { OUTPUT_KINDS, SITEMAP_FORMAT_LABELS, type OutputKind } from "../../../shared/crawl/outputs";
import type { CrawlStatus } from "../../../shared/crawl/status";
import type { Cell, Severity } from "../../../shared/crawl/types";
import { plural } from "../../../shared/format";

const FORMAT_WORDS: Record<string, string> = { ...SITEMAP_FORMAT_LABELS, pdf: "PDF" };
const KIND_WORDS: Record<OutputKind, string> = { report: "Report", sitemap: "Sitemap" };

export interface OutputGroup { crawlId: string; name: string; startUrl: string; when: number; entries: OutputEntry[] }
export interface Selection { crawlId: string; outputId: OutputKind }

/** "XML, Markdown": the formats in words. */
export const formatsLabel = (formats: readonly string[]): string => formats.map((f) => FORMAT_WORDS[f] ?? f.toUpperCase()).join(", ");

/** "Report (Markdown, PDF)". */
export const entryTitle = (e: OutputEntry): string => `${KIND_WORDS[e.kind]} (${formatsLabel(e.formats)})`;

/** A short line for an entry that is not simply ready, or null. */
export function entryNote(e: OutputEntry): string | null {
  const why = e.errors[0] ?? "";
  if (e.state === "pending") return "Being made";
  if (e.state === "partial") return why === "" ? "Partly made" : `Partly made: ${why}`;
  if (e.state === "failed") return why === "" ? "Failed" : `Failed: ${why}`;
  return null;
}

/** "1,204 pages" for the reader's meta line. */
export const pagesLabel = (n: number): string => plural(n, "page");

/** Outputs grouped by crawl, newest crawl first (the crawl's start, else its newest output); a manifest with no entries is dropped. */
export function groupOutputs(manifests: readonly OutputManifest[], crawls: readonly Crawl[]): OutputGroup[] {
  const groups = manifests.flatMap((m): OutputGroup[] => {
    if (m.entries.length === 0) return [];
    const rec = crawls.find((c) => c.id === m.crawlId);
    const entries = [...m.entries].sort((a, b) => OUTPUT_KINDS.indexOf(a.kind) - OUTPUT_KINDS.indexOf(b.kind));
    return [{
      crawlId: m.crawlId, name: rec?.name ?? "Deleted crawl", startUrl: rec?.startUrl ?? "",
      when: rec?.startedAt ?? Math.max(...m.entries.map((e) => e.createdAt)), entries,
    }];
  });
  return groups.sort((a, b) => b.when - a.when);
}

/** What the reader shows: the asked crawl's first entry, else the current selection if it still exists, else the first entry. */
export function pickSelection(groups: readonly OutputGroup[], wantedCrawl: string | null, current: Selection | null): Selection | null {
  const has = (s: Selection) => groups.some((g) => g.crawlId === s.crawlId && g.entries.some((e) => e.id === s.outputId));
  const asked = groups.find((g) => g.crawlId === wantedCrawl);
  if (asked) return { crawlId: asked.crawlId, outputId: asked.entries[0].kind };
  if (current && has(current)) return current;
  const first = groups[0];
  return first ? { crawlId: first.crawlId, outputId: first.entries[0].kind } : null;
}

export const hasOutputsFor = (manifests: readonly OutputManifest[], crawlId: string): boolean =>
  manifests.some((m) => m.crawlId === crawlId && m.entries.length > 0);

/** Outputs are made from a crawl that ended with its data kept. */
export const canMakeOutputs = (status: CrawlStatus): boolean => status === "done" || status === "stopped";

const SEVERITY_ORDER: Record<Severity, number> = { error: 0, warning: 1, notice: 2 };
export const severityRank = (s: Severity): number => SEVERITY_ORDER[s];

/** One sitemap page as grid cells: address, title, status, indexable, inlinks. */
export const sitemapRowCells = (p: SitemapPage): Cell[] => [p.url, p.title, p.status, p.indexable ? "Yes" : "No", p.inlinks];
