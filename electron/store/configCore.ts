// Pure: which storage backend to use. No electron import, so a test can load it.
export type StoreBackendName = "json" | "sqlite";

/** "json" or "sqlite" (any case, spaces ignored); anything else is undefined. */
export function parseBackend(value: string | undefined): StoreBackendName | undefined {
  const v = value?.trim().toLowerCase();
  return v === "json" || v === "sqlite" ? v : undefined;
}

/** The override wins only when the app is not packaged; a packaged app always uses `configured`. */
export function chooseBackend(configured: StoreBackendName, override: string | undefined, packaged: boolean): StoreBackendName {
  return packaged ? configured : parseBackend(override) ?? configured;
}
