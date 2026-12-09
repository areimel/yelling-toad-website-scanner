import type {
  CrawlProgress, ExportQuery, ExportResult, LinksPage, LinksQuery, Overview, RowsPage, RowsQuery,
  StartCrawlArgs, StartCrawlResult, UrlDetail,
} from "../crawl/types";
import { event, invoke } from "./define";

// crawlId is a record id of the `crawls` collection (v.recordId); urlId is a urls.id (v.int(1, 2 ** 53 - 1)).
// crawl:start is the one channel that takes a URL from the page: { url <= 2048, mode }, then parseStartUrl.
// Rename a crawl with data:update on the `crawls` collection.
export const crawlIpc = {
  "crawl:start": invoke<[StartCrawlArgs], StartCrawlResult>(),           // throws if a crawl is running
  "crawl:pause": invoke<[crawlId: string], void>(),
  "crawl:resume": invoke<[crawlId: string], void>(),                       // paused or interrupted crawls only
  "crawl:stop": invoke<[crawlId: string], void>(),
  "crawl:delete": invoke<[crawlId: string], void>(),                       // the record and its database
  "crawl:active": invoke<[], CrawlProgress | null>(),
  "crawl:rows": invoke<[RowsQuery], RowsPage>(),
  "crawl:overview": invoke<[crawlId: string], Overview>(),
  "crawl:url": invoke<[crawlId: string, urlId: number], UrlDetail | null>(),
  "crawl:links": invoke<[LinksQuery], LinksPage>(),
  "crawl:export-csv": invoke<[ExportQuery], ExportResult>(),              // main picks <host>-<view>-<date>.csv
  "crawl:open-url": invoke<[crawlId: string, urlId: number], void>(),     // http(s) only
  "crawl:copy-url": invoke<[crawlId: string, urlId: number], void>(),
  "crawl:progress": event<CrawlProgress>(),                                // at most 4 per second, flushed on status change
} as const;
