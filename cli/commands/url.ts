// `url <id> <address|urlId> [--links inlinks|outlinks|images]`: one URL in full, optionally with its links. Read only.
// The second argument is a urls.id (all digits) or an address (full, or a path on the crawl's site: urlLookup.ts).
// JSON: `{ crawlId, url: UrlDetail, issues: [{id, severity, label, help}], links?: {kind, total, rows: LinkRow[]} }`;
// `links` lists at most 500 rows (`total` may be larger). Human: key-values, then Issues, Redirect chain and Headers
// sections, then the links table. Every crawled string goes through safeText.
import { queryLinks, queryUrl } from "../../electron/features/crawl/crawlDetail";
import { originOf, shortUrl } from "../../shared/crawl/cellFormat";
import { ISSUE_BY_ID } from "../../shared/crawl/issues";
import { EMPTY, FETCH_ERROR_TEXT, INDEX_REASON_TEXT, KIND_LABEL, LINK_TYPE_TEXT, yesNo } from "../../shared/crawl/labels";
import type { LinkKind, LinksPage, UrlDetail } from "../../shared/crawl/types";
import { formatBytes, formatCount } from "../../shared/format";
import type { ParsedCommand } from "../args";
import { BIN } from "../bin";
import type { Context } from "../context";
import { withCrawl } from "../crawlAccess";
import { shortId } from "../crawlIds";
import { CliError } from "../errors";
import type { Ansi } from "../output/ansi";
import { safeText } from "../output/safeText";
import { renderKeyValues, renderTable } from "../output/table";
import { findUrlId } from "../urlLookup";

type LinksFlag = "inlinks" | "outlinks" | "images";
const LINKS_QUERY: Record<LinksFlag, { dir: "in" | "out"; kind: LinkKind }> = {
  inlinks: { dir: "in", kind: "link" }, outlinks: { dir: "out", kind: "link" }, images: { dir: "out", kind: "image" },
};
const LINKS_LIMIT = 500;

const orDash = (v: string | null): string => (v === null || v === "" ? EMPTY : safeText(v));
const count = (v: number | null): string => (v === null ? EMPTY : formatCount(v));

function summaryPairs(d: UrlDetail, origin: string | null): [string, string][] {
  const status = d.status === null ? EMPTY : `${d.status}${d.statusText ? ` ${safeText(d.statusText)}` : ""}`;
  return [
    ["Address", safeText(d.url)],
    ["Status", d.error ? FETCH_ERROR_TEXT[d.error] : status],
    ["Type", d.kind ? KIND_LABEL[d.kind] : EMPTY],
    ["Content type", orDash(d.contentType)],
    ["Internal", yesNo(d.internal)],
    ["Depth", count(d.depth)],
    ["Found on", d.foundFromUrl ? safeText(shortUrl(d.foundFromUrl, origin)) : EMPTY],
    ["Size", d.size === null ? EMPTY : formatBytes(d.size)],
    ["Response time", d.responseMs === null ? EMPTY : `${formatCount(d.responseMs)} ms`],
    ["Indexable", d.indexable === null ? EMPTY : `${yesNo(d.indexable)}${d.indexReason ? ` (${INDEX_REASON_TEXT[d.indexReason]})` : ""}`],
    ["Redirects to", orDash(d.redirectUrl)],
    ["Title", orDash(d.title)],
    ["Title length", count(d.titleLen)],
    ["Meta description", orDash(d.metaDesc)],
    ["Description length", count(d.descLen)],
    ["H1", orDash(d.h1)],
    ["H2", orDash(d.h2)],
    ["Canonical", orDash(d.canonical)],
    ["Meta robots", orDash(d.metaRobots)],
    ["X-Robots-Tag", orDash(d.xRobots)],
    ["Language", orDash(d.lang)],
    ["Words", count(d.wordCount)],
    ["Inlinks", formatCount(d.inlinks)],
    ["Outlinks", formatCount(d.outlinks)],
    ["External outlinks", formatCount(d.extOutlinks)],
    ["Rendered", yesNo(d.rendered)],
    ["Crawled", d.crawledAt === null ? EMPTY : new Date(d.crawledAt).toISOString()],
  ];
}

const section = (a: Ansi, title: string): string => `\n${a.bold(title)}`;

function renderDetail(d: UrlDetail, issues: ReturnType<typeof expandIssues>, a: Ansi, origin: string | null, maxWidth: number | undefined): string {
  const parts = [renderKeyValues(summaryPairs(d, origin), a)];
  const paint = { error: a.red, warning: a.yellow, notice: a.cyan } as const;
  parts.push(section(a, "Issues"));
  parts.push(issues.length === 0 ? a.dim("None") : issues.map((i) => `${paint[i.severity](i.severity.padEnd(7))}  ${i.label}`).join("\n"));
  if (d.redirectChain.length > 0) {
    parts.push(section(a, "Redirect chain"));
    parts.push(renderTable(["Address", "Status"], d.redirectChain.map((h) => [safeText(h.url), h.status === null ? EMPTY : String(h.status)]), { ansi: a, maxWidth }));
  }
  parts.push(section(a, "Headers"));
  parts.push(d.headers.length === 0 ? a.dim("None") : d.headers.map(([k, v]) => `${safeText(k)}: ${safeText(v)}`).join("\n"));
  return parts.join("\n");
}

function expandIssues(d: UrlDetail): { id: string; severity: "error" | "warning" | "notice"; label: string; help: string }[] {
  return d.issues.map((id) => ({ id, severity: ISSUE_BY_ID[id].severity, label: ISSUE_BY_ID[id].label, help: ISSUE_BY_ID[id].help }));
}

function renderLinks(flag: LinksFlag, page: LinksPage, a: Ansi, maxWidth: number | undefined): string {
  const head = section(a, flag === "images" ? "Images" : flag === "inlinks" ? "Inlinks" : "Outlinks");
  if (page.rows.length === 0) return `${head}\n${a.dim("None")}`;
  const table = renderTable(
    ["Address", "Status", "Anchor / alt", "Type", "Nofollow"],
    page.rows.map((r) => [safeText(r.url), r.status === null ? EMPTY : String(r.status), safeText(r.anchor || r.alt || ""), LINK_TYPE_TEXT[r.type], r.nofollow ? "Yes" : ""]),
    { ansi: a, maxWidth },
  );
  const range = `Showing 1-${page.rows.length} of ${formatCount(page.total)}${page.total > page.rows.length ? " (the first 500 are listed)" : ""}`;
  return `${head}\n${table}\n${a.dim(range)}`;
}

export async function url(ctx: Context, args: ParsedCommand<"url">): Promise<number> {
  const input = args.positionals.address;
  const flag = args.flags.links as LinksFlag | undefined;
  await withCrawl(ctx, args.positionals.id, ({ record, db }) => {
    const urlId = findUrlId(db, record.startUrl, input);
    const detail = urlId === null ? null : queryUrl(db, urlId);
    if (detail === null) {
      throw new CliError("NOT_FOUND", `No URL '${safeText(input)}' in this crawl`,
        `Search for it: ${BIN} rows ${shortId(record.id)} --view url --search <text>`);
    }
    const links = flag ? queryLinks(db, { urlId: detail.id, ...LINKS_QUERY[flag], offset: 0, limit: LINKS_LIMIT }) : undefined;
    if (flag === "inlinks" && record.status !== "done" && record.status !== "stopped") {
      ctx.out.info("Inlinks are counted when a crawl ends, so this crawl's inlinks may be missing or incomplete.");
    }
    const issues = expandIssues(detail);
    const json = { crawlId: record.id, url: detail, issues, ...(flag && links ? { links: { kind: flag, total: links.total, rows: links.rows } } : {}) };
    ctx.out.result(json, () => {
      const a = ctx.out.ansi;
      const width = ctx.io.stdout.columns;
      const text = renderDetail(detail, issues, a, originOf(record.startUrl), width);
      return flag && links ? `${text}\n${renderLinks(flag, links, a, width)}` : text;
    });
  });
  return 0;
}
