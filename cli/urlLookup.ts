// Finding a URL in a crawl from what a person types: a numeric urls.id, a full address, or a path on the crawl's site.
// Pure (a DatabaseSync and strings); the address is looked up the way the engine stored it (normalizeUrl).
import type { DatabaseSync } from "node:sqlite";
import { normalizeUrl } from "../electron/engine/urlNorm";
import { originOf } from "../shared/crawl/cellFormat";

const DIGITS = /^\d{1,15}$/;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

const withToggledSlash = (href: string): string => {
  try {
    const u = new URL(href);
    if (u.search !== "" || u.pathname === "/") return href;
    u.pathname = u.pathname.endsWith("/") ? u.pathname.slice(0, -1) : `${u.pathname}/`;
    return u.href;
  } catch {
    return href;
  }
};

/**
 * The addresses to try, best first: the input normalised as given (a scheme-less one against the start URL's origin,
 * or as `https://<input>`), each also with the trailing slash toggled. At most a handful, no duplicates.
 */
export function addressCandidates(startUrl: string, input: string): string[] {
  const base = originOf(startUrl);
  const first: (string | null)[] = [];
  if (HAS_SCHEME.test(input)) first.push(normalizeUrl(input));
  else {
    const pathLike = /^[/?#]/.test(input);
    if (!pathLike) first.push(normalizeUrl(`https://${input}`));
    if (base !== null) first.push(normalizeUrl(input, `${base}/`));
  }
  const out: string[] = [];
  for (const href of first) {
    if (href === null) continue;
    for (const c of [href, withToggledSlash(href)]) if (!out.includes(c)) out.push(c);
  }
  return out;
}

/** The urls.id for `input` (digits: that id, unchecked; else an exact address match), or null. One parameterised query. */
export function findUrlId(db: DatabaseSync, startUrl: string, input: string): number | null {
  const text = input.trim();
  if (DIGITS.test(text)) return Number(text);
  const candidates = addressCandidates(startUrl, text);
  if (candidates.length === 0) return null;
  const rows = db.prepare(`SELECT id, url FROM urls WHERE url IN (${candidates.map(() => "?").join(", ")})`)
    .all(...candidates) as { id: number; url: string }[];
  for (const c of candidates) {
    const hit = rows.find((r) => r.url === c);
    if (hit) return hit.id;
  }
  return null;
}
