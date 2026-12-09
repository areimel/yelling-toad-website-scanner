// Flattens one URL's fetch, page and shape into the UrlFacts contract. Pure: no electron.
import type { FetchResult, PageFacts, UrlFacts } from "../../shared/crawl/facts";
import { indexability, xRobotsTokens } from "./indexability";
import { kindFromContentType } from "./urlNorm";

export interface UrlFactsInput {
  url: string;
  internal: boolean;
  depth: number;
  blocked: boolean;                       // disallowed by robots.txt; `fetch` is null then
  fetch: FetchResult | null;
  page: PageFacts | null;                 // null when the body was not parsed
  rendered: boolean;
  renderError: string | null;
  shape: { isHttp: boolean; urlLength: number; hasUppercase: boolean; hasUnderscore: boolean; hasParams: boolean };
}

const MIXED_TYPES = new Set(["img", "css", "js", "iframe"]);

/** True when an https page loads an http image, stylesheet, script or frame. */
function hasMixedContent(url: string, page: PageFacts): boolean {
  if (!url.startsWith("https:")) return false;
  return page.links.some((l) => MIXED_TYPES.has(l.type) && l.href.startsWith("http:"));
}

/**
 * Build the UrlFacts for one URL. A blocked URL (or any with no fetch) has empty fetch fields and a kind
 * guessed from the address. Page fields come from `page` only when the URL is a page (html, 2xx, body read);
 * otherwise they stay empty even if a body was parsed, so a 404 error page never earns title issues.
 */
export function buildUrlFacts(input: UrlFactsInput): UrlFacts {
  const { fetch, page } = input;
  const kind = fetch?.kind ?? kindFromContentType(null, input.url);
  const status = fetch?.status ?? null;
  const isPage = fetch !== null && page !== null && kind === "html"
    && status !== null && status >= 200 && status < 300 && fetch.body !== null;
  const p = isPage ? page : null;
  const xRobots = fetch ? xRobotsTokens(fetch.headers) : [];
  const metaRobots = p?.metaRobots ?? [];
  const canonicals = p?.canonicals ?? [];
  const idx = indexability({
    blocked: input.blocked, status, error: fetch?.error ?? null, kind, url: input.url, canonicals, metaRobots, xRobots,
  });
  return {
    url: input.url,
    internal: input.internal,
    depth: input.depth,
    blocked: input.blocked,
    status,
    statusText: fetch?.statusText ?? null,
    contentType: fetch?.contentType ?? null,
    kind,
    size: fetch?.size ?? null,
    responseMs: fetch?.responseMs ?? null,
    redirectUrl: fetch?.redirectUrl ?? null,
    truncated: fetch?.truncated ?? false,
    error: fetch?.error ?? null,
    xRobots,
    isPage,
    titles: p?.titles ?? [],
    descriptions: p?.descriptions ?? [],
    h1: p?.h1 ?? [],
    h2: p?.h2 ?? [],
    canonicals,
    metaRobots,
    lang: p?.lang ?? null,
    wordCount: p?.wordCount ?? 0,
    metaRefresh: p?.metaRefresh ?? null,
    mixedContent: p ? hasMixedContent(input.url, p) : false,
    rendered: input.rendered,
    renderError: input.renderError,
    indexable: idx.indexable,
    indexReason: idx.indexReason,
    isHttp: input.shape.isHttp,
    urlLength: input.shape.urlLength,
    hasUppercase: input.shape.hasUppercase,
    hasUnderscore: input.shape.hasUnderscore,
    hasParams: input.shape.hasParams,
  };
}
