// Pure helpers for the fetcher: error classification, charset sniffing, body decoding, header lists.
// No I/O and no electron, so vitest loads it directly.

import type { FetchErrorKind } from "../../shared/crawl/facts";

export const MAX_HEADERS = 64;
export const MAX_HEADER_VALUE = 8 * 1024;

const DNS = new Set(["ENOTFOUND", "EAI_AGAIN", "EAI_NODATA", "EAI_NONAME"]);
const REFUSED = new Set(["ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "EPIPE", "ECONNABORTED", "UND_ERR_SOCKET"]);
const TIMEOUT = new Set(["UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "ETIMEDOUT"]);
const TLS_CODES = new Set(["DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN", "ERR_SSL_PROTOCOL_ERROR"]);

const DETAIL: Record<FetchErrorKind, string> = {
  dns: "The host name could not be resolved.",
  refused: "The connection was refused or dropped.",
  tls: "The secure connection could not be verified.",
  timeout: "The server did not answer in time.",
  "too-large": "The response was too large.",
  other: "The request failed.",
};

/** Every `code` along the `cause` chain (at most 6 deep), outermost first. */
function codesOf(e: unknown): string[] {
  const codes: string[] = [];
  let cur: unknown = e;
  for (let i = 0; i < 6 && cur && typeof cur === "object"; i++) {
    const c = (cur as { code?: unknown }).code;
    if (typeof c === "string") codes.push(c);
    cur = (cur as { cause?: unknown }).cause;
  }
  return codes;
}

function isAbort(e: unknown): boolean {
  let cur: unknown = e;
  for (let i = 0; i < 6 && cur && typeof cur === "object"; i++) {
    const n = (cur as { name?: unknown }).name;
    if (n === "AbortError" || n === "TimeoutError") return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

/** Map a thrown fetch error to a kind and a fixed one-line detail. `timedOut`: our own timer fired the abort. */
export function classifyError(e: unknown, timedOut: boolean): { kind: FetchErrorKind; detail: string } {
  const codes = codesOf(e);
  const has = (set: Set<string>) => codes.some((c) => set.has(c));
  let kind: FetchErrorKind = "other";
  if (timedOut || has(TIMEOUT)) kind = "timeout";
  else if (has(DNS)) kind = "dns";
  else if (codes.some((c) => c.startsWith("CERT_") || c.startsWith("ERR_TLS_") || c.startsWith("UNABLE_TO_VERIFY_") || TLS_CODES.has(c))) kind = "tls";
  else if (has(REFUSED)) kind = "refused";
  else if (isAbort(e)) kind = "other";
  return { kind, detail: DETAIL[kind] };
}

/** The media type of a Content-Type value, lowercased, no parameters; null when absent or empty. */
export function mimeOf(contentType: string | null): string | null {
  if (!contentType) return null;
  const m = contentType.split(";")[0].trim().toLowerCase();
  return m === "" ? null : m;
}

/** A label TextDecoder accepts, or null. */
function validLabel(label: string): string | null {
  const l = label.trim().replace(/^["']|["']$/g, "").toLowerCase();
  if (l === "") return null;
  try { return new TextDecoder(l).encoding; } catch { return null; }
}

/**
 * The character set of a body: the Content-Type charset, else a byte-order mark, else a `<meta charset>` or
 * `http-equiv` declaration in the first 2048 bytes, else utf-8. Unknown labels fall through to the next source.
 */
export function charsetOf(contentType: string | null, head: Uint8Array): string {
  const fromHeader = /charset\s*=\s*("[^"]*"|'[^']*'|[^\s;]+)/i.exec(contentType ?? "");
  const h = fromHeader ? validLabel(fromHeader[1]) : null;
  if (h) return h;
  if (head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) return "utf-8";
  if (head[0] === 0xff && head[1] === 0xfe) return "utf-16le";
  if (head[0] === 0xfe && head[1] === 0xff) return "utf-16be";
  const text = new TextDecoder("latin1").decode(head.subarray(0, 2048));
  const direct = /<meta\s[^>]*?charset\s*=\s*["']?\s*([A-Za-z0-9_.:-]+)/i.exec(text);
  const m = direct ? validLabel(direct[1]) : null;
  return m ?? "utf-8";
}

/** Decode HTML bytes with the charset from `charsetOf`. Never throws; a BOM is stripped. */
export function decodeBody(bytes: Uint8Array, contentType: string | null): string {
  const label = charsetOf(contentType, bytes);
  try { return new TextDecoder(label).decode(bytes); } catch { return new TextDecoder("utf-8").decode(bytes); }
}

/** Header list for storage: lowercased names in arrival order, at most 64, values cut to 8 KB, set-cookie kept apart. */
export function headerPairs(headers: Headers): [string, string][] {
  const out: [string, string][] = [];
  const add = (k: string, v: string) => { if (out.length < MAX_HEADERS) out.push([k.toLowerCase(), v.length > MAX_HEADER_VALUE ? v.slice(0, MAX_HEADER_VALUE) : v]); };
  headers.forEach((v, k) => { if (k.toLowerCase() !== "set-cookie") add(k, v); });
  for (const c of headers.getSetCookie?.() ?? []) add("set-cookie", c);
  return out;
}
