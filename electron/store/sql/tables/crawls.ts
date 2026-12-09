import type { TableDef } from "../tableDef";

export const crawlsDef: TableDef = {
  table: "crawls", fk: "crawl_id", children: [],
  cols: [
    { column: "name", path: "name", type: "text" },
    { column: "start_url", path: "startUrl", type: "text" },
    { column: "mode", path: "mode", type: "text" },
    { column: "status", path: "status", type: "text" },
    { column: "url_count", path: "urlCount", type: "int" },
    { column: "issue_count", path: "issueCount", type: "int" },
    { column: "started_at", path: "startedAt", type: "int" },
    { column: "finished_at", path: "finishedAt", type: "int" },
  ],
};
