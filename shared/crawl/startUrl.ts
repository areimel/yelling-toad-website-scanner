// The one URL the page may hand to main (crawl:start). Pure; the same check runs in the form and in the handler.

export const START_URL_MAX = 2048;

export const START_URL_ERRORS = {
  empty: "Enter a web address, for example https://example.com",
  scheme: "Only http and https addresses can be crawled",
  credentials: "Remove the user name and password from the address",
  long: "That address is too long",
} as const;

export type StartUrlResult = { ok: true; url: string } | { ok: false; error: string };

const WITH_AUTHORITY = /^[a-z][a-z0-9+.-]*:\/\//i;
// A bare `host:port` looks like a scheme to URL; these are the schemes that never take `//` and must be refused.
const OTHER_SCHEME = /^(javascript|data|mailto|file|ftp|tel|sms|about|blob|vbscript|view-source|chrome|ws|wss):/i;

/**
 * Trims, adds https:// when no scheme is given, and accepts only http and https with a host and no user name or
 * password. Private and local hosts (localhost, 192.168.x.x, ports) are allowed. Returns the normalised href,
 * without a fragment.
 */
export function parseStartUrl(raw: string): StartUrlResult {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return { ok: false, error: START_URL_ERRORS.empty };
  if (text.length > START_URL_MAX) return { ok: false, error: START_URL_ERRORS.long };
  if (!WITH_AUTHORITY.test(text) && OTHER_SCHEME.test(text)) return { ok: false, error: START_URL_ERRORS.scheme };
  const candidate = WITH_AUTHORITY.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, error: START_URL_ERRORS.empty };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, error: START_URL_ERRORS.scheme };
  if (url.username !== "" || url.password !== "") return { ok: false, error: START_URL_ERRORS.credentials };
  if (url.hostname === "") return { ok: false, error: START_URL_ERRORS.empty };
  url.hash = "";
  if (url.href.length > START_URL_MAX) return { ok: false, error: START_URL_ERRORS.long };
  return { ok: true, url: url.href };
}

/** The host (with its port) of an absolute address, or "" when it does not parse. */
export function hostOfUrl(url: string): string {
  try { return new URL(url).host; } catch { return ""; }
}
