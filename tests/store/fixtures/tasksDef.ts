import type { TableDef } from "../../../electron/store/sql/tableDef";

export const tasksDef: TableDef = {
  table: "tasks", fk: "task_id", children: [],
  cols: [
    { column: "title", path: "title", type: "text" },
    { column: "done", path: "done", type: "bool" },
    { column: "due", path: "due", type: "text" },
  ],
};
