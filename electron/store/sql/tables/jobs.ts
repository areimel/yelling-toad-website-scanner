import type { TableDef } from "../tableDef";

export const jobsDef: TableDef = {
  table: "jobs", fk: "job_id", children: [],
  cols: [
    { column: "start_url", path: "startUrl", type: "text" },
    { column: "mode", path: "mode", type: "text" },
    { column: "source", path: "source", type: "text" },
    { column: "schedule_id", path: "scheduleId", type: "text" },
    { column: "last_error", path: "lastError", type: "text" },
    { column: "outputs", path: "outputs", type: "json" },
  ],
};
