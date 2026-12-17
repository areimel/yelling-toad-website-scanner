// The per-crawl manifest of what outputs exist (userData/outputs/<crawlId>/manifest.json). Types, healing and the pure
// edits; shared with the page, so it imports neither electron nor React.
import { OUTPUT_KINDS, type OutputKind } from "./outputs";
import { CRAWL_STATUSES, type CrawlStatus } from "./status";

export const OUTPUT_STATES = ["pending", "ready", "partial", "failed"] as const;
export type OutputState = (typeof OUTPUT_STATES)[number];

export const MAX_ERROR_CHARS = 300;
export const MAX_ENTRIES = 2;
const MAX_FILES = 200;
const FILE_NAME = /^[a-z0-9-]+\.(xml|md|csv|json|pdf)$/;

export interface OutputEntry {
  id: string;                     // "report" | "sitemap": one entry per kind
  kind: OutputKind;
  formats: string[];
  files: string[];
  options: { all: boolean };
  state: OutputState;
  errors: string[];               // each at most MAX_ERROR_CHARS
  createdAt: number;
  crawlStatus: CrawlStatus;
  urlCount: number;
}

export interface OutputManifest { version: 1; crawlId: string; entries: OutputEntry[] }

export const emptyManifest = (crawlId: string): OutputManifest => ({ version: 1, crawlId, entries: [] });
export const isOutputFileName = (s: unknown): s is string => typeof s === "string" && FILE_NAME.test(s);

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const count = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);

function healEntry(raw: unknown): OutputEntry | null {
  if (!isObj(raw)) return null;
  const kind = OUTPUT_KINDS.find((k) => k === raw.kind);
  const state = OUTPUT_STATES.find((s) => s === raw.state);
  const crawlStatus = CRAWL_STATUSES.find((s) => s === raw.crawlStatus);
  if (kind === undefined || state === undefined || raw.id !== kind) return null;
  const files = strings(raw.files).filter(isOutputFileName).slice(0, MAX_FILES);
  if (files.length !== strings(raw.files).length) return null;   // a bad name (../x.md) drops the whole entry
  return {
    id: kind, kind, formats: strings(raw.formats).filter((f) => /^[a-z]{1,8}$/.test(f)).slice(0, 8), files,
    options: { all: isObj(raw.options) && raw.options.all === true }, state,
    errors: strings(raw.errors).slice(0, 20).map((e) => e.slice(0, MAX_ERROR_CHARS)),
    createdAt: count(raw.createdAt), crawlStatus: crawlStatus ?? "done", urlCount: count(raw.urlCount),
  };
}

/** Anything unreadable gives an empty manifest; a bad entry is dropped, a repeated kind keeps the first. */
export function healManifest(raw: unknown, crawlId: string): OutputManifest {
  const list = isObj(raw) && raw.version === 1 && Array.isArray(raw.entries) ? raw.entries : [];
  const entries: OutputEntry[] = [];
  for (const r of list) {
    const e = healEntry(r);
    if (e !== null && !entries.some((x) => x.id === e.id)) entries.push(e);
  }
  return { version: 1, crawlId, entries };
}

/** Replaces the entry with the same id, or appends it. */
export function upsertEntry(m: OutputManifest, e: OutputEntry): OutputManifest {
  const has = m.entries.some((x) => x.id === e.id);
  return { ...m, entries: has ? m.entries.map((x) => (x.id === e.id ? e : x)) : [...m.entries, e] };
}

export function removeEntry(m: OutputManifest, id: string): OutputManifest {
  return { ...m, entries: m.entries.filter((x) => x.id !== id) };
}
