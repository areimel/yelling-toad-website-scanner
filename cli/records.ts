// The crawls collection for the CLI: the same file, spec and healing as the app (crawls.json in the data folder), but
// every operation reads the file again first, because the app or another CLI process may have changed it since.
// Read-modify-write per operation; the lock files (dataLock.ts) keep two writers apart, this module does not.
import { mkdirSync } from "node:fs";
import { createCollection, type Collection, type CollectionIo } from "../electron/store/collectionCore";
import { quarantineJsonIn, readJsonFileIn, writeJsonIn, type JsonRead } from "../electron/store/jsonStoreCore";
import { crawls, type Crawl, type CrawlFields } from "../shared/collections/crawls";
import { CliError } from "./errors";

export const RECORDS_FILE = `${crawls.name}.json`;

/** The CLI's view of the crawl records. Reads throw DATA_DAMAGED / DATA_NEWER; nothing is cached between calls. */
export interface Records {
  /** Every record, in file order (the app's order). */
  list(): Crawl[];
  get(id: string): Crawl | undefined;
  /**
   * Heals `fields` with the crawls spec; throws "Invalid crawls record" for unusable fields. `opts.id` is the id to
   * use (a crawl picks its id first, takes crawl.lock with it, and only then creates the record).
   */
  create(fields: CrawlFields, opts?: { id?: string }): Crawl;
  /** Merges and heals; throws "Not found" (NOT_FOUND through toCliError) for an unknown id. */
  update(id: string, patch: Partial<CrawlFields>, opts?: { keepUpdatedAt?: boolean }): Crawl;
  /** Throws "Not found" for an unknown id. */
  remove(id: string): Crawl;
}

export interface RecordsOptions {
  now?: () => number;
  newId?: () => string;
  /** Told when a write moves a damaged crawls.json aside (as the app does) before saving. */
  warn?: (message: string) => void;
}

type FileState = "missing" | "ok" | "damaged" | "newer";

/** What collectionCore would make of the file, decided here so a read can refuse a damaged file instead of hiding it. */
export function classifyRecordsFile(read: JsonRead, version: number = crawls.version): FileState {
  if (read.status === "missing") return "missing";
  if (read.status === "unreadable") return "damaged";
  const v = read.value;
  if (typeof v !== "object" || v === null || Array.isArray(v)) return "damaged";
  const env = v as { version?: unknown; items?: unknown };
  if (typeof env.version !== "number" || !Number.isFinite(env.version)) return "damaged";
  if (env.version > version) return "newer";
  return Array.isArray(env.items) ? "ok" : "damaged";
}

const damaged = (): CliError => new CliError("DATA_DAMAGED", `${RECORDS_FILE} in the data folder cannot be read`,
  "Open the app once (it moves the damaged file aside), or a write command such as crawl will move it aside.");
const newer = (): CliError => new CliError("DATA_NEWER", "The crawl list was saved by a newer version of the app");

export function createRecords(dataDir: string, o: RecordsOptions = {}): Records {
  /**
   * A fresh collection over the file as it is now. A damaged file is refused unless `repair`: only create may move
   * it aside and start a new list (as the app does); update and remove could not find their id in it anyway.
   */
  function open(repair: boolean, id?: string): Collection<CrawlFields> {
    const read = readJsonFileIn(dataDir, RECORDS_FILE);
    const state = classifyRecordsFile(read);
    if (state === "newer") throw newer();
    if (state === "damaged" && !repair) throw damaged();
    const io: CollectionIo = {
      read: () => (read.status === "ok" ? read.value : read.status === "missing" ? undefined : (() => { throw read.error; })()),
      write: (envelope) => {
        mkdirSync(dataDir, { recursive: true });
        if (!writeJsonIn(dataDir, RECORDS_FILE, envelope)) throw new Error(`could not write ${RECORDS_FILE}`);
      },
      quarantine: () => {
        const to = quarantineJsonIn(dataDir, RECORDS_FILE, (o.now ?? Date.now)());
        o.warn?.(`${RECORDS_FILE} could not be read and was moved aside to ${to}`);
      },
      ...(o.now ? { now: o.now } : {}),
      ...(id !== undefined ? { newId: () => id } : o.newId ? { newId: o.newId } : {}),
    };
    return createCollection(crawls, io);
  }

  return {
    list: () => open(false).list(),
    get: (id) => open(false).get(id),
    create: (fields, opts) => open(true, opts?.id).create(fields),
    update: (id, patch, opts) => open(false).update(id, patch, opts),
    remove: (id) => open(false).remove(id).record,
  };
}
