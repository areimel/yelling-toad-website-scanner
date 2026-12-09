// Sample collections for the generic store tests. They are not the app's collections (those are in
// shared/collections); their tables come from migration 001, which is never edited, so they exist in any test database.
import type { TableDef } from "../../../electron/store/sql/tableDef";
import { notes } from "./notes";
import { notesDef } from "./notesDef";
import { snippets } from "./snippets";
import { snippetsDef } from "./snippetsDef";
import { tasks } from "./tasks";
import { tasksDef } from "./tasksDef";

export const FIXTURE_SPECS = { notes, tasks, snippets } as const;
export type FixtureName = keyof typeof FIXTURE_SPECS;
export const FIXTURE_DEFS: Record<FixtureName, TableDef> = { notes: notesDef, tasks: tasksDef, snippets: snippetsDef };
export const FIXTURE_ORDER: readonly FixtureName[] = ["notes", "tasks", "snippets"];
export { notes, tasks, snippets };
