// The detail pane's reads: one URL in full, and its links in or out. Takes a DatabaseSync, never imports electron.
import type { DatabaseSync } from "node:sqlite";
import { ISSUE_IDS, isIssueId, type IssueId } from "../../../shared/crawl/issues";
import { clipSql } from "./viewSql";
import {
  LINK_KINDS, LINK_KIND_TYPES, LINK_TYPE, LINK_TYPE_NAMES, RESOURCE_KINDS, FETCH_ERROR_KINDS, INDEX_REASONS,
  type FetchErrorKind, type IndexReason, type LinkKind, type LinkRow, type LinksPage, type LinksQuery, type ResourceKind, type UrlDetail,
  type UrlStateValue,
} from "../../../shared/crawl/types";
import type { LinkTypeName } from "../../../shared/crawl/facts";

type Raw = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" ? v : typeof v === "bigint" ? Number(v) : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const bool = (v: unknown): boolean | null => (v === null || v === undefined ? null : Number(v) !== 0);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (list as readonly unknown[]).includes(v) ? (v as T) : null;

/** responses.headers JSON as [name, value] pairs; anything that is not that gives []. */
function parseHeaders(json: unknown): [string, string][] {
  if (typeof json !== "string") return [];
  try {
    const v: unknown = JSON.parse(json);
    if (!Array.isArray(v)) return [];
    return v.filter((p): p is [string, string] => Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string")
      .map((p) => [p[0], p[1]]);
  } catch {
    return [];
  }
}

const MAX_CHAIN = 20;

/** This URL, then each redirect hop (by redirect_to); at most 20 entries, stopping before a URL already listed. */
function redirectChain(db: DatabaseSync, first: Raw): UrlDetail["redirectChain"] {
  if (first.redirect_url === null && first.redirect_to === null) return [];
  const step = db.prepare("SELECT id, url, status, redirect_to FROM urls WHERE id = ?");
  const chain: UrlDetail["redirectChain"] = [{ url: first.url as string, status: num(first.status) }];
  const seen = new Set<number>([first.id as number]);
  let next = num(first.redirect_to);
  if (next === null && typeof first.redirect_url === "string") chain.push({ url: first.redirect_url, status: null });
  while (next !== null && chain.length < MAX_CHAIN && !seen.has(next)) {
    const row = step.get(next) as Raw | undefined;
    if (row === undefined) break;
    seen.add(next);
    chain.push({ url: row.url as string, status: num(row.status) });
    next = num(row.redirect_to);
  }
  return chain;
}

const URL_TEXT = ["url", "host", "status_text", "error", "content_type", "kind", "redirect_url", "title", "meta_desc", "h1", "h2",
  "canonical", "meta_robots", "x_robots", "index_reason", "lang"];
const URL_OTHER = ["id", "internal", "state", "depth", "found_from", "status", "size", "response_ms", "redirect_to", "title_len",
  "title_count", "desc_len", "desc_count", "h1_len", "h1_count", "h2_count", "canonical_count", "indexable", "word_count", "inlinks",
  "outlinks", "ext_outlinks", "rendered", "crawled_at"];
/** Every urls column, with the text ones clipped in SQL (a hostile 5 MB value is never read whole). */
const URL_SELECT = [...URL_OTHER.map((c) => `u.${c} AS ${c}`), ...URL_TEXT.map((c) => `${clipSql(`u.${c}`)} AS ${c}`)].join(", ");

/** Every field of one URL, its headers, its issue ids (catalogue order) and its redirect chain; null if no such id. */
export function queryUrl(db: DatabaseSync, urlId: number): UrlDetail | null {
  const r = db.prepare(`SELECT ${URL_SELECT}, ${clipSql("f.url")} AS found_from_url FROM urls u LEFT JOIN urls f ON f.id = u.found_from WHERE u.id = ?`)
    .get(urlId) as Raw | undefined;
  if (r === undefined) return null;
  const headers = db.prepare("SELECT headers FROM responses WHERE url_id = ?").get(urlId) as Raw | undefined;
  const have = new Set((db.prepare("SELECT issue FROM issues WHERE url_id = ?").all(urlId) as Raw[]).map((x) => x.issue));
  const issues: IssueId[] = ISSUE_IDS.filter((id) => have.has(id) && isIssueId(id));
  return {
    id: r.id as number, url: r.url as string, host: r.host as string, internal: Number(r.internal) !== 0,
    state: Number(r.state) as UrlStateValue, depth: num(r.depth), foundFrom: num(r.found_from), foundFromUrl: str(r.found_from_url),
    status: num(r.status), statusText: str(r.status_text), error: oneOf<FetchErrorKind>(FETCH_ERROR_KINDS, r.error),
    contentType: str(r.content_type), kind: oneOf<ResourceKind>(RESOURCE_KINDS, r.kind), size: num(r.size),
    responseMs: num(r.response_ms), redirectUrl: str(r.redirect_url), redirectTo: num(r.redirect_to),
    title: str(r.title), titleLen: num(r.title_len), titleCount: num(r.title_count),
    metaDesc: str(r.meta_desc), descLen: num(r.desc_len), descCount: num(r.desc_count),
    h1: str(r.h1), h1Len: num(r.h1_len), h1Count: num(r.h1_count), h2: str(r.h2), h2Count: num(r.h2_count),
    canonical: str(r.canonical), canonicalCount: num(r.canonical_count), metaRobots: str(r.meta_robots), xRobots: str(r.x_robots),
    indexable: bool(r.indexable), indexReason: oneOf<IndexReason>(INDEX_REASONS, r.index_reason),
    wordCount: num(r.word_count), lang: str(r.lang), inlinks: num(r.inlinks) ?? 0, outlinks: num(r.outlinks) ?? 0,
    extOutlinks: num(r.ext_outlinks) ?? 0, rendered: Number(r.rendered) !== 0, crawledAt: num(r.crawled_at),
    headers: parseHeaders(headers?.headers), issues, redirectChain: redirectChain(db, r),
  };
}

/** `= 0` for one type (lets links_from give page order and links_to narrow in one index range), else IN (...). */
export function typeClause(kind: LinkKind): string {
  const t = LINK_KIND_TYPES[kind].map((n) => LINK_TYPE[n]);
  return t.length === 1 ? `l.type = ${t[0]}` : `l.type IN (${t.join(", ")})`;
}

/** The links of one URL: `out` is what it links to (page order), `in` the pages linking to it (by source address). */
export function queryLinks(db: DatabaseSync, q: Omit<LinksQuery, "crawlId">): LinksPage {
  if (!(LINK_KINDS as readonly string[]).includes(q.kind)) throw new Error("Invalid link kind");
  if (q.dir !== "in" && q.dir !== "out") throw new Error("Invalid link direction");
  const [mine, other] = q.dir === "out" ? ["from_id", "to_id"] : ["to_id", "from_id"];
  const order = q.dir === "out" ? "l.pos ASC, o.id ASC" : "o.url COLLATE NOCASE ASC, l.pos ASC, o.id ASC";
  const from = `FROM links l JOIN urls o ON o.id = l.${other} WHERE l.${mine} = ? AND ${typeClause(q.kind)}`;
  const limit = Math.min(500, Math.max(1, Math.trunc(q.limit)));
  const offset = Math.max(0, Math.trunc(q.offset));
  const total = (db.prepare(`SELECT COUNT(*) AS n ${from}`).get(q.urlId) as { n: number }).n;
  const raw = db.prepare(
    `SELECT o.id AS id, ${clipSql("o.url")} AS url, o.status AS status, o.internal AS internal, l.type AS type,
       ${clipSql("l.anchor")} AS anchor, ${clipSql("l.alt")} AS alt, l.nofollow AS nofollow, l.pos AS pos ${from} ORDER BY ${order} LIMIT ? OFFSET ?`,
  ).all(q.urlId, limit, offset) as Raw[];
  const rows: LinkRow[] = raw.map((r) => ({
    urlId: r.id as number, url: r.url as string, status: num(r.status), internal: Number(r.internal) !== 0,
    type: LINK_TYPE_NAMES.find((name) => LINK_TYPE[name] === Number(r.type)) ?? "a",
    anchor: str(r.anchor), alt: str(r.alt), nofollow: Number(r.nofollow) !== 0, pos: Number(r.pos),
  }));
  return { total, rows };
}
