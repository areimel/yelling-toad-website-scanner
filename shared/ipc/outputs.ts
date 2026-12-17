import type { OutputManifest } from "../crawl/outputManifest";
import type { ReportModel, SitemapOrigin, SitemapPage, TreeNodeRow } from "../crawl/outputModel";
import type { OutputKind, OutputSpec } from "../crawl/outputs";
import { event, invoke } from "./define";

// Outputs (sitemaps and reports) go by (crawlId, outputId): no channel takes a path. crawlId is a record id (v.recordId),
// outputId one of OUTPUT_KINDS. The page reads models and tree nodes from the crawl file and draws them as React text.
export const outputsIpc = {
  "outputs:list": invoke<[], OutputManifest[]>(),                                   // every crawl with a manifest, newest first
  "outputs:make": invoke<[{ crawlId: string; spec: OutputSpec }], void>(),          // a finished (done or stopped) crawl only
  "outputs:remove": invoke<[{ crawlId: string; outputId: OutputKind }], void>(),
  "outputs:report": invoke<[{ crawlId: string; outputId: OutputKind }], ReportModel>(),
  "outputs:sitemap-origins": invoke<[{ crawlId: string; outputId: OutputKind }], SitemapOrigin[]>(),   // one tree root per origin
  "outputs:sitemap-tree": invoke<[{ crawlId: string; outputId: OutputKind; origin: string; path: string }],
    { nodes: TreeNodeRow[]; more: number }>(),                                       // children of one node, at most 500
  "outputs:sitemap-rows": invoke<[{ crawlId: string; outputId: OutputKind; offset: number; limit: number; search: string }],
    { rows: SitemapPage[]; total: number }>(),
  "outputs:save-as": invoke<[{ crawlId: string; outputId: OutputKind }], { saved: boolean; folder: string | null }>(),
  "outputs:show": invoke<[{ crawlId: string; outputId: OutputKind }], void>(),      // in the file manager
  "outputs:changed": event<{ crawlId: string }>(),
} as const;
