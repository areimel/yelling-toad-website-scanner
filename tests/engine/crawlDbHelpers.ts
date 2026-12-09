// Test helper: an in-memory crawl database with the real schema, and direct row inserts with sensible defaults.
import { DatabaseSync } from "node:sqlite";
import { LINK_TYPE } from "../../shared/crawl/facts";
import type { LinkTypeName } from "../../shared/crawl/facts";
import { CRAWL_MIGRATIONS } from "../../electron/engine/schema";
import { migrate } from "../../electron/store/sql/dbCore";

export type UrlRow = Record<string, string | number | null>;
export interface LinkExtra { anchor?: string | null; alt?: string | null; nofollow?: number; pos?: number }

export interface CrawlTestDb {
  db: DatabaseSync;
  /** Inserts a urls row (column names as in the table) over the defaults of an internal, done, indexable 200 page. */
  addUrl(partial?: UrlRow): number;
  /** Inserts a links row; `type` is a LINK_TYPE name or number. `pos` defaults to a rising counter. */
  addLink(from: number, to: number, type?: LinkTypeName | number, extra?: LinkExtra): void;
  /** Issue rows as "issue:url_id:detail" strings, sorted. */
  issueRows(issue?: string): string[];
}

export function createCrawlDb(): CrawlTestDb {
  const db = new DatabaseSync(":memory:");
  migrate(db, CRAWL_MIGRATIONS);
  let n = 0;
  let pos = 0;
  const addLinkStmt = db.prepare("INSERT INTO links (from_id, to_id, type, anchor, alt, nofollow, pos) VALUES (?, ?, ?, ?, ?, ?, ?)");
  return {
    db,
    addUrl(partial = {}) {
      n += 1;
      const row: UrlRow = {
        url: `https://example.com/p${n}`, host: "example.com", internal: 1, state: 2, depth: 1, status: 200,
        content_type: "text/html", kind: "html", indexable: 1, index_reason: "ok", ...partial,
      };
      const cols = Object.keys(row);
      const sql = `INSERT INTO urls (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`;
      return Number(db.prepare(sql).run(...Object.values(row)).lastInsertRowid);
    },
    addLink(from, to, type = "a", extra = {}) {
      const t = typeof type === "number" ? type : LINK_TYPE[type];
      pos += 1;
      addLinkStmt.run(from, to, t, extra.anchor ?? null, extra.alt ?? null, extra.nofollow ?? 0, extra.pos ?? pos);
    },
    issueRows(issue) {
      const rows = db.prepare("SELECT issue, url_id, detail FROM issues WHERE (?1 IS NULL OR issue = ?1) ORDER BY issue, url_id")
        .all(issue ?? null) as { issue: string; url_id: number; detail: unknown }[];
      return rows.map((r) => `${r.issue}:${r.url_id}:${r.detail}`);
    },
  };
}
