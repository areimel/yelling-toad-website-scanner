// The live issue rules: one pure predicate per `phase: "live"` issue in the catalogue. Pure: no electron.
import type { UrlFacts, RuleContext } from "../../shared/crawl/facts";
import { ISSUE_BY_ID, LIVE_ISSUE_IDS, THRESHOLDS, type LiveIssueId } from "../../shared/crawl/issues";
import { canonicalElsewhere, distinctCanonicals, hasNofollow, hasNoindex } from "./indexability";

type Rule = (f: UrlFacts, ctx: RuleContext) => boolean;

const between = (n: number | null, lo: number, hi: number): boolean => n !== null && n >= lo && n <= hi;
const hasText = (list: readonly string[]): boolean => list.some((s) => s.trim() !== "");
// Title and description length are judged on the first element (that is what a search engine shows).
const first = (list: readonly string[]): string => list[0]?.trim() ?? "";

/**
 * Every live rule, keyed by issue id: the compiler fails when an issue is added without one.
 * Page-content rules (titles, descriptions, headings, directives, canonicals, mixed content) need `isPage`
 * but not indexability, so a noindex page still gets its title issues; only thin_content also needs an
 * indexable page, as its catalogue help says. Response-code rules never fire on blocked URLs (no fetch).
 */
export const LIVE_RULES: Record<LiveIssueId, Rule> = {
  status_4xx: (f) => between(f.status, 400, 499),
  status_5xx: (f) => between(f.status, 500, 599),
  no_response: (f) => !f.blocked && (f.error !== null || f.status === null),
  redirect_3xx: (f) => between(f.status, 300, 399),
  blocked_robots: (f) => f.blocked,
  http_url: (f, ctx) => f.isHttp && ctx.startIsHttps,
  mixed_content: (f) => f.isPage && f.mixedContent,
  title_missing: (f) => f.isPage && !hasText(f.titles),
  title_multiple: (f) => f.isPage && new Set(f.titles).size > 1,
  title_long: (f) => f.isPage && first(f.titles).length > THRESHOLDS.titleMax,
  title_short: (f) => f.isPage && first(f.titles).length > 0 && first(f.titles).length < THRESHOLDS.titleMin,
  desc_missing: (f) => f.isPage && !hasText(f.descriptions),
  desc_long: (f) => f.isPage && first(f.descriptions).length > THRESHOLDS.descMax,
  desc_short: (f) => f.isPage && first(f.descriptions).length > 0 && first(f.descriptions).length < THRESHOLDS.descMin,
  h1_missing: (f) => f.isPage && !hasText(f.h1),
  h1_multiple: (f) => f.isPage && f.h1.length > 1,
  noindex: (f) => f.isPage && hasNoindex(f.metaRobots, f.xRobots),
  nofollow_page: (f) => f.isPage && hasNofollow(f.metaRobots, f.xRobots),
  canonicalised: (f) => f.isPage && canonicalElsewhere(f.url, f.canonicals) !== null,
  canonical_missing: (f) => f.isPage && f.canonicals.length === 0,
  canonical_multiple: (f) => f.isPage && distinctCanonicals(f.canonicals).length > 1,
  thin_content: (f) => f.isPage && f.indexable && f.wordCount < THRESHOLDS.thinWords,
  slow_response: (f) => f.responseMs !== null && f.responseMs > THRESHOLDS.slowMs,
  page_too_large: (f) => f.truncated,
  render_failed: (f) => f.renderError !== null,
  img_large: (f) => f.kind === "image" && between(f.status, 200, 299) && f.size !== null && f.size > THRESHOLDS.imageBytes,
  url_uppercase: (f) => f.hasUppercase,
  url_underscore: (f) => f.hasUnderscore,
  url_params: (f) => f.hasParams,
  url_long: (f) => f.urlLength > THRESHOLDS.urlMax,
};

/**
 * The live issues that fire for one URL, in catalogue order. Scope is honoured: an issue with scope "internal"
 * never fires for an external URL. A blocked URL was never fetched, so only blocked_robots can fire for it
 * (the URL view lists fetched pages only, and its shape issues would have no row to show).
 */
export function liveIssues(f: UrlFacts, ctx: RuleContext): LiveIssueId[] {
  if (f.blocked) return f.internal ? ["blocked_robots"] : [];
  return LIVE_ISSUE_IDS.filter((id) => (f.internal || ISSUE_BY_ID[id].scope === "any") && LIVE_RULES[id](f, ctx));
}
