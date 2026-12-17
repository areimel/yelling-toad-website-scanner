// Test helper for the engine and worker tests: what a full crawl of the fixture site (scripts/lib/fixtureSite.mjs)
// must produce, and readers that turn a crawl file into path-keyed sets.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { NO_OUTPUTS } from "../../shared/crawl/outputs";
import { DEFAULT_FETCH_TYPES } from "../../shared/crawl/fetchTypes";
import type { CrawlConfig } from "../../shared/crawl/types";
import { CRAWL_MIGRATIONS } from "../../electron/engine/schema";
import { openDatabase } from "../../electron/store/sql/dbOpen";

export const TEST_CONFIG: CrawlConfig = {
  concurrency: 4, delayMs: 0, respectRobots: true, userAgent: "YellingToad-test", maxUrls: 0, maxDepth: 0,
  checkExternal: true, followNofollow: false, subdomains: false, timeoutMs: 5000, renderWaitMs: 0, fetchTypes: { ...DEFAULT_FETCH_TYPES, extensions: [] }, outputs: NO_OUTPUTS,
};

/** Internal URLs a default crawl fetches (state done). */
export const DONE_INTERNAL = [
  "/", "/about", "/about-copy", "/no-title", "/long-title", "/no-desc", "/multi-h1", "/multi-title", "/no-h1", "/r301",
  "/chain1", "/chain2", "/loopA", "/loopB", "/gone", "/err", "/slow", "/big", "/noindex", "/xrobots", "/canon-other",
  "/multi-canon", "/thin", "/nofollow", "/img-noalt", "/assets", "/latin1", "/meta-charset", "/base-href",
  "/sub/page", "/links", "/UPPER", "/under_score", "/params?a=1&b=2", "/js-page", "/hostile",
].sort();
/** Files a default crawl finds but never requests: recorded, state 3, with a kind hint. */
export const UNFETCHED_FILES: Record<string, string> = {
  "/big.png": "image", "/small.png": "image", "/style.css": "css", "/app.js": "js", "/doc.pdf": "pdf",
  "/clip.mp4": "other", "/font.woff2": "other", "/files.zip": "other",
};
export const DONE_EXTERNAL = ["ext:/ext-404", "ext:/ext-ok", "ext:/head-405"];

/** Every issue a default crawl (HTML cap below bigBytes, slowMs under 1 s) must record; any other URL has none. */
export const EXPECTED_ISSUES: Record<string, string[]> = {
  "/": ["broken_external_link", "broken_internal_link", "link_to_redirect"],
  "/about": ["desc_duplicate", "title_duplicate"],
  "/about-copy": ["desc_duplicate", "title_duplicate"],
  "/no-title": ["title_missing"],
  "/multi-title": ["title_multiple"],
  "/long-title": ["title_long"],
  "/no-desc": ["desc_missing"],
  "/no-h1": ["h1_missing"],
  "/multi-h1": ["h1_multiple"],
  "/thin": ["thin_content"],
  "/noindex": ["noindex"],
  "/xrobots": ["noindex"],
  "/nofollow": ["nofollow_page"],
  "/canon-other": ["canonicalised"],
  "/multi-canon": ["canonical_multiple"],
  "/r301": ["redirect_3xx"],
  "/chain1": ["redirect_3xx", "redirect_chain"],
  "/chain2": ["redirect_3xx"],
  "/loopA": ["redirect_3xx", "redirect_loop", "url_uppercase"],
  "/loopB": ["redirect_3xx", "redirect_loop", "url_uppercase"],
  "/gone": ["status_4xx"],
  "/err": ["status_5xx"],
  "/big": ["page_too_large"],
  "/big.png": ["img_missing_alt"],
  "/latin1": ["desc_missing", "title_short"],
  "/meta-charset": ["title_short"],
  "/UPPER": ["url_uppercase"],
  "/under_score": ["url_underscore"],
  "/params?a=1&b=2": ["url_params"],
  "/private/x": ["blocked_robots"],
};

export function tempDbPath(): string {
  return join(mkdtempSync(join(tmpdir(), "yt-engine-")), "crawl.db");
}

export function openCrawlDb(path: string, readOnly = false): DatabaseSync {
  return openDatabase(path, {
    migrations: CRAWL_MIGRATIONS, quickCheck: false, onDamage: "throw", now: Date.now, warn: () => undefined, readOnly,
  }).db;
}

export interface UrlRowView { path: string; id: number; state: number; status: number | null; internal: number; rendered: number; inlinks: number; error: string | null }

/** Reads a crawl file into path-keyed rows ("ext:" prefix for the external host). */
export function readCrawl(path: string, site: { url: string; external: string }) {
  const db = openCrawlDb(path, true);
  try {
    const rel = (u: string) => (u.startsWith(site.url) ? u.slice(site.url.length) : u.startsWith(site.external) ? "ext:" + u.slice(site.external.length) : u);
    const urls = (db.prepare("SELECT id, url, state, status, internal, rendered, inlinks, error FROM urls").all() as unknown as (UrlRowView & { url: string })[])
      .map((r) => ({ ...r, path: rel(r.url) }));
    const byId = new Map(urls.map((u) => [u.id, u.path]));
    const issues: Record<string, string[]> = {};
    for (const r of db.prepare("SELECT issue, url_id FROM issues ORDER BY issue").all() as { issue: string; url_id: number }[]) {
      const p = byId.get(r.url_id) ?? `#${r.url_id}`;
      (issues[p] ??= []).push(r.issue);
    }
    const meta = Object.fromEntries((db.prepare("SELECT key, value FROM meta").all() as { key: string; value: string }[]).map((r) => [r.key, r.value]));
    const links = db.prepare("SELECT from_id, to_id, type FROM links").all() as { from_id: number; to_id: number; type: number }[];
    const row = (p: string) => urls.find((u) => u.path === p);
    const paths = (pred: (u: UrlRowView) => boolean) => urls.filter(pred).map((u) => u.path).sort();
    return { urls, issues, meta, links, row, paths };
  } finally {
    db.close();
  }
}

/** url -> "state/status" and url -> issues, comparable across two crawls of the same site. */
export function summary(c: ReturnType<typeof readCrawl>) {
  const states = Object.fromEntries(c.urls.map((u) => [u.path, `${u.state}/${u.status}/${u.error}`]));
  return { states, issues: c.issues };
}
