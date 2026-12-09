// Pure model of the URL detail pane: the tabs, the wording of every fact, the summary sections, the links grid.
// Strings come from crawled pages: they are only ever rendered as React text.
import { ISSUE_BY_ID } from "../../../shared/crawl/issues";
import type { FetchErrorKind, IndexReason, LinkTypeName } from "../../../shared/crawl/facts";
import type { Cell, LinkKind, LinkRow, Severity, UrlDetail } from "../../../shared/crawl/types";
import type { GridColumn } from "../../components/common/DataGrid";
import { formatBytes } from "../../utils/format";

export const EMPTY = "–";

// ---- Tabs ------------------------------------------------------------------------------------------------------

export const DETAIL_TABS = ["details", "inlinks", "outlinks", "images", "headers"] as const;
export type DetailTab = (typeof DETAIL_TABS)[number];

/** The tab strip; the link tabs carry the counts of the loaded detail (nothing until it has loaded). */
export function detailTabs(detail: Pick<UrlDetail, "inlinks" | "outlinks"> | null): { id: DetailTab; label: string; count?: number }[] {
  return [
    { id: "details", label: "Details" },
    { id: "inlinks", label: "Inlinks", count: detail?.inlinks },
    { id: "outlinks", label: "Outlinks", count: detail?.outlinks },
    { id: "images", label: "Images" },
    { id: "headers", label: "Headers" },
  ];
}

// ---- Wording ---------------------------------------------------------------------------------------------------

export const INDEX_REASON_TEXT: Record<IndexReason, string> = {
  ok: "Nothing stops search engines indexing it",
  noindex: "A noindex directive tells search engines to skip it",
  canonicalised: "Its canonical address points to a different page",
  blocked_robots: "robots.txt blocks the crawler from it",
  redirect: "It redirects to another address",
  client_error: "It returns a client error (4xx)",
  server_error: "It returns a server error (5xx)",
  no_response: "The server gave no response",
  non_html: "It is not an HTML page",
};

export const FETCH_ERROR_TEXT: Record<FetchErrorKind, string> = {
  dns: "Address not found",
  refused: "Connection refused",
  tls: "Certificate or TLS error",
  timeout: "Timed out",
  "too-large": "Page too large",
  other: "Request failed",
};

export const LINK_TYPE_TEXT: Record<LinkTypeName, string> = {
  a: "Link", img: "Image", canonical: "Canonical", css: "Stylesheet", js: "Script", iframe: "Frame", redirect: "Redirect", refresh: "Refresh",
};

export const orDash = (v: string | number | null | undefined): string => (v === null || v === undefined || v === "" ? EMPTY : String(v));

export const yesNo = (v: boolean | null): string => (v === null ? EMPTY : v ? "Yes" : "No");

/** "Some title (14 characters)"; the dash when there is no text. */
export function withLength(text: string | null, len: number | null): string {
  if (!text) return EMPTY;
  return len === null ? text : `${text} (${len.toLocaleString()} characters)`;
}

/** "Heading text" with " (3 on the page)" when there is more than one; the dash when absent. */
export function withCount(text: string | null, count: number | null): string {
  if (!text) return EMPTY;
  return count !== null && count > 1 ? `${text} (${count} on the page)` : text;
}

/** "200 OK", or why there is no status ("Timed out"), or the dash. */
export function statusText(d: Pick<UrlDetail, "status" | "statusText" | "error" | "state">): string {
  if (d.status !== null) return d.statusText ? `${d.status} ${d.statusText}` : String(d.status);
  if (d.error) return FETCH_ERROR_TEXT[d.error];
  return d.state === 3 ? "Not requested" : EMPTY;
}

export const sizeText = (n: number | null): string => (n === null ? EMPTY : formatBytes(n));
export const msText = (n: number | null): string => (n === null ? EMPTY : `${n.toLocaleString()} ms`);

export const indexableText = (d: Pick<UrlDetail, "indexable" | "indexReason">): string => {
  if (d.indexable === null && d.indexReason === null) return EMPTY;
  const reason = d.indexReason ? INDEX_REASON_TEXT[d.indexReason] ?? d.indexReason : null;
  const head = d.indexable === null ? null : d.indexable ? "Yes" : "No";
  return [head, reason].filter(Boolean).join(": ");
};

// ---- Status tone (a copy of the main grid's rule: merge with cellFormat.ts) ------------------------------------

export type StatusToneName = "ok" | "redirect" | "error" | "none";

/** 2xx plain, 3xx accent, 4xx/5xx danger; no response at all is an error; no status yet is plain. */
export function statusTone(status: Cell): StatusToneName {
  if (typeof status !== "number") return "none";
  if (status === 0) return "error";
  if (status >= 400) return "error";
  if (status >= 300) return "redirect";
  if (status >= 200) return "ok";
  return "none";
}

/** Status as the links grid shows it. */
export const statusCell = (status: Cell): string => (typeof status === "number" && status > 0 ? String(status) : EMPTY);

// ---- Summary ---------------------------------------------------------------------------------------------------

export interface SummaryRow { label: string; value: string }
export interface SummarySection { id: "response" | "indexability" | "content"; title: string; rows: SummaryRow[] }

export function summarySections(d: UrlDetail): SummarySection[] {
  return [
    {
      id: "response", title: "Response", rows: [
        { label: "Status", value: statusText(d) },
        { label: "Content type", value: orDash(d.contentType) },
        { label: "Size", value: sizeText(d.size) },
        { label: "Response time", value: msText(d.responseMs) },
        { label: "Redirects to", value: orDash(d.redirectUrl) },
        { label: "Depth", value: orDash(d.depth) },
        { label: "Found from", value: orDash(d.foundFromUrl) },
      ],
    },
    {
      id: "indexability", title: "Indexability", rows: [
        { label: "Indexable", value: indexableText(d) },
        { label: "Canonical", value: withCount(d.canonical, d.canonicalCount) },
        { label: "Meta robots", value: orDash(d.metaRobots) },
        { label: "X-Robots-Tag", value: orDash(d.xRobots) },
      ],
    },
    {
      id: "content", title: "Content", rows: [
        { label: "Title", value: withCount(withLength(d.title, d.titleLen), d.titleCount) },
        { label: "Meta description", value: withCount(withLength(d.metaDesc, d.descLen), d.descCount) },
        { label: "H1", value: withCount(d.h1, d.h1Count) },
        { label: "H2", value: withCount(d.h2, d.h2Count) },
        { label: "Word count", value: d.wordCount === null ? EMPTY : d.wordCount.toLocaleString() },
        { label: "Language", value: orDash(d.lang) },
      ],
    },
  ];
}

/** This URL's issues as badges: label, severity, and the help sentence as the tooltip. */
export function issueBadges(d: Pick<UrlDetail, "issues">): { id: string; label: string; severity: Severity; help: string }[] {
  return d.issues.flatMap((id) => {
    const def = ISSUE_BY_ID[id];
    return def ? [{ id, label: def.label, severity: def.severity, help: def.help }] : [];
  });
}

/** A redirect chain as list rows: number, address, status. */
export function chainRows(chain: UrlDetail["redirectChain"]): { n: number; url: string; status: string }[] {
  return chain.map((c, i) => ({ n: i + 1, url: c.url, status: statusCell(c.status) }));
}

// ---- Links grid ------------------------------------------------------------------------------------------------

export type LinksUse = "inlinks" | "outlinks" | "images";
export const LINKS_QUERY: Record<LinksUse, { dir: "in" | "out"; kind: LinkKind }> = {
  inlinks: { dir: "in", kind: "link" },
  outlinks: { dir: "out", kind: "link" },
  images: { dir: "out", kind: "image" },
};

export const LINKS_EMPTY: Record<LinksUse, string> = {
  inlinks: "No pages link to this address",
  outlinks: "This page has no outgoing links",
  images: "This page has no images",
};

export function linkColumns(use: LinksUse): GridColumn[] {
  return [
    { id: "url", label: "Address", width: 380 },
    { id: "status", label: "Status", width: 70, align: "end" },
    { id: "text", label: use === "images" ? "Alt text" : "Anchor text", width: 240 },
    { id: "type", label: "Type", width: 100 },
    { id: "follow", label: "Follow", width: 70 },
  ];
}

/** Anchor text, or alt text for images ("No alt text" when the attribute is missing). */
export function linkText(r: Pick<LinkRow, "type" | "anchor" | "alt">): string | null {
  if (r.type === "img") return r.alt === null ? "No alt text" : r.alt === "" ? "Empty alt text" : r.alt;
  return r.anchor === "" ? null : r.anchor;
}

export const followText = (nofollow: boolean): string => (nofollow ? "No" : "Yes");

/** One grid row: cells in `linkColumns` order. */
export function linkCells(r: LinkRow): Cell[] {
  return [r.url, r.status, linkText(r), LINK_TYPE_TEXT[r.type] ?? r.type, followText(r.nofollow)];
}

// ---- Headers ---------------------------------------------------------------------------------------------------

/** Name/value pairs in response order; anything that is not a pair of strings is dropped. */
export function headerRows(headers: readonly unknown[] | null | undefined): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  for (const h of headers ?? []) {
    if (Array.isArray(h) && typeof h[0] === "string" && typeof h[1] === "string") out.push({ name: h[0], value: h[1] });
  }
  return out;
}
