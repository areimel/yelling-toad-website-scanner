// Declarative description of how a record maps to tables. The engine (tableEngine.ts) is generic; every entity
// is a small TableDef (electron/store/mappers). Pure types, no imports.
export type ColType = "text" | "int" | "bool" | "json";  // bool <-> 0/1; json <-> TEXT (JSON.stringify / parse); null passes through
export interface Col { column: string; path: string; type: ColType }   // path: field in the record, dotted for nested ("site.client")
export type Child =
  | { kind: "row"; table: string; path: string; cols: Col[] }                  // one row; cols' paths relative to `path`
  | { kind: "list"; table: string; path: string; column: string }              // ordered string[] via position
  | { kind: "map"; table: string; path: string; keyColumn: string; valueColumn: string } // only non-null values stored
  | { kind: "tuples"; table: string; path: string; cols: { column: string; type: ColType }[] }; // [a, b][] ordered by the first column
export interface TableDef { table: string; fk: string; cols: Col[]; children: Child[] }
