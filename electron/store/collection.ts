import { COLLECTIONS, type CollectionName, type FieldsOf } from "../../shared/collections";
import type { CollectionSpec } from "../../shared/collections/base";
import { getBackend } from "./backend";
import { createCollection, type Collection } from "./collectionCore";

export type { Collection };
export { createCollection };

const cache = new Map<CollectionName, Collection<unknown>>();

/** Lazily created, one per name; the io (JSON file or SQLite table) comes from the store backend. */
export function collection<N extends CollectionName>(name: N): Collection<FieldsOf<N>> {
  let c = cache.get(name);
  if (!c) {
    const spec = COLLECTIONS[name] as CollectionSpec<unknown>;
    c = createCollection<unknown>(spec, getBackend().ioFor(spec));
    cache.set(name, c);
  }
  return c as Collection<FieldsOf<N>>;
}
