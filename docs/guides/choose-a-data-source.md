# Choose a data source

> Inherited from the app template. The backend switch works as described. Where it names Notes, Tasks and Clipboard snippets, read `crawls`, `jobs` and `schedules`, the collections now; `recents.json` and `news-cache.json` no longer exist. The tables `notes`, `tasks` and `snippets` are still created by migration 001 because a shipped migration is never edited. Per-crawl databases (`crawls/<id>.db`) are separate and are not affected by `STORE_BACKEND`.

Collections (Notes, Tasks, Clipboard snippets, and any you add) and settings are kept by one of two store backends. The page never knows which one is in use: `useCollection`, the `data:*` channels and export/import look the same either way.

| Backend | Where it lives | Good for |
| --- | --- | --- |
| `json` (default) | one file per collection in the data folder: `notes.json`, `tasks.json`, `snippets.json`, `settings.json` | learning, hand-editing, small data, a copy you can read in any editor |
| `sqlite` | one database, `yelling-toad.db` in the data folder (`<packageName>.db`), real tables | real columns and constraints, transactions, more records, learning SQL |

Both are in the template so a new project can choose. Neither is better in general; pick by what the app will store.

## JSON or SQLite

**JSON**
- Each collection is read whole and written whole, atomically (temp file, then rename). Simple, and a reader can open the file.
- Every record is checked by `heal()` on read and write; the file itself has no schema.
- Fine for thousands of small records. Larger or relational data makes every save rewrite the whole file.
- There are no migrations. Changing a shape means bumping `version` in the spec with a migration inside `heal()`.

**SQLite**
- Node's built-in `node:sqlite` (no native module to build for Electron). It is still marked experimental in this Node version, so starting it prints an `ExperimentalWarning`, in the app and in the tests. The database runs in WAL mode with foreign keys on.
- Each collection is a table with real columns. The `CHECK` constraints mirror the `heal()` rules (`electron/store/migrations/001_initial.ts`), and `heal()` stays the one source of field rules.
- A save writes only what changed, in one transaction (`electron/store/sql/sqlIo.ts`).
- Schema changes are numbered migrations, tracked by `PRAGMA user_version`. A shipped migration is never edited.
- Costs: a `TableDef` and a migration for every collection, and the files are not readable without a SQLite tool.
- Still JSON either way: `window-state.json`, `recents.json`, `news-cache.json` and the logs. They are not collections.

## How to switch

In `electron/store/config.ts`, change the one constant:

```ts
export const STORE_BACKEND: StoreBackendName = "sqlite";   // was "json"
```

In development only, `APP_STORE_BACKEND=json|sqlite pnpm dev` overrides the constant for one run (the e2e tests use it to run both backends). A packaged app always uses the constant; the override is ignored when packaged (`chooseBackend` in `electron/store/configCore.ts`).

The backend is chosen once, on first use (`getBackend()` in `electron/store/backend.ts`). Nothing is copied back when you switch away; see the next section.

## What happens to existing data

**Switching to SQLite (JSON to SQLite).** On the first open of the database, `runJsonImport` (`electron/store/backends/sqliteImport.ts`, pure part in `electron/store/sql/jsonImport.ts`) imports every JSON file it finds, in one transaction:

- `notes.json`, `tasks.json`, `snippets.json` are imported in `IMPORT_ORDER` (parents before children). Each one is marked in the `meta` table (`json:<name>`), so it is never imported twice.
- `settings.json` is imported into the `settings` rows.
- After the transaction commits, each imported file is renamed to `<name>.json.migrated-<timestamp>`. A failed rename is logged, not fatal: the marker already prevents a second import.
- A damaged JSON file (not valid JSON) is marked and renamed to `<name>.json.unreadable-<timestamp>`. The app starts that collection empty.
- A file written by a newer version of the app is left in place, not imported, and its collection is read-only until the owner resets the data.
- If the import transaction itself fails, it rolls back, the files stay unmarked, and the import is tried again on the next launch.

**Switching back (SQLite to JSON).** Nothing does this for you. The JSON files you migrated are renamed, and the database is not written back. The route that works is the export bundle: Settings > Data > Export while on SQLite, switch the constant to `json`, then Settings > Data > Import. The e2e suite covers the JSON-to-SQLite import; the export and import round trip is covered for each backend on its own, not as a switch between them, so run it by hand before relying on it.

**Copying the database by hand.** Quit the app first. In WAL mode the `-wal` and `-shm` files next to `yelling-toad.db` hold recent writes, so copy all three, or use Export.

**Damaged database.** A file SQLite cannot read (corrupt, or not a database) is moved aside with its `-wal` and `-shm` files as `yelling-toad.db.unreadable-<timestamp>`, and the app starts empty. The quick check runs on every open.

**Newer database.** A database whose `user_version` is above what this code knows is opened read-only. Reads work, writes are refused with the newer-version message, and the file is not touched. Reset moves it aside as `.newer-<timestamp>`.

## Tables (SQLite)

| Table | Holds |
| --- | --- |
| `meta` | `settings_version`, the JSON-import markers (`json:notes` ...) |
| `settings` | one row per settings key, the value as JSON text |
| `notes`, `tasks`, `snippets` | one row per record: `id`, `created_at`, `updated_at`, `position`, then the columns from the `TableDef` |

`PRAGMA user_version` is the migration level (`electron/store/migrations/index.ts`).

## Adding a collection under SQLite

A collection needs everything the JSON backend needs (see `add-a-stored-collection.md`), plus these four pieces. The compiler finds the missing `TableDef` (`TABLE_DEFS` is keyed by collection name); the rest is easy to forget.

1. **The spec**, `shared/collections/<name>.ts`, listed in `COLLECTIONS` (as for JSON). Its `heal()` rules are the CHECK constraints' source: write the migration to match them.
2. **A `TableDef`**, `electron/store/sql/tables/<name>.ts`. Copy `tasks.ts`:

   ```ts
   import type { TableDef } from "../tableDef";

   export const habitsDef: TableDef = {
     table: "habits", fk: "habit_id", children: [],
     cols: [
       { column: "name", path: "name", type: "text" },
       { column: "done", path: "done", type: "bool" },
     ],
   };
   ```

   `type` is `text`, `int` or `bool` (stored as 0/1). `children` is for list, map or tuple fields (none of the three demo collections use them; see `tableDef.ts` for the kinds).
3. **Register it** in `electron/store/sql/tables/index.ts`: add it to `TABLE_DEFS`, and to `IMPORT_ORDER` at the place its records' parents come (a collection whose records point at another comes after it).
4. **A new migration**, `electron/store/migrations/002_habits.ts`, exporting a `Migration` with `version: 2`, and listed in `MIGRATIONS` in `electron/store/migrations/index.ts`. It creates the table with the same `id`, `created_at`, `updated_at`, `position` columns as `001_initial.ts` and the `CHECK`s from your `heal()`. Never edit `001_initial.ts` or any shipped migration.

Then test it: `tests/store/` has the table engine, the SQL io and the JSON import tests (`tableEngine.test.ts`, `sqlIo.test.ts`, `jsonImport.test.ts`); `e2e/sqlite.spec.ts` runs against the real app with the SQLite backend. Run `pnpm test:e2e`, or at least start the app with `APP_STORE_BACKEND=sqlite pnpm dev` and create a record, quit, and start again.

## PostgreSQL (not built)

This is an outline, written from the code and not built or tried. It is here so a project that needs a server database knows where to start and what it costs.

**Why it is not built.**
- The store is synchronous. `CollectionIo` (`electron/store/collectionCore.ts`) returns values, not promises, and the settings store reads at startup and before the first window paints (no flash). The common Node Postgres clients (`pg`) are asynchronous only. A synchronous client would need a worker thread that the main process waits on, or a native module built for Electron's Node.
- The template's security rule is that the only network access is main, to the hosts in `NET_HOSTS`, over https (`electron/features/netCore.ts`). A database connection is outbound network from main to a host the owner chooses. Allowing it is a policy change that CLAUDE.md would need to record.
- A Postgres server is a second program to install and run. The template is a single-user desktop app that works offline; a SQLite file fits that, and a server does not.

**The two designs.**

A. *Async Collection API.* Make `CollectionIo`, `collectionCore` and the settings store return promises. Every caller (`electron/store/collection.ts`, `settings.ts`, `bundle.ts`, `dataTransfer.ts`, the IPC handlers, the tests) awaits. Writes must be ordered, so mutations queue. Startup becomes asynchronous, so the first paint waits for settings or uses the defaults. The page already awaits its mutations, so the change stays in main. Largest change, cleanest model, and every existing test changes.

B. *Synchronous cache with asynchronous write-behind.* Keep the synchronous interface. At startup main loads every collection and the settings from Postgres into memory (before the window is shown, or while the page shows its loading state). Reads and writes work on the memory copy and return at once. Each write is also queued, and a single worker sends the queue to Postgres in order. Failures are reported (a toast, a "not saved" state), not swallowed. Shutdown flushes the queue from the real shutdown path in `main.ts`, not from `before-quit`, as the concurrency rules require. Smaller change, but the memory copy is the source of truth for the session, so a crash can lose the writes still in the queue, and a second app instance writing the same database needs a rule.

**Connection and credentials (either design).**
- Only main connects. The page never sends a connection string, host or query, and the page's CSP keeps `connect-src 'none'`.
- The connection string comes from the environment (`DATABASE_URL`, read once at startup in main) or from Electron's `safeStorage` (encrypted with the OS keychain), not from `settings.json`, which is plain text and exported.
- Require TLS (`sslmode=verify-full` or the driver's equivalent). Use a role with only the rights the app needs, on its own database.
- Never log the connection string. Redact the password in any error message.
- Put the database host behind a check like `NET_HOSTS`, but configured by the owner, not by the page.

**Where it plugs in.** The seam is `StoreBackend` in `electron/store/backend.ts`: `ioFor(spec)` for a collection, `settings` (`read`, `write`, `quarantine`, `clear`), `isNewer`, `resetNewer` and `close`. A third backend would be `electron/store/backends/postgres.ts` implementing it, a third name in `StoreBackendName` (`configCore.ts`) and a branch in `getBackend()`. The migrations would be a second list, with their own version table, because `user_version` is SQLite-only. And `electron/store/sql/tableEngine.ts` emits SQLite statements (it takes a `DatabaseSync`), so Postgres needs its own statements or a dialect parameter. Nothing in `electron/ipc/`, `renderer/` or the `shared/` collection specs should change.

Start with `docs/superpowers/specs/2026-12-07-project-ops-port-design.md` for the reasons behind the current seam, and decide between A and B before writing any code.
