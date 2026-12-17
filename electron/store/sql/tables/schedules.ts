import type { TableDef } from "../tableDef";

export const schedulesDef: TableDef = {
  table: "schedules", fk: "schedule_id", children: [],
  cols: [
    { column: "name", path: "name", type: "text" },
    { column: "start_url", path: "startUrl", type: "text" },
    { column: "mode", path: "mode", type: "text" },
    { column: "enabled", path: "enabled", type: "bool" },
    { column: "date", path: "date", type: "text" },
    { column: "time", path: "time", type: "text" },
    { column: "repeat", path: "repeat", type: "text" },
    { column: "every", path: "every", type: "int" },
    { column: "weekdays", path: "weekdays", type: "int" },
    { column: "end_date", path: "endDate", type: "text" },
    { column: "next_run_at", path: "nextRunAt", type: "int" },
    { column: "last_run_at", path: "lastRunAt", type: "int" },
    { column: "last_missed_at", path: "lastMissedAt", type: "int" },
    { column: "outputs", path: "outputs", type: "json" },
  ],
};
