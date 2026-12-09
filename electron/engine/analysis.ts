// The post-crawl analysis: recount inlinks, then rebuild every post issue from SQL. Runs in the worker after
// fetching ends (and again after a resumed crawl ends). Idempotent: it deletes what it will rebuild, so a second
// run gives the same rows. Pure: takes a DatabaseSync, never imports electron.
//
// One transaction for the whole run: the main process reads the file through a second WAL connection, so readers
// never block and always see either the old analysis or the new one, never a half-built one; and a crash leaves
// the previous rows. The cost is one longer write lock, a few seconds at most, and no one else writes then.
import type { DatabaseSync } from "node:sqlite";
import { POST_ISSUE_IDS } from "../../shared/crawl/issues";
import { transaction } from "../store/sql/dbCore";
import { INLINKS_RESET, INLINKS_SET, POST_RULES } from "./analysisSql";

export { POST_RULES };

export interface AnalysisOptions {
  /** Called before each step: "inlinks", then each post issue id. */
  onStep?(name: string): void;
}

/** Returns the total number of issue rows afterwards (live and post). */
export function runAnalysis(db: DatabaseSync, o: AnalysisOptions = {}): { issues: number } {
  return transaction(db, () => {
    o.onStep?.("inlinks");
    db.exec(INLINKS_RESET);
    db.exec(INLINKS_SET);
    const del = db.prepare("DELETE FROM issues WHERE issue = ?");
    for (const id of POST_ISSUE_IDS) {
      o.onStep?.(id);
      del.run(id);
      db.prepare(POST_RULES[id]).run(id);
    }
    const row = db.prepare("SELECT COUNT(*) AS n FROM issues").get() as { n: number };
    return { issues: row.n };
  });
}
