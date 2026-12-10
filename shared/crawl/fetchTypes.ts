// What a crawl fetches besides pages. A link target is classified before any request, from the tag that
// referenced it and the extension of its address, and is fetched only when its class is switched on or its
// extension was typed in "Other extensions". Pure: the engine, the settings, the page and the CLI share it.
import type { LinkTypeName, ResourceKind } from "./facts";

/** The file types with a checkbox. Pages are always fetched and have no entry. */
export const FETCH_CLASSES = ["pdf", "image", "css", "js", "video", "font"] as const;
export type FetchClass = (typeof FETCH_CLASSES)[number];

/** `CrawlConfig.fetchTypes`: one switch per class, plus the extensions typed by the user (lowercase, no dot). */
export type FetchTypes = Record<FetchClass, boolean> & { extensions: string[] };

/** Address extensions of each class (lowercase, no dot). The one table: urlNorm.ts builds its kinds from it. */
export const CLASS_EXTENSIONS: Record<FetchClass, readonly string[]> = {
  pdf: ["pdf"],
  image: ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "bmp", "tif", "tiff"],
  css: ["css"],
  js: ["js", "mjs", "cjs"],
  video: ["mp4", "webm", "mov", "avi", "mkv", "m4v", "ogv", "wmv", "flv"],
  font: ["woff", "woff2", "ttf", "otf", "eot"],
};

/**
 * Known files that are not pages and have no checkbox: fetched only when typed in "Other extensions".
 * Page-like and ambiguous endings (html, php, com, app, ...) are left out on purpose: an extension in no
 * table counts as a page.
 */
export const OTHER_EXTENSIONS: readonly string[] = [
  "zip", "gz", "tgz", "tar", "bz2", "rar", "7z",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "csv", "tsv", "txt",
  "xml", "json", "rss", "atom", "map",
  "mp3", "wav", "ogg", "m4a", "flac", "aac",
  "exe", "msi", "dmg", "pkg", "deb", "rpm", "apk", "iso", "bin",
  "ics", "vcf", "epub", "mobi", "psd", "ai", "eps", "swf",
];

export const MAX_EXTENSIONS = 50;
const MAX_EXTENSIONS_TEXT = 1000;
const EXTENSION_RE = /^[a-z0-9]{1,10}$/;

/** Pages only: what a new crawl fetches by default. */
export const DEFAULT_FETCH_TYPES: FetchTypes = {
  pdf: false, image: false, css: false, js: false, video: false, font: false, extensions: [],
};

/** Everything, as crawls behaved before the choice existed. A saved config without `fetchTypes` gets this. */
export const ALL_FETCH_TYPES: FetchTypes = {
  pdf: true, image: true, css: true, js: true, video: true, font: true, extensions: [...OTHER_EXTENSIONS],
};

const CLASS_OF_EXTENSION = new Map<string, FetchClass>();
for (const c of FETCH_CLASSES) for (const e of CLASS_EXTENSIONS[c]) CLASS_OF_EXTENSION.set(e, c);
const OTHER_SET = new Set(OTHER_EXTENSIONS);

/** The lowercase extension of a URL's path ("" when there is none). The query and fragment are ignored. */
export function pathExtension(url: string): string {
  let path = "";
  try {
    path = new URL(url).pathname;
  } catch {
    path = url.split(/[?#]/)[0];
  }
  const dot = path.lastIndexOf(".");
  if (dot < 0 || path.indexOf("/", dot) >= 0) return "";
  return path.slice(dot + 1).toLowerCase();
}

/** What a target is taken to be before it is fetched. `ext` is its path extension. */
export type TargetClass =
  | { kind: "page"; ext: string }
  | { kind: "class"; cls: FetchClass; ext: string }
  | { kind: "other"; ext: string };

/**
 * Classify a link target. An img, css or js link says what it is; every other link type (a, iframe,
 * canonical, redirect, refresh) goes by the extension. No extension, or one in no table, is a page.
 */
export function classifyTarget(linkType: LinkTypeName, url: string): TargetClass {
  const ext = pathExtension(url);
  if (linkType === "img") return { kind: "class", cls: "image", ext };
  if (linkType === "css") return { kind: "class", cls: "css", ext };
  if (linkType === "js") return { kind: "class", cls: "js", ext };
  const cls = CLASS_OF_EXTENSION.get(ext);
  if (cls) return { kind: "class", cls, ext };
  if (OTHER_SET.has(ext)) return { kind: "other", ext };
  return { kind: "page", ext };
}

/** May this target be fetched? Pages always; a class when switched on; any file when its extension was typed. */
export function wantsTarget(fetchTypes: FetchTypes, linkType: LinkTypeName, url: string): boolean {
  const t = classifyTarget(linkType, url);
  if (t.kind === "page") return true;
  if (t.kind === "class" && fetchTypes[t.cls]) return true;
  return t.ext !== "" && fetchTypes.extensions.includes(t.ext);
}

const KIND_OF_CLASS: Record<FetchClass, ResourceKind> = {
  pdf: "pdf", image: "image", css: "css", js: "js", video: "other", font: "other",
};

/** The `urls.kind` to record for a target that is not fetched (null for a page: only a fetch can tell). */
export function kindHint(linkType: LinkTypeName, url: string): ResourceKind | null {
  const t = classifyTarget(linkType, url);
  if (t.kind === "page") return null;
  return t.kind === "class" ? KIND_OF_CLASS[t.cls] : "other";
}

/** The `urls.kind` an extension stands for, for classifying a response with no usable content type. */
export function kindOfExtension(ext: string): ResourceKind | null {
  const cls = CLASS_OF_EXTENSION.get(ext);
  return cls && KIND_OF_CLASS[cls] !== "other" ? KIND_OF_CLASS[cls] : null;
}

/**
 * Read a typed list of extensions: split on commas and white space, lowercase, drop leading dots (and a
 * leading "*."), keep 1 to 10 letters or digits, no duplicates, at most MAX_EXTENSIONS. Hostile input is cut first.
 */
export function parseExtensions(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.slice(0, MAX_EXTENSIONS_TEXT).split(/[\s,;]+/)) {
    const ext = raw.toLowerCase().replace(/^\*?\.+/, "");
    if (!EXTENSION_RE.test(ext) || out.includes(ext)) continue;
    out.push(ext);
    if (out.length === MAX_EXTENSIONS) break;
  }
  return out;
}

/** The stored and shown form of a list: "zip, docx". */
export function formatExtensions(extensions: readonly string[]): string {
  return extensions.join(", ");
}

/** The canonical form of typed text, as the settings store it. */
export function cleanExtensions(text: string): string {
  return formatExtensions(parseExtensions(text));
}

/** How many typed entries `parseExtensions` drops (invalid, duplicate or over the limit). */
export function droppedExtensions(text: string): number {
  const typed = text.split(/[\s,;]+/).filter((s) => s !== "").length;
  return typed - parseExtensions(text).length;
}

export function isFetchTypes(x: unknown): x is FetchTypes {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  return FETCH_CLASSES.every((c) => typeof o[c] === "boolean")
    && Array.isArray(o.extensions) && o.extensions.length <= OTHER_EXTENSIONS.length + MAX_EXTENSIONS
    && o.extensions.every((e) => typeof e === "string" && EXTENSION_RE.test(e));
}
