import { app } from "electron";
import { brand } from "../../shared/brand";
import { chooseBackend, type StoreBackendName } from "./configCore";

/**
 * Where collections and settings are kept.
 *   "json"   one JSON file per collection in userData (notes.json ...): simple, easy to inspect and edit.
 *   "sqlite" one SQLite database, `userData/<packageName>.db` (Node's built-in node:sqlite, no native build):
 *            real columns, constraints and transactions. Every collection needs a TableDef and a migration.
 * To switch a new project, change this one line. Switching to "sqlite" imports the existing JSON files on the
 * first launch (they are renamed to `<name>.json.migrated-<time>`); data does not go back to JSON by itself
 * (use Settings > Data > Export first). Window state, recent files, the news cache and logs stay JSON either way.
 */
export const STORE_BACKEND: StoreBackendName = "json";

/** In development only, `${brand.envPrefix}_STORE_BACKEND=json|sqlite` overrides the line above (the e2e tests use it). */
export function resolveStoreBackend(): StoreBackendName {
  return chooseBackend(STORE_BACKEND, process.env[`${brand.envPrefix}_STORE_BACKEND`], app.isPackaged);
}
