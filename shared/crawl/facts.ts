// What the engine learns about one URL: the fetch (FetchResult), the HTML (PageFacts) and the two flattened into
// UrlFacts, which the indexability check, the issue rules and the crawl store consume. Pure types and constants.

/** `links.type` in the crawl database. */
export const LINK_TYPE = { a: 0, img: 1, canonical: 2, css: 3, js: 4, iframe: 5, redirect: 6, refresh: 7 } as const;
export type LinkTypeName = keyof typeof LINK_TYPE;
export type LinkTypeValue = (typeof LINK_TYPE)[LinkTypeName];
export const LINK_TYPE_NAMES = Object.keys(LINK_TYPE) as readonly LinkTypeName[];

/** `urls.state` in the crawl database. `skipped` covers blocked by robots.txt and over a limit. */
export const URL_STATE = { queued: 0, fetching: 1, done: 2, skipped: 3 } as const;
export type UrlStateValue = (typeof URL_STATE)[keyof typeof URL_STATE];

/** `urls.kind`, from the content type (and the extension when the type is missing). */
export const RESOURCE_KINDS = ["html", "css", "js", "image", "pdf", "other"] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/** Why a fetch gave no HTTP response (or an unusable one), from `cause.code` in fetchCore.ts. */
export const FETCH_ERROR_KINDS = ["dns", "refused", "tls", "timeout", "too-large", "other"] as const;
export type FetchErrorKind = (typeof FETCH_ERROR_KINDS)[number];

/** `urls.index_reason`. "ok" means indexable; every other value says why not. */
export const INDEX_REASONS = [
  "ok", "noindex", "canonicalised", "blocked_robots", "redirect", "client_error", "server_error", "no_response", "non_html",
] as const;
export type IndexReason = (typeof INDEX_REASONS)[number];

/**
 * One link found in a page by the HTML extractor. The extractor emits only a, img, css, js and iframe links;
 * the engine adds canonical (from PageFacts.canonicals), redirect (from FetchResult.redirectUrl) and refresh
 * (from PageFacts.metaRefresh) rows itself.
 */
export interface ExtractedLink {
  href: string;            // absolute, normalised (urlNorm.ts), no fragment
  rel: string[];           // lowercased rel tokens
  nofollow: boolean;       // rel contains nofollow (or the page's meta robots says nofollow)
  text: string;            // anchor text, whitespace collapsed, at most 200 chars; "" for non-anchors
  type: Exclude<LinkTypeName, "canonical" | "redirect" | "refresh">;
  alt: string | null;      // img only: the alt attribute ("" when empty), null when missing or not an img
}

/** What the HTML extractor (htmlExtract.ts) returns for one document. */
export interface PageFacts {
  titles: string[];        // text of every <title>, trimmed, whitespace collapsed
  descriptions: string[];  // content of every <meta name="description">
  h1: string[];
  h2: string[];
  canonicals: string[];    // every <link rel="canonical"> href, resolved absolute and normalised
  metaRobots: string[];    // lowercased tokens from <meta name="robots"> and <meta name="yellingtoad">
  lang: string | null;     // <html lang>
  wordCount: number;       // words in visible body text (no script, style, template)
  links: ExtractedLink[];  // in document order; duplicates kept (the store dedupes per to+type)
  metaRefresh: { seconds: number; url: string | null } | null;   // url absolute when present
  baseHref: string | null; // resolved <base href>, already applied to every href above
}

/** One request by the fetcher. Redirects are never followed: a 3xx gives `redirectUrl` and nothing else. */
export interface FetchResult {
  url: string;
  ok: boolean;                       // a response arrived (any status); false when `error` is set
  status: number | null;
  statusText: string | null;
  headers: [string, string][];       // lowercased names, in arrival order, at most 64, values cut to 8 KB
  contentType: string | null;        // the media type only, lowercased ("text/html"), no parameters
  kind: ResourceKind;
  size: number | null;               // bytes: body length for HTML, else content-length or a capped stream count
  responseMs: number | null;         // time to response headers
  redirectUrl: string | null;        // absolute, normalised Location of a 3xx
  body: string | null;               // decoded HTML text (charset from header or meta), null for non-HTML
  truncated: boolean;                // the HTML body hit the cap and was cut
  error: FetchErrorKind | null;
  errorDetail: string | null;        // a short technical message for the log and the detail pane
}

/**
 * Everything known about one fetched (or skipped) URL, flattened. `issueRules` needs only this plus the crawl
 * context { startUrl, startIsHttps }. Page fields are empty (or null / 0) when the URL is not an HTML 2xx page.
 */
export interface UrlFacts {
  url: string;
  internal: boolean;
  depth: number;
  blocked: boolean;                  // disallowed by robots.txt: never fetched, state skipped
  // Fetch
  status: number | null;
  statusText: string | null;
  contentType: string | null;
  kind: ResourceKind;
  size: number | null;
  responseMs: number | null;
  redirectUrl: string | null;
  truncated: boolean;
  error: FetchErrorKind | null;
  xRobots: string[];                 // lowercased tokens of every X-Robots-Tag header (no user-agent prefix)
  // Page (from the rendered HTML when rendered, else the raw HTML)
  isPage: boolean;                   // kind html, status 2xx and a body was read
  titles: string[];
  descriptions: string[];
  h1: string[];
  h2: string[];
  canonicals: string[];
  metaRobots: string[];
  lang: string | null;
  wordCount: number;
  metaRefresh: { seconds: number; url: string | null } | null;
  mixedContent: boolean;             // an https page loads an http img, css, js or iframe
  rendered: boolean;                 // the page went through the renderer
  renderError: string | null;        // rendering was asked for and failed (the raw HTML was used)
  // Indexability (indexability.ts)
  indexable: boolean;
  indexReason: IndexReason;
  // URL shape
  isHttp: boolean;                   // protocol is http:
  urlLength: number;                 // characters of the normalised URL
  hasUppercase: boolean;             // in the path
  hasUnderscore: boolean;            // in the path
  hasParams: boolean;                // a query string is present
}

/** The crawl-wide context the issue rules get besides UrlFacts. */
export interface RuleContext { startUrl: string; startIsHttps: boolean }
