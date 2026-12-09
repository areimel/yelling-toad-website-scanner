// The SQL of the post-crawl analysis (analysis.ts runs it). One INSERT per post issue; `?1` is the issue id, bound
// by the runner from the POST_RULES key. Only constants are spliced into the text (column names, thresholds, link
// type numbers), never data. Pure: never imports electron.
//
// Cost notes (links is the big table, so every rule that touches it starts from the few matching urls rows and
// reaches links through links_to(to_id, type), never from a scan of links):
// - broken / link_to_redirect: urls (filtered) -> links_to -> urls by primary key.
// - duplicates: one window pass over urls; no self join.
// - redirects: a recursive CTE over urls rows that have redirect_to only, capped at CHAIN_CAP hops.
import { LINK_TYPE, URL_STATE } from "../../shared/crawl/facts";
import type { PostIssueId } from "../../shared/crawl/issues";
import { THRESHOLDS } from "../../shared/crawl/issues";

const INSERT = "INSERT INTO issues (issue, url_id, detail)";
const CHAIN_CAP = 20;
const PAGE = `p.internal = 1 AND p.kind = 'html' AND p.state = ${URL_STATE.done}`;
const OK_PAGE = `internal = 1 AND state = ${URL_STATE.done} AND kind = 'html' AND status BETWEEN 200 AND 299 AND indexable = 1`;

/** Distinct internal pages with an anchor link to each URL, self links out. Run as: zero all, then set. */
export const INLINKS_RESET = "UPDATE urls SET inlinks = 0 WHERE inlinks <> 0";
export const INLINKS_SET = `
UPDATE urls SET inlinks = c.n FROM (
  SELECT l.to_id AS to_id, COUNT(DISTINCT l.from_id) AS n
  FROM links l JOIN urls f ON f.id = l.from_id AND f.internal = 1
  WHERE l.type = ${LINK_TYPE.a} AND l.from_id <> l.to_id
  GROUP BY l.to_id) c
WHERE urls.id = c.to_id AND urls.inlinks <> c.n`;

/** A page, its first (lowest pos) link of a kind to a matching target, and that target's URL as the detail. */
function firstTarget(targetWhere: string): string {
  return `${INSERT}
SELECT ?1, from_id, target FROM (
  SELECT l.from_id AS from_id, t.url AS target, MIN(l.pos) AS pos
  FROM urls t CROSS JOIN links l ON l.to_id = t.id AND l.type = ${LINK_TYPE.a}
  CROSS JOIN urls p ON p.id = l.from_id
  WHERE ${targetWhere} AND ${PAGE}
  GROUP BY l.from_id)`;
}

const BROKEN = `t.state = ${URL_STATE.done} AND (t.status IS NULL OR t.status >= 400)`;

/** Pages sharing a non-empty `col` value with at least one other indexable page; detail = how many share it. */
function duplicates(col: "title" | "meta_desc" | "h1"): string {
  return `${INSERT}
SELECT ?1, id, n FROM (
  SELECT id, COUNT(*) OVER (PARTITION BY ${col}) AS n FROM urls
  WHERE ${OK_PAGE} AND ${col} IS NOT NULL AND ${col} <> '') WHERE n > 1`;
}

export const POST_RULES: Record<PostIssueId, string> = {
  // Heads of redirect chains only (URLs nothing else redirects to), so one chain gives one row. A final URL whose
  // own redirect target was not crawled (redirect_url set, redirect_to null) counts as one more hop.
  redirect_chain: `${INSERT}
WITH RECURSIVE chain(start, cur, hops) AS (
  SELECT u.id, u.redirect_to, 1 FROM urls u
  WHERE u.internal = 1 AND u.redirect_to IS NOT NULL
    AND u.id NOT IN (SELECT redirect_to FROM urls WHERE redirect_to IS NOT NULL)
  UNION ALL
  SELECT c.start, n.redirect_to, c.hops + 1 FROM chain c JOIN urls n ON n.id = c.cur
  WHERE n.redirect_to IS NOT NULL AND c.hops < ${CHAIN_CAP})
SELECT ?1, c.start, COALESCE(f.redirect_url, f.url)
FROM chain c JOIN urls f ON f.id = c.cur
WHERE f.redirect_to IS NULL AND c.hops + (f.redirect_url IS NOT NULL) >= ${THRESHOLDS.redirectChainHops}`,

  // Every member of a cycle: following redirect_to from it returns to it. Stops at the start, or at the cap.
  redirect_loop: `${INSERT}
WITH RECURSIVE walk(start, cur, hops) AS (
  SELECT u.id, u.redirect_to, 1 FROM urls u WHERE u.internal = 1 AND u.redirect_to IS NOT NULL
  UNION ALL
  SELECT w.start, n.redirect_to, w.hops + 1 FROM walk w JOIN urls n ON n.id = w.cur
  WHERE n.redirect_to IS NOT NULL AND w.cur <> w.start AND w.hops < ${CHAIN_CAP})
SELECT ?1, w.start, s.redirect_url FROM (SELECT DISTINCT start FROM walk WHERE cur = start) w JOIN urls s ON s.id = w.start`,

  broken_internal_link: firstTarget(`t.internal = 1 AND ${BROKEN}`),
  broken_external_link: firstTarget(`t.internal = 0 AND ${BROKEN}`),
  link_to_redirect: firstTarget(`t.internal = 1 AND t.state = ${URL_STATE.done} AND t.status BETWEEN 300 AND 399`),

  title_duplicate: duplicates("title"),
  desc_duplicate: duplicates("meta_desc"),
  h1_duplicate: duplicates("h1"),

  // A canonical that points elsewhere, at a fetched URL that is not a 200 or not indexable. Unfetched: not flagged.
  canonical_broken: `${INSERT}
SELECT ?1, p.id, p.canonical FROM urls p JOIN urls t ON t.url = p.canonical
WHERE ${PAGE} AND p.canonical <> '' AND p.canonical <> p.url
  AND t.state = ${URL_STATE.done} AND (t.status IS NOT 200 OR t.indexable IS NOT 1)`,

  // On the image URL; detail = the page with the lowest id that shows it without alt text.
  img_missing_alt: `${INSERT}
SELECT ?1, id, page FROM (
  SELECT i.id AS id, f.url AS page, MIN(l.from_id) AS first
  FROM urls i CROSS JOIN links l ON l.to_id = i.id AND l.type = ${LINK_TYPE.img}
  CROSS JOIN urls f ON f.id = l.from_id
  WHERE i.kind = 'image' AND (l.alt IS NULL OR l.alt = '')
  GROUP BY i.id)`,
};
