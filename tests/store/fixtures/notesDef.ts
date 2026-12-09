import type { TableDef } from "../../../electron/store/sql/tableDef";

export const notesDef: TableDef = {
  table: "notes", fk: "note_id", children: [],
  cols: [
    { column: "title", path: "title", type: "text" },
    { column: "body", path: "body", type: "text" },
    { column: "pinned", path: "pinned", type: "bool" },
  ],
};
