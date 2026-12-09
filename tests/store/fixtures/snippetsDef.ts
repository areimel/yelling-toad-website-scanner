import type { TableDef } from "../../../electron/store/sql/tableDef";

export const snippetsDef: TableDef = {
  table: "snippets", fk: "snippet_id", children: [],
  cols: [
    { column: "label", path: "label", type: "text" },
    { column: "text", path: "text", type: "text" },
  ],
};
