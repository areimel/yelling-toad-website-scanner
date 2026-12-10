// The words the crawler uses for its enums, in one place: crawl status, HTTP status tone, index reasons, resource
// kinds, fetch errors, link types and yes/no. Pure; the grid, the detail pane and the crawl list all read from here.
import type { FetchClass } from "./fetchTypes";
import type { FetchErrorKind, IndexReason, LinkTypeName, ResourceKind } from "./facts";
import { CRAWL_MODES, type CrawlMode, type CrawlStatus } from "./status";

export const EMPTY = "–";

// ---- Crawl status ----------------------------------------------------------------------------------------------

/** Matches the tones of the StatusDot component. */
export type StatusToneName = "accent" | "success" | "muted" | "danger";

const STATUS_LABEL: Record<CrawlStatus, string> = {
  running: "Running", analysing: "Analysing", paused: "Paused", done: "Done", stopped: "Stopped", failed: "Failed", interrupted: "Interrupted",
};
const STATUS_TONE: Record<CrawlStatus, StatusToneName> = {
  running: "accent", analysing: "accent", paused: "muted", done: "success", stopped: "muted", failed: "danger", interrupted: "muted",
};

export const crawlStatusLabel = (s: CrawlStatus): string => STATUS_LABEL[s];
export const crawlStatusTone = (s: CrawlStatus): StatusToneName => STATUS_TONE[s];

// ---- HTTP status -----------------------------------------------------------------------------------------------

export type HttpTone = "ok" | "redirect" | "error" | "none";

/** 2xx plain, 3xx accent, 4xx/5xx danger; 0 means no response at all, an error; anything else (or no status) is plain. */
export function httpTone(status: unknown): HttpTone {
  if (typeof status !== "number") return "none";
  if (status === 0 || status >= 400) return "error";
  if (status >= 300) return "redirect";
  if (status >= 200) return "ok";
  return "none";
}

// ---- Enums -----------------------------------------------------------------------------------------------------

/** One short phrase per reason: what the grid shows. */
export const INDEX_REASON_LABEL: Record<IndexReason, string> = {
  ok: "Indexable",
  noindex: "Noindex",
  canonicalised: "Canonicalised",
  blocked_robots: "Blocked by robots",
  redirect: "Redirect",
  client_error: "Client error",
  server_error: "Server error",
  no_response: "No response",
  non_html: "Not HTML",
};

/** The same reasons as a sentence: what the detail pane explains. */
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

export const KIND_LABEL: Record<ResourceKind, string> = {
  html: "HTML", css: "CSS", js: "JavaScript", image: "Image", pdf: "PDF", other: "Other",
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

const ENUM_LABELS: Record<string, Record<string, string>> = {
  kind: KIND_LABEL, indexReason: INDEX_REASON_LABEL, error: FETCH_ERROR_TEXT,
};

/** A grid cell of an enum column in words; an unknown token is shown with its underscores as spaces. */
export function enumLabel(columnId: string | undefined, value: string): string {
  const known = columnId ? ENUM_LABELS[columnId]?.[value] : undefined;
  return known ?? value.replaceAll("_", " ");
}

/** "Yes" or "No"; the dash when unknown. Accepts the 0/1 the database holds. */
export function yesNo(v: boolean | number | null | undefined): string {
  if (v === null || v === undefined) return EMPTY;
  return v ? "Yes" : "No";
}

// ---- Fetch types ------------------------------------------------------------------------------------------------

export const FETCH_CLASS_LABELS: Record<FetchClass, string> = {
  pdf: "PDFs", image: "Images", css: "CSS", js: "JS", video: "Videos", font: "Fonts",
};

/** How the pages are fetched, in words. */
export const CRAWL_MODE_LABELS: Record<CrawlMode, string> = { raw: "Raw", rendered: "Rendered" };
/** The two modes as options of a switch, raw first. */
export const CRAWL_MODE_OPTIONS: { value: CrawlMode; label: string }[] = CRAWL_MODES.map((value) => ({ value, label: CRAWL_MODE_LABELS[value] }));
