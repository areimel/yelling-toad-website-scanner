# Add a stored collection

> Inherited from the app template. The steps still apply, but the sample collections it copies (`notes`, `tasks`, `snippets`) are gone from the app: the collections are `crawls`, `jobs` and `schedules` (`shared/collections/crawls.ts`, `jobs.ts`, `schedules.ts`; tables in `electron/store/sql/tables/`; migrations `002_crawls.ts` and `003_jobs.ts`). The notes, tasks and snippets specs survive only as test fixtures in `tests/store/fixtures/`. Crawl results do not go in a collection: each crawl is its own database (see `CLAUDE.md`, "Stored data").

A collection is a list of records kept in the app's data folder: as `<name>.json` with the JSON backend, or as a table in the SQLite database with the SQLite backend (`docs/guides/choose-a-data-source.md`). Notes, Tasks and Clipboard snippets use one. You declare the shape once in `shared/collections/`; the main process store, the IPC channels, export/import/reset and the `useCollection` hook already handle any collection in that list.

Example name: `habits`. Names are lowercase letters, digits and hyphens (the file name must match `^[a-z0-9-]+\.json$`).

## Files to touch

| File | What |
| --- | --- |
| `shared/collections/habits.ts` | the spec: name, version, max, `heal()`, and the field types |
| `shared/collections/index.ts` | add it to `COLLECTIONS` |
| `renderer/apps/<app>/...` | use `useCollection("habits")` |
| `tests/store/heal.test.ts` | a test for your `heal()` |
| `renderer/settings/DataSection.tsx` | the import confirm text names the collections; update it |

With the JSON backend nothing in `electron/` changes: `electron/ipc/data.ts` loops over `COLLECTIONS`, and the `data:*` channels check the collection name against that list. With the SQLite backend there are four more files (below).

## Steps

1. Write the spec. Copy `shared/collections/tasks.ts`:

   ```ts
   import type { CollectionSpec, RecordBase } from "./base";
   import { bool, isObject, str } from "./heal";

   export interface HabitFields { name: string; done: boolean }
   export type Habit = RecordBase & HabitFields;
   export const habits: CollectionSpec<HabitFields> = {
     name: "habits", version: 1, max: 500,
     heal: (raw) => {
       if (!isObject(raw)) return null;            // not an object: unusable
       const name = str(raw.name, 200);
       if (name.trim() === "") return null;        // a habit without a name is unusable
       return { name, done: bool(raw.done, false) };
     },
   };
   ```

   `heal` takes `unknown` and returns the fields only (not `id`, `createdAt`, `updatedAt`; the store adds those), filling defaults, cutting strings to limits and dropping unknown keys. It returns `null` when the record cannot be saved. It runs on every file read, create, update, restore and import, so it is the one place that decides what a valid record is. It must never throw and must return `null` for non-objects (`tests/store/heal.test.ts` checks this for every collection).

2. Register it in `shared/collections/index.ts`: import it and add `habits` to `COLLECTIONS`. The types (`CollectionName`, `RecordOf<"habits">`) follow from that.

3. Use it in the page:

   ```tsx
   const { items, status, error, create, update, remove, restore, reorder, reload } = useCollection("habits");
   ```

   `items` changes only when main pushes `data:changed`, so a mutation shows up after the promise resolves. `status` is `loading`, `ready` or `error`; draw all three (`reload()` is for a "Try again" button). `remove` returns `{ record, index }`; pass it to `restore` for an Undo toast (see Tasks). `reorder(ids)` takes a permutation of the current ids; order in the file is the order of the array.

4. Test your `heal` in `tests/store/heal.test.ts` (defaults, limits, unusable input).

5. Update the import text in `DataSection.tsx` so it names your collection.

## SQLite backend

Only needed when `STORE_BACKEND` is `"sqlite"` (or you run with `APP_STORE_BACKEND=sqlite pnpm dev`). The spec steps above stay the same. The store then needs a table for the collection; the compiler reports a missing `TableDef` because `TABLE_DEFS` is keyed by collection name.

1. **`TableDef`:** `electron/store/sql/tables/habits.ts`, copied from `tasks.ts`: the table name, the foreign key column name (`habit_id`), and one `cols` entry per field (`text`, `int` or `bool`). Nested objects and lists use `children`; see `electron/store/sql/tableDef.ts`.
2. **Register it** in `electron/store/sql/tables/index.ts`: add it to `TABLE_DEFS` and to `IMPORT_ORDER`. A collection whose records point at another one comes after it.
3. **Migration:** a new file `electron/store/migrations/002_habits.ts` (the next number), with `CREATE TABLE habits` carrying `id`, `created_at`, `updated_at`, `position` as in `001_initial.ts`, and `CHECK`s that match your `heal()`. List it in `MIGRATIONS` in `electron/store/migrations/index.ts`. Never edit a shipped migration.
4. **Test:** `tests/store/tableEngine.test.ts` and `tests/store/sqlIo.test.ts` show the engine's tests; `e2e/sqlite.spec.ts` runs the real app on SQLite.

Existing JSON data for the collection is imported on first open of the database, the same way Notes and Tasks are. See `choose-a-data-source.md`.

## Rules

- Do not put paths or URLs in a record that main would later open. The page is untrusted; anything it can store, it can forge.
- `max` is a hard cap: create beyond it throws `Limit reached: <max> <name>`.
- Changing the shape later: raise `version` only together with a migration inside `heal()` that reads the old shape. A file with a higher `version` than the code is treated as written by a newer app: read-only, error message, never overwritten. A damaged file is moved aside as `<name>.json.unreadable-<timestamp>` before the first save.
- Export, import and "Reset all data" include the new collection automatically.

## Checklist

- [ ] `pnpm typecheck && pnpm test`
- [ ] create a record, quit, start again: it is still there (`pnpm dev`)
- [ ] hand-edit the data file to invalid JSON: the app starts empty and the broken file is kept as `.unreadable-<timestamp>`
- [ ] Settings > Data: export, reset, import round-trip includes your records
- [ ] SQLite: `APP_STORE_BACKEND=sqlite pnpm dev`, create a record, quit, start again: it is there, and `yelling-toad.db` holds the table
- [ ] `pnpm test:e2e` exit 0 (both backends)
