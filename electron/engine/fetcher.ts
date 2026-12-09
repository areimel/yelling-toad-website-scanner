// One HTTP request for the crawler. Never follows redirects, never throws: a failure becomes a FetchResult with
// `error`. Node's global fetch (undici); the whole request, body included, is covered by one timeout.

import type { FetchResult, ResourceKind } from "../../shared/crawl/facts";
import { classifyError, decodeBody, headerPairs, mimeOf } from "./fetchCore";
import { normalizeUrl } from "./urlNorm";

export interface FetchOptions {
  userAgent: string;
  timeoutMs: number;
  /** HTML bodies are read up to this many bytes, then cut (`truncated`). */
  maxHtmlBytes: number;
  /** Non-HTML bodies are only counted, up to this many bytes (default 5 MB), when Content-Length is missing. */
  maxOtherBytes?: number;
  method?: "GET" | "HEAD";
  /** Aborting it ends the request with error "other", detail "Stopped". */
  signal?: AbortSignal;
  kindOf(contentType: string | null, url: string): ResourceKind;
}

const DEFAULT_MAX_OTHER = 5 * 1024 * 1024;
const ACCEPT = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8";

function empty(url: string): FetchResult {
  return {
    url, ok: false, status: null, statusText: null, headers: [], contentType: null, kind: "other", size: null,
    responseMs: null, redirectUrl: null, body: null, truncated: false, error: null, errorDetail: null,
  };
}

/** Read up to `limit` bytes; cancels the stream once the limit is passed. `bytes` is cut to the limit. */
async function readCapped(body: ReadableStream<Uint8Array> | null, limit: number): Promise<{ bytes: Uint8Array; count: number; cut: boolean }> {
  if (!body) return { bytes: new Uint8Array(0), count: 0, cut: false };
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let count = 0;
  let cut = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      count += value.length;
      if (count > limit) { cut = true; break; }
    }
  } finally {
    if (cut) await reader.cancel().catch(() => undefined);
    else reader.releaseLock();
  }
  const keep = Math.min(count, limit);
  const bytes = new Uint8Array(keep);
  let at = 0;
  for (const c of chunks) {
    if (at >= keep) break;
    const part = c.length > keep - at ? c.subarray(0, keep - at) : c;
    bytes.set(part, at);
    at += part.length;
  }
  return { bytes, count, cut };
}

async function run(url: string, o: FetchOptions, readBody: boolean): Promise<FetchResult> {
  const out = empty(url);
  const fail = (kind: NonNullable<FetchResult["error"]>, detail: string): FetchResult => ({ ...out, ok: false, error: kind, errorDetail: detail });
  if (o.signal?.aborted) return fail("other", "Stopped");

  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, o.timeoutMs);
  const onAbort = () => ac.abort();
  o.signal?.addEventListener("abort", onAbort, { once: true });
  const started = performance.now();
  try {
    const res = await fetch(url, {
      method: o.method ?? "GET", redirect: "manual", signal: ac.signal,
      headers: { "user-agent": o.userAgent, accept: ACCEPT, "accept-language": "en" },
    });
    out.responseMs = Math.round(performance.now() - started);
    out.status = res.status;
    out.statusText = res.statusText || null;
    out.headers = headerPairs(res.headers);
    const mime = mimeOf(res.headers.get("content-type"));
    out.contentType = mime;
    out.kind = o.kindOf(mime, url);
    const length = Number(res.headers.get("content-length"));
    const declared = res.headers.has("content-length") && Number.isFinite(length) && length >= 0 ? length : null;

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      out.redirectUrl = loc ? normalizeUrl(loc, url) : null;
      await res.body?.cancel().catch(() => undefined);
      out.size = declared;
    } else if (!readBody || (o.method ?? "GET") === "HEAD") {
      await res.body?.cancel().catch(() => undefined);
      out.size = declared;
    } else if (out.kind === "html") {
      const { bytes, cut } = await readCapped(res.body, o.maxHtmlBytes);
      out.size = bytes.length;
      out.truncated = cut;
      out.body = decodeBody(bytes, res.headers.get("content-type"));
    } else if (declared !== null) {
      await res.body?.cancel().catch(() => undefined);
      out.size = declared;
    } else {
      const { count, cut } = await readCapped(res.body, o.maxOtherBytes ?? DEFAULT_MAX_OTHER);
      out.size = cut ? o.maxOtherBytes ?? DEFAULT_MAX_OTHER : count;
    }
    out.ok = true;
    return out;
  } catch (e) {
    if (o.signal?.aborted && !timedOut) return { ...out, ok: false, error: "other", errorDetail: "Stopped", body: null };
    const { kind, detail } = classifyError(e, timedOut);
    return { ...out, ok: false, body: null, error: kind, errorDetail: detail };
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener("abort", onAbort);
  }
}

/** One request. Never follows a redirect and never throws. */
export function fetchOnce(url: string, o: FetchOptions): Promise<FetchResult> {
  return run(url, o, true);
}

/** Check an external link: HEAD, and on 405 or 501 a GET whose body is cancelled at once. */
export async function checkExternal(url: string, o: Omit<FetchOptions, "method" | "maxHtmlBytes" | "maxOtherBytes">): Promise<FetchResult> {
  const opts: FetchOptions = { ...o, maxHtmlBytes: 0, method: "HEAD" };
  const head = await run(url, opts, false);
  if (head.status !== 405 && head.status !== 501) return head;
  return run(url, { ...opts, method: "GET" }, false);
}
