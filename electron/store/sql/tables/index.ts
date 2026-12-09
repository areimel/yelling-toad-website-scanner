import type { CollectionName } from "../../../../shared/collections";
import type { TableDef } from "../tableDef";
import { notesDef } from "./notes";
import { snippetsDef } from "./snippets";
import { tasksDef } from "./tasks";

/**
 * One TableDef per collection, keyed by the collection name (a missing one is a compile error). A new
 * collection also needs its CREATE TABLE in a new migration and an entry in `IMPORT_ORDER`.
 */
export const TABLE_DEFS: Record<CollectionName, TableDef> = { notes: notesDef, tasks: tasksDef, snippets: snippetsDef };

/** Order for the JSON import: a collection whose records point at another (a foreign key) comes after it. */
export const IMPORT_ORDER: readonly CollectionName[] = ["notes", "tasks", "snippets"];
