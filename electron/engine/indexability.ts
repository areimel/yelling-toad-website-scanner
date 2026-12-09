// Indexability: can a search engine index this URL, and if not, why. Pure: no electron, Node built-ins only.
import type { IndexReason, ResourceKind } from "../../shared/crawl/facts";
import { normalizeUrl } from "./urlNorm";

/** The user-agent token this crawler answers to in robots directives (compared lowercase). */
const OUR_TOKEN = "yellingtoad";

/** Directive names that take a value after a colon; a prefix before the colon is only a user agent when it is not one of these. */
const VALUE_DIRECTIVES = new Set(["unavailable_after", "max-snippet", "max-image-preview", "max-video-preview"]);

/**
 * Directive tokens from every X-Robots-Tag header. A value may start with a user-agent token
 * ("googlebot: noindex, nofollow"): the whole value is then kept only when that token is our own
 * ("yellingtoad"); unscoped values are always kept. Tokens are lowercased, trimmed and de-duplicated.
 */
export function xRobotsTokens(headers: [string, string][]): string[] {
  const out = new Set<string>();
  for (const [name, raw] of headers) {
    if (name.toLowerCase() !== "x-robots-tag") continue;
    let value = raw.toLowerCase().trim();
    const m = /^([a-z0-9_.-]+)\s*:\s*(.*)$/.exec(value);
    if (m && !VALUE_DIRECTIVES.has(m[1])) {
      if (m[1] !== OUR_TOKEN) continue;
      value = m[2];
    }
    for (const part of value.split(",")) {
      const token = part.trim();
      if (token !== "") out.add(token);
    }
  }
  return [...out];
}

function hasToken(lists: readonly string[][], wanted: readonly string[]): boolean {
  return lists.some((list) => list.some((t) => wanted.includes(t.trim().toLowerCase())));
}

/** True when a meta robots or X-Robots-Tag token list says "noindex" or "none". */
export function hasNoindex(metaRobots: readonly string[], xRobots: readonly string[]): boolean {
  return hasToken([[...metaRobots], [...xRobots]], ["noindex", "none"]);
}

/** True when a meta robots token list says "nofollow" or "none". */
export function hasNofollow(metaRobots: readonly string[], xRobots: readonly string[] = []): boolean {
  return hasToken([[...metaRobots], [...xRobots]], ["nofollow", "none"]);
}

/** The distinct canonical addresses, compared after normalisation (an unparseable one is kept as written). */
export function distinctCanonicals(canonicals: readonly string[]): string[] {
  return [...new Set(canonicals.map((c) => normalizeUrl(c) ?? c))];
}

/** The canonical address when the page names exactly one and it differs from `url`; otherwise null. */
export function canonicalElsewhere(url: string, canonicals: readonly string[]): string | null {
  const distinct = distinctCanonicals(canonicals);
  if (distinct.length !== 1) return null;
  return distinct[0] === (normalizeUrl(url) ?? url) ? null : distinct[0];
}

export interface IndexabilityInput {
  blocked: boolean;
  status: number | null;
  error: unknown | null;
  kind: ResourceKind;
  url: string;
  canonicals: string[];
  metaRobots: string[];
  xRobots: string[];
}

/**
 * Decide indexability. Reasons are checked in this order: blocked_robots, no_response (an error or no status),
 * redirect (3xx), client_error (4xx), server_error (5xx), non_html, noindex, canonicalised, else ok.
 * Non-HTML resources (images, PDFs, scripts) are simply not judged: they report indexable false with the
 * reason non_html, which the rules treat as "not a page" rather than as a problem.
 */
export function indexability(input: IndexabilityInput): { indexable: boolean; indexReason: IndexReason } {
  const no = (indexReason: IndexReason) => ({ indexable: false, indexReason });
  if (input.blocked) return no("blocked_robots");
  const { status } = input;
  if (input.error !== null || status === null) return no("no_response");
  if (status >= 300 && status < 400) return no("redirect");
  if (status >= 400 && status < 500) return no("client_error");
  if (status >= 500) return no("server_error");
  if (input.kind !== "html") return no("non_html");
  if (hasNoindex(input.metaRobots, input.xRobots)) return no("noindex");
  if (canonicalElsewhere(input.url, input.canonicals) !== null) return no("canonicalised");
  return { indexable: true, indexReason: "ok" };
}
