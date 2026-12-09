// Test helper: an in-memory crawl database with the real schema and a small, legible set of rows.
import { DatabaseSync } from "node:sqlite";
import { CRAWL_MIGRATIONS } from "../../electron/engine/schema";
import { migrate } from "../../electron/store/sql/dbCore";

type Row = Record<string, string | number | null>;

/** Inserts one urls row; `o` uses the column names of the table. Defaults: internal, done, html, 200. */
export function addUrl(db: DatabaseSync, id: number, url: string, o: Row = {}): void {
  const row: Row = { id, url, host: new URL(url).host, internal: 1, state: 2, kind: "html", status: 200, ...o };
  row.crawled_at ??= 100 + id;
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO urls (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...Object.values(row));
}

/** Inserts a link row. Types: 0 a, 1 img, 2 canonical, 3 css, 4 js, 5 iframe, 6 redirect, 7 refresh. */
export function addLink(db: DatabaseSync, from: number, to: number, type: number, pos: number, o: Row = {}): void {
  db.prepare("INSERT INTO links (from_id, to_id, type, anchor, alt, nofollow, pos) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(from, to, type, o.anchor ?? null, o.alt ?? null, o.nofollow ?? 0, pos);
}

export function addIssue(db: DatabaseSync, issue: string, urlId: number, detail: string | null = null): void {
  db.prepare("INSERT INTO issues (issue, url_id, detail) VALUES (?, ?, ?)").run(issue, urlId, detail);
}

export function emptyCrawlDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  migrate(db, CRAWL_MIGRATIONS);
  return db;
}

const X = "https://example.com";

/**
 * 25 urls. Internal done: 1 home, 2 about, 3 about-copy, 4 no-title (null title), 5 gone (404), 6 -> 7 -> 8 (301, 301, 200),
 * 9 <-> 10 (redirect loop), 11 css, 12 png, 13 pdf, 15 dead (no response), 16-20 search decoys (a_b, aXb, 50%_off, 500, p\q).
 * 14 blocked (state 3). External done: 21 ok, 22 404, 23 timeout, 25 a png on a CDN. 24 is still queued.
 */
export function sampleCrawlDb(): DatabaseSync {
  const db = emptyCrawlDb();
  const page = { index_reason: "ok", indexable: 1 };
  addUrl(db, 1, `${X}/`, { ...page, title: "Home", title_len: 4, title_count: 1, meta_desc: "Welcome", h1: "Home", depth: 0, size: 5000, response_ms: 120, word_count: 300, inlinks: 2, lang: "en", content_type: "text/html", status_text: "OK" });
  addUrl(db, 2, `${X}/about`, { ...page, title: "About us", title_len: 8, title_count: 1, meta_desc: "About the team", h1: "About", depth: 1, found_from: 1, size: 4000, response_ms: 80, inlinks: 2 });
  addUrl(db, 3, `${X}/about-copy`, { ...page, title: "About us", title_len: 8, title_count: 1, depth: 1, found_from: 1, response_ms: 90 });
  addUrl(db, 4, `${X}/no-title`, { ...page, depth: 1, found_from: 1, response_ms: 1500, word_count: 50 });
  addUrl(db, 5, `${X}/gone`, { status: 404, status_text: "Not Found", indexable: 0, index_reason: "client_error", depth: 1, found_from: 1 });
  addUrl(db, 6, `${X}/r1`, { status: 301, kind: null, redirect_url: `${X}/r2`, redirect_to: 7, depth: 1, found_from: 1 });
  addUrl(db, 7, `${X}/r2`, { status: 301, kind: null, redirect_url: `${X}/final`, redirect_to: 8, depth: 2, found_from: 6 });
  addUrl(db, 8, `${X}/final`, { ...page, depth: 3, found_from: 7 });
  addUrl(db, 9, `${X}/loopA`, { status: 301, kind: null, redirect_url: `${X}/loopB`, redirect_to: 10, depth: 1, found_from: 1 });
  addUrl(db, 10, `${X}/loopB`, { status: 301, kind: null, redirect_url: `${X}/loopA`, redirect_to: 9, depth: 2, found_from: 9 });
  addUrl(db, 11, `${X}/style.css`, { kind: "css", size: 800, depth: 1, found_from: 1 });
  addUrl(db, 12, `${X}/pic.png`, { kind: "image", size: 200000, depth: 1, found_from: 1, inlinks: 1 });
  addUrl(db, 13, `${X}/doc.pdf`, { kind: "pdf", size: 3000, depth: 1, found_from: 1 });
  addUrl(db, 14, `${X}/private`, { state: 3, status: null, kind: null, indexable: 0, index_reason: "blocked_robots", depth: 1, found_from: 1 });
  addUrl(db, 15, `${X}/dead`, { status: null, kind: null, error: "dns", depth: 1, found_from: 1 });
  [["a_b", "16"], ["aXb", "17"], ["sale/50%_off", "18"], ["sale/500", "19"], ["p\\q", "20"]].forEach(([path], k) =>
    addUrl(db, 16 + k, `${X}/${path}`, { ...page, depth: 1, found_from: 1 }));
  addUrl(db, 21, "https://other.org/ok", { internal: 0, depth: 1, found_from: 1, content_type: "text/html", inlinks: 1 });
  addUrl(db, 22, "https://other.org/missing", { internal: 0, status: 404, depth: 1, found_from: 1 });
  addUrl(db, 23, "https://other.org/down", { internal: 0, status: null, kind: null, error: "timeout", depth: 1, found_from: 1 });
  addUrl(db, 24, `${X}/queued`, { state: 0, status: null, kind: null, crawled_at: null });
  addUrl(db, 25, "https://cdn.other.org/logo.png", { internal: 0, kind: "image", size: 5000, depth: 1, found_from: 2 });

  addIssue(db, "title_missing", 4);
  addIssue(db, "title_duplicate", 2, "About us");
  addIssue(db, "title_duplicate", 3, "About us");
  addIssue(db, "status_4xx", 5);
  for (const id of [6, 7, 9, 10]) addIssue(db, "redirect_3xx", id);
  addIssue(db, "blocked_robots", 14);
  addIssue(db, "no_response", 15);
  addIssue(db, "img_missing_alt", 12);
  addIssue(db, "img_large", 12);
  addIssue(db, "broken_internal_link", 1, `${X}/gone`);
  addIssue(db, "not_an_issue", 1);

  addLink(db, 1, 2, 0, 0, { anchor: "About" });
  addLink(db, 1, 3, 0, 1, { anchor: "Copy", nofollow: 1 });
  addLink(db, 1, 5, 0, 2, { anchor: "Gone" });
  addLink(db, 1, 12, 1, 3);
  addLink(db, 1, 11, 3, 4);
  addLink(db, 1, 21, 0, 5, { anchor: "Other" });
  addLink(db, 1, 1, 2, 6);
  addLink(db, 2, 1, 0, 0, { anchor: "Home" });
  addLink(db, 2, 12, 1, 1, { alt: "A picture" });
  addLink(db, 3, 2, 0, 0, { anchor: "Original" });
  db.prepare("INSERT INTO responses (url_id, headers) VALUES (1, ?), (2, ?)").run('[["content-type","text/html"],["server","toad"]]', "not json");
  return db;
}
