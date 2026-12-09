// The one seam between the collection/settings code and where bytes live. Two implementations: backends/json.ts
// and backends/sqlite.ts. Everything else (collection.ts, settings.ts, dataTransfer.ts) sees only this interface.
import type { CollectionSpec } from "../../shared/collections/base";
import type { CollectionIo } from "./collectionCore";
import { resolveStoreBackend } from "./config";
import { createJsonBackend } from "./backends/json";
import { createSqliteBackend } from "./backends/sqlite";

/** What the settings store reads and writes: `{ version, values }`, the values kept as they are (healed by shared/settings). */
export interface SettingsEnvelope { version: number; values: Record<string, unknown> }

export interface StoreBackend {
  /** The io the pure collection core runs on, for one collection spec. */
  ioFor(spec: CollectionSpec<unknown>): CollectionIo;
  settings: {
    /** undefined = nothing stored. May return anything for a JSON file (the caller classifies and heals it); throws when unreadable. */
    read(): unknown;
    /** Throws when the data could not be saved. */
    write(envelope: SettingsEnvelope): void;
    /** Moves damaged stored settings aside so the next write cannot destroy them (a no-op when there is nothing to protect). */
    quarantine(): void;
    clear(): void;
  };
  /** True when stored data was saved by a newer version of the app (and is left alone). `name`: one collection or "settings"; omitted: any of it. */
  isNewer(name?: string): boolean;
  /** Data reset of newer data: moves it aside so a fresh store can be used. */
  resetNewer(): void;
  /** Real shutdown path: flush and release the files. The backend does not reopen afterwards. */
  close(): void;
}

let backend: StoreBackend | null = null;

/** Chosen once, on first use, from the config. */
export function getBackend(): StoreBackend {
  return (backend ??= resolveStoreBackend() === "sqlite" ? createSqliteBackend() : createJsonBackend());
}
