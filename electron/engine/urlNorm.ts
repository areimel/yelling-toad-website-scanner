// URL normalisation, crawl scope and URL-shape helpers. Pure: no electron, Node built-ins only.
import type { ResourceKind } from "../../shared/crawl/facts";

const MAX_URL_LENGTH = 2048;
/** Longest raw attribute value looked at; anything longer is refused before any other work. */
const MAX_RAW_LENGTH = 4096;

/** Trim C0 controls and spaces from both ends with a char-code loop (a regex with an end-anchored branch is quadratic). */
function trimControls(s: string): string {
  let start = 0;
  let end = s.length;
  while (start < end && s.charCodeAt(start) <= 0x20) start++;
  while (end > start && s.charCodeAt(end - 1) <= 0x20) end--;
  return s.slice(start, end);
}

/**
 * Resolve `raw` against `base` and return the canonical absolute http(s) URL, or null.
 * Strips the fragment and credentials; the URL parser lowercases scheme and host, drops
 * default ports and turns an empty path into "/". Path and query are kept as given.
 */
export function normalizeUrl(raw: string, base?: string): string | null {
  // Browsers trim C0 controls and spaces at both ends, then drop tabs and newlines inside.
  if (raw.length > MAX_RAW_LENGTH) return null;
  const cleaned = trimControls(raw).replace(/[\t\n\r]/g, "");
  if (cleaned === "") return null;
  let url: URL;
  try {
    url = base === undefined ? new URL(cleaned) : new URL(cleaned, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.hostname === "") return null;
  url.hash = "";
  url.username = "";
  url.password = "";
  const href = url.href;
  return href.length > MAX_URL_LENGTH ? null : href;
}

/** The host of a URL including a non-default port ("example.com:8080"); "" when it does not parse. */
export function hostKey(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

export interface CrawlScope {
  /** True when the URL belongs to the crawl's own site. */
  isInternal(url: string): boolean;
  /** Host (with a non-default port) of the start URL. */
  startHost: string;
  startIsHttps: boolean;
}

/**
 * Decide what is internal. A host is internal when its hostKey equals the start URL's, with a
 * leading "www." ignored on both sides. With `subdomains`, any host ending in "." plus the
 * start host (minus a leading "www.") is internal too. This is an approximation of the
 * registrable domain: it does not consult the public suffix list, so a start URL on
 * "blog.example.com" scopes to "*.blog.example.com", not to "example.com".
 */
export function makeScope(startUrl: string, subdomains: boolean): CrawlScope {
  const startHost = hostKey(startUrl);
  const site = stripWww(startHost);
  let startIsHttps = false;
  try {
    startIsHttps = new URL(startUrl).protocol === "https:";
  } catch {
    // leaves startIsHttps false
  }
  const suffix = "." + site;
  return {
    startHost,
    startIsHttps,
    isInternal(url: string): boolean {
      const host = stripWww(hostKey(url));
      if (host === "") return false;
      if (host === site) return true;
      return subdomains && host.endsWith(suffix);
    },
  };
}

function stripWww(host: string): string {
  return host.startsWith("www.") ? host.slice(4) : host;
}

export interface UrlShape {
  isHttp: boolean;
  urlLength: number;
  hasUppercase: boolean;
  hasUnderscore: boolean;
  hasParams: boolean;
}

/** Facts for the URL issue rules. Uppercase and underscore are judged on the path only (percent escapes ignored). */
export function urlShape(url: string): UrlShape {
  let path = "";
  let search = "";
  let isHttp = false;
  try {
    const u = new URL(url);
    path = u.pathname;
    search = u.search;
    isHttp = u.protocol === "http:";
  } catch {
    isHttp = url.startsWith("http:");
  }
  const letters = path.replace(/%[0-9a-fA-F]{2}/g, "");
  return {
    isHttp,
    urlLength: url.length,
    hasUppercase: /[A-Z]/.test(letters),
    hasUnderscore: letters.includes("_"),
    hasParams: search.length > 1,
  };
}

const EXTENSION_KINDS: Record<string, ResourceKind> = {
  html: "html", htm: "html", xhtml: "html", php: "html", asp: "html", aspx: "html",
  css: "css",
  js: "js", mjs: "js", cjs: "js",
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", avif: "image",
  svg: "image", ico: "image", bmp: "image", tif: "image", tiff: "image",
  pdf: "pdf",
};

/** Classify a response: by MIME type first, then by the URL path extension (also when the type is missing or generic octet-stream), else "other". */
export function kindFromContentType(contentType: string | null, url: string): ResourceKind {
  const mime = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (mime === "text/html" || mime === "application/xhtml+xml") return "html";
  if (mime === "text/css") return "css";
  if (mime === "text/javascript" || mime === "application/javascript" || mime === "application/x-javascript"
    || mime === "application/ecmascript" || mime === "text/ecmascript" || mime === "application/x-ecmascript") return "js";
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime !== "" && mime !== "application/octet-stream" && mime !== "binary/octet-stream") return "other";
  let path = "";
  try {
    path = new URL(url).pathname;
  } catch {
    path = url.split(/[?#]/)[0];
  }
  const dot = path.lastIndexOf(".");
  if (dot < 0 || path.indexOf("/", dot) >= 0) return "other";
  return EXTENSION_KINDS[path.slice(dot + 1).toLowerCase()] ?? "other";
}
