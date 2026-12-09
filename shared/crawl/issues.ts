// The issue catalogue: one entry per check. `live` issues are decided per URL by issueRules.ts while crawling;
// `post` issues are computed by analysis.ts in SQL after the crawl. An issue row is (issue, url_id, detail).
//
// Where an issue is recorded:
// - `scope: "internal"` issues are only ever recorded on internal URLs; `scope: "any"` also on external ones.
//   External targets get no response-code issues: the External view's status predicates (4xx, 5xx, unreachable)
//   are where broken external targets show.
// - `broken_internal_link` and `broken_external_link` are recorded on the internal page that has the link (one row
//   per page; detail = the first broken target). Both live in the `response` view, which shows internal pages.
// - `img_missing_alt` is recorded on the image URL (when some img link to it has a NULL or empty alt).
import type { Severity } from "./types";
import type { ViewId } from "./views";

export const ISSUE_GROUPS = [
  { id: "response", label: "Response codes" },
  { id: "security", label: "Security" },
  { id: "titles", label: "Page titles" },
  { id: "descriptions", label: "Meta descriptions" },
  { id: "headings", label: "Headings" },
  { id: "directives", label: "Directives" },
  { id: "canonicals", label: "Canonicals" },
  { id: "content", label: "Content" },
  { id: "images", label: "Images" },
  { id: "url", label: "URLs" },
] as const;
export type IssueGroup = (typeof ISSUE_GROUPS)[number]["id"];

export const SEVERITIES: readonly { id: Severity; label: string }[] = [
  { id: "error", label: "Errors" },
  { id: "warning", label: "Warnings" },
  { id: "notice", label: "Notices" },
];

export const THRESHOLDS = {
  titleMax: 60,
  titleMin: 30,
  descMax: 155,
  descMin: 70,
  thinWords: 200,
  slowMs: 1000,
  imageBytes: 102_400,
  urlMax: 115,
  redirectChainHops: 2,    // redirect_chain from this many hops
} as const;

interface IssueShape {
  id: string;
  severity: Severity;
  group: IssueGroup;
  label: string;
  help: string;
  view: ViewId;
  phase: "live" | "post";
  scope: "internal" | "any";
}

const ISSUE_LIST = [
  // Response codes
  { id: "status_4xx", severity: "error", group: "response", view: "response", phase: "live", scope: "internal", label: "Internal client error (4xx)", help: "These pages return a 4xx status such as 404; fix or remove the links to them, or redirect them to a working page." },
  { id: "status_5xx", severity: "error", group: "response", view: "response", phase: "live", scope: "internal", label: "Internal server error (5xx)", help: "The server failed while answering these pages; check the server logs and fix the error." },
  { id: "no_response", severity: "error", group: "response", view: "response", phase: "live", scope: "internal", label: "Internal no response", help: "These addresses gave no response at all (DNS, connection, TLS or timeout); check the host is up and reachable." },
  { id: "redirect_3xx", severity: "notice", group: "response", view: "response", phase: "live", scope: "internal", label: "Internal redirect (3xx)", help: "These addresses redirect elsewhere; that is fine, but link to the final address where you can." },
  { id: "redirect_chain", severity: "warning", group: "response", view: "response", phase: "post", scope: "internal", label: "Redirect chain", help: "These redirects go through two or more hops; point them straight at the final address." },
  { id: "redirect_loop", severity: "error", group: "response", view: "response", phase: "post", scope: "internal", label: "Redirect loop", help: "These redirects come back to an address already in the chain, so they never end; break the loop." },
  { id: "broken_internal_link", severity: "error", group: "response", view: "response", phase: "post", scope: "internal", label: "Links to broken internal pages", help: "These pages link to internal addresses that return an error or no response; fix or remove those links." },
  { id: "broken_external_link", severity: "warning", group: "response", view: "response", phase: "post", scope: "internal", label: "Links to broken external pages", help: "These pages link to other sites' addresses that return an error or no response; update or remove those links." },
  { id: "link_to_redirect", severity: "notice", group: "response", view: "response", phase: "post", scope: "internal", label: "Links to redirects", help: "These pages link to an address that redirects; link to the final address instead." },
  { id: "blocked_robots", severity: "notice", group: "response", view: "response", phase: "live", scope: "internal", label: "Blocked by robots.txt", help: "robots.txt stops crawlers from fetching these addresses; check that is what you want." },
  // Security
  { id: "http_url", severity: "warning", group: "security", view: "url", phase: "live", scope: "internal", label: "HTTP address on an HTTPS site", help: "These internal addresses use plain http while the site starts on https; serve and link them over https." },
  { id: "mixed_content", severity: "warning", group: "security", view: "url", phase: "live", scope: "internal", label: "Mixed content", help: "These https pages load images, styles, scripts or frames over http; load them over https." },
  // Titles
  { id: "title_missing", severity: "error", group: "titles", view: "titles", phase: "live", scope: "internal", label: "Title missing", help: "These pages have no title or an empty one; give each page a unique, descriptive title." },
  { id: "title_multiple", severity: "warning", group: "titles", view: "titles", phase: "live", scope: "internal", label: "Multiple titles", help: "These pages have more than one title element; keep exactly one." },
  { id: "title_duplicate", severity: "warning", group: "titles", view: "titles", phase: "post", scope: "internal", label: "Duplicate title", help: "Several indexable pages share this title; give each page its own." },
  { id: "title_long", severity: "notice", group: "titles", view: "titles", phase: "live", scope: "internal", label: "Title over 60 characters", help: "Search results may cut these titles short; put the important words first or shorten them." },
  { id: "title_short", severity: "notice", group: "titles", view: "titles", phase: "live", scope: "internal", label: "Title under 30 characters", help: "These titles may be too short to describe the page; consider making them more descriptive." },
  // Meta descriptions
  { id: "desc_missing", severity: "warning", group: "descriptions", view: "descriptions", phase: "live", scope: "internal", label: "Meta description missing", help: "These pages have no meta description; write a short summary so search results show your words." },
  { id: "desc_duplicate", severity: "warning", group: "descriptions", view: "descriptions", phase: "post", scope: "internal", label: "Duplicate meta description", help: "Several indexable pages share this meta description; write one for each page." },
  { id: "desc_long", severity: "notice", group: "descriptions", view: "descriptions", phase: "live", scope: "internal", label: "Description over 155 characters", help: "Search results may cut these descriptions short; shorten them." },
  { id: "desc_short", severity: "notice", group: "descriptions", view: "descriptions", phase: "live", scope: "internal", label: "Description under 70 characters", help: "These descriptions may be too short to be useful; say a little more about the page." },
  // Headings
  { id: "h1_missing", severity: "warning", group: "headings", view: "headings", phase: "live", scope: "internal", label: "H1 missing", help: "These pages have no h1 heading; add one that says what the page is about." },
  { id: "h1_multiple", severity: "notice", group: "headings", view: "headings", phase: "live", scope: "internal", label: "Multiple H1s", help: "These pages have more than one h1 heading; consider keeping one main heading." },
  { id: "h1_duplicate", severity: "notice", group: "headings", view: "headings", phase: "post", scope: "internal", label: "Duplicate H1", help: "Several indexable pages share this h1 heading; make each page's heading distinct." },
  // Directives
  { id: "noindex", severity: "warning", group: "directives", view: "directives", phase: "live", scope: "internal", label: "Noindex", help: "A meta robots tag or X-Robots-Tag header keeps these pages out of search results; check that is intended." },
  { id: "nofollow_page", severity: "notice", group: "directives", view: "directives", phase: "live", scope: "internal", label: "Nofollow page", help: "These pages tell search engines not to follow any of their links; check that is intended." },
  // Canonicals
  { id: "canonicalised", severity: "notice", group: "canonicals", view: "canonicals", phase: "live", scope: "internal", label: "Canonicalised", help: "These pages name a different address as canonical, so search engines index that one instead." },
  { id: "canonical_missing", severity: "notice", group: "canonicals", view: "canonicals", phase: "live", scope: "internal", label: "Canonical missing", help: "These pages have no canonical link; adding a self-referencing one avoids duplicate addresses." },
  { id: "canonical_multiple", severity: "warning", group: "canonicals", view: "canonicals", phase: "live", scope: "internal", label: "Multiple canonicals", help: "These pages name more than one canonical address, so search engines may ignore them all; keep one." },
  { id: "canonical_broken", severity: "warning", group: "canonicals", view: "canonicals", phase: "post", scope: "internal", label: "Canonical to a non-200 page", help: "The canonical address of these pages redirects, errors or was not reachable; point it at a working page." },
  // Content
  { id: "thin_content", severity: "notice", group: "content", view: "internal", phase: "live", scope: "internal", label: "Under 200 words", help: "These indexable pages have little text; check they offer enough to be worth ranking." },
  { id: "slow_response", severity: "warning", group: "content", view: "internal", phase: "live", scope: "internal", label: "Slow response (over 1 s)", help: "The server took over a second to start answering; look at caching and server performance." },
  { id: "page_too_large", severity: "notice", group: "content", view: "internal", phase: "live", scope: "internal", label: "HTML over the size cap", help: "These pages' HTML was larger than the crawler reads, so only the start was checked; make the pages smaller." },
  { id: "render_failed", severity: "warning", group: "content", view: "internal", phase: "live", scope: "internal", label: "Rendering failed", help: "These pages could not be rendered, so only their raw HTML was checked; open them to see what goes wrong." },
  // Images
  { id: "img_missing_alt", severity: "warning", group: "images", view: "images", phase: "post", scope: "any", label: "Image missing alt text", help: "Some pages show this image without alt text; describe it for screen readers and search engines." },
  { id: "img_large", severity: "notice", group: "images", view: "images", phase: "live", scope: "any", label: "Image over 100 KB", help: "These images are large and slow pages down; compress or resize them." },
  // URL
  { id: "url_uppercase", severity: "notice", group: "url", view: "url", phase: "live", scope: "internal", label: "Uppercase in address", help: "These addresses have uppercase letters in the path, which can create duplicates; prefer lowercase." },
  { id: "url_underscore", severity: "notice", group: "url", view: "url", phase: "live", scope: "internal", label: "Underscores in address", help: "These addresses use underscores; hyphens are the usual word separator in addresses." },
  { id: "url_params", severity: "notice", group: "url", view: "url", phase: "live", scope: "internal", label: "Query parameters", help: "These addresses carry query parameters, which can create many versions of one page; check they are needed." },
  { id: "url_long", severity: "notice", group: "url", view: "url", phase: "live", scope: "internal", label: "Address over 115 characters", help: "These addresses are long; shorter, readable addresses are easier to share and understand." },
] as const satisfies readonly IssueShape[];

type IssueEntry = (typeof ISSUE_LIST)[number];
export type IssueId = IssueEntry["id"];
export type LiveIssueId = Extract<IssueEntry, { phase: "live" }>["id"];
export type PostIssueId = Extract<IssueEntry, { phase: "post" }>["id"];

export interface IssueDef extends IssueShape { id: IssueId }

/** The catalogue, in display order (grouped as ISSUE_GROUPS). */
export const ISSUES: readonly IssueDef[] = ISSUE_LIST;
export const ISSUE_IDS: readonly IssueId[] = ISSUE_LIST.map((i) => i.id);
export const ISSUE_BY_ID = Object.fromEntries(ISSUE_LIST.map((i) => [i.id, i])) as Record<IssueId, IssueDef>;
export const LIVE_ISSUE_IDS: readonly LiveIssueId[] = ISSUE_LIST.filter((i): i is Extract<IssueEntry, { phase: "live" }> => i.phase === "live").map((i) => i.id);
export const POST_ISSUE_IDS: readonly PostIssueId[] = ISSUE_LIST.filter((i): i is Extract<IssueEntry, { phase: "post" }> => i.phase === "post").map((i) => i.id);

export const isIssueId = (x: unknown): x is IssueId => typeof x === "string" && Object.hasOwn(ISSUE_BY_ID, x);
