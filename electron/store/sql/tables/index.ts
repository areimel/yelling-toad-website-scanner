import type { CollectionName } from "../../../../shared/collections";
import type { TableDef } from "../tableDef";
import { crawlsDef } from "./crawls";
import { jobsDef } from "./jobs";
import { schedulesDef } from "./schedules";

/**
 * One TableDef per collection, keyed by the collection name (a missing one is a compile error). A new
 * collection also needs its CREATE TABLE in a new migration and an entry in `IMPORT_ORDER`.
 */
export const TABLE_DEFS: Record<CollectionName, TableDef> = { crawls: crawlsDef, schedules: schedulesDef, jobs: jobsDef };

/** Order for the JSON import: a collection whose records point at another (a foreign key) comes after it. */
export const IMPORT_ORDER: readonly CollectionName[] = ["crawls", "schedules", "jobs"];
