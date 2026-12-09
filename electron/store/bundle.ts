import { brand } from "../../shared/brand";
import { COLLECTIONS, type CollectionName } from "../../shared/collections";
import { isObject } from "../../shared/collections/heal";
import { healSettingsPatch, type Settings } from "../../shared/settings";

export const BUNDLE_VERSION = 1;

/** Pure. `{ format: brand.packageName, version: 1, exportedAt, settings, collections }`; unknown collections ignored. */
export interface Bundle {
  format: string; version: number; exportedAt: string;
  settings: Settings; collections: Record<CollectionName, unknown[]>;
}

/** A bundle as read for import: only what the file actually contains. */
export interface ImportBundle {
  format: string; version: number; exportedAt: string;
  settings: Partial<Settings>; collections: Partial<Record<CollectionName, unknown[]>>;
}

const names = Object.keys(COLLECTIONS) as CollectionName[];

export function buildBundle(settings: Settings, collections: Record<CollectionName, unknown[]>, now: Date = new Date()): Bundle {
  return { format: brand.packageName, version: BUNDLE_VERSION, exportedAt: now.toISOString(), settings, collections };
}

/**
 * Checks the envelope only; items are healed per collection when they are imported (`replaceAll`).
 * Only the collections that are present as lists are returned, and settings are a patch of the valid keys,
 * so importing a partial file leaves everything else as it is. Null when it is not one of our bundles or
 * comes from a newer version. `known` is the collection names to read: the app's own unless a test passes others.
 */
export function healBundle(raw: unknown, known: readonly string[] = names): ImportBundle | null {
  if (!isObject(raw) || raw.format !== brand.packageName) return null;
  if (typeof raw.version !== "number" || !Number.isInteger(raw.version) || raw.version < 1 || raw.version > BUNDLE_VERSION) return null;
  const src = isObject(raw.collections) ? raw.collections : {};
  const collections: Record<string, unknown[]> = {};
  for (const name of known) {
    const items = Object.hasOwn(src, name) ? src[name] : undefined;
    if (Array.isArray(items)) collections[name] = items;
  }
  return {
    format: raw.format, version: raw.version,
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt.slice(0, 64) : "",
    settings: healSettingsPatch(raw.settings),
    collections: collections as Partial<Record<CollectionName, unknown[]>>,
  };
}

/** What `applyCollections` needs from a collection. */
export interface BundleCollection {
  list(): unknown[];
  replaceAll(items: unknown): void;
}

/**
 * Replaces only the collections the bundle contains, then runs `andThen` (the settings update); returns how many
 * records each collection now holds (after healing). Every target the file touches is read first and its list kept,
 * so one from a newer version (list() throws) refuses the whole import before anything is replaced. When a later
 * write or `andThen` fails, the collections already replaced are put back from those lists and the error is
 * rethrown, so a failed import leaves the data as it was (as far as the put-back writes succeed).
 * `known` is as for healBundle.
 */
export function applyCollections(
  bundle: ImportBundle, targets: Partial<Record<CollectionName, BundleCollection>>, andThen: () => void = () => undefined, known: readonly string[] = names,
): Record<string, number> {
  const itemsByName = bundle.collections as Record<string, unknown[] | undefined>;
  const targetsByName = targets as Record<string, BundleCollection | undefined>;
  const todo = known.flatMap((n) => {
    const items = itemsByName[n];
    const target = targetsByName[n];
    return Array.isArray(items) && target ? [{ name: n, items, target }] : [];
  });
  const before = todo.map((t) => t.target.list());
  const replaced: number[] = [];
  const counts: Record<string, number> = {};
  try {
    todo.forEach((t, i) => {
      t.target.replaceAll(t.items);
      replaced.push(i);
      counts[t.name] = t.target.list().length;
    });
    andThen();
  } catch (e) {
    for (const i of replaced) {
      try { todo[i].target.replaceAll(before[i]); } catch { /* the original error is the one to report */ }
    }
    throw e;
  }
  return counts;
}
