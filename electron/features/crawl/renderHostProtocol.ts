// The wire protocol between the CLI (cli/renderClient.ts) and the render host (electron/renderHost.ts), carried by
// Node's child-process IPC channel. Pure: no electron. Each side validates what the other sends; neither trusts it.
//
//   parent -> host   {t: "prepare", concurrency, userAgent}   once, after "ready"
//                    {t: "render", id, req}                    req is a RenderRequest; the host sanitizes it again
//                    {t: "print", id, html}                    print a report's HTML to a PDF; needs no "prepare"
//   host -> parent   {t: "ready"}                              app ready, waiting for "prepare"
//                    {t: "rendered", id, result}               one per render, whatever the outcome
//                    {t: "printed", id, pdf | error}           the PDF as base64, or why there is none
//                    {t: "error", message}                     the host cannot go on (it then exits)
import { CRAWL_USER_AGENT_MAX } from "../../../shared/crawl/crawlSettings";
import type { RenderRequest } from "../../../shared/crawl/protocol";
import { HTML_CAP, type RenderOutcome } from "./renderCore";

export const MAX_HOST_CONCURRENCY = 20;
/** Longest error text accepted from the host. */
export const MAX_ERROR_CHARS = 2000;

export interface PrepareMessage { t: "prepare"; concurrency: number; userAgent: string }
export interface RenderMessage { t: "render"; id: number; req: RenderRequest }
export interface PrintMessage { t: "print"; id: number; html: string }
export type ParentToHost = PrepareMessage | RenderMessage | PrintMessage;

/** Longest report HTML the host will print, and longest base64 PDF the client will accept. */
export const MAX_PRINT_HTML_CHARS = 2_000_000;
export const MAX_PRINT_PDF_CHARS = 70_000_000;

export interface ReadyHostMessage { t: "ready" }
export interface RenderedHostMessage { t: "rendered"; id: number; result: RenderOutcome }
export interface ErrorHostMessage { t: "error"; message: string }
export type PrintedHostMessage = { t: "printed"; id: number; pdf: string } | { t: "printed"; id: number; error: string };
export type HostToParent = ReadyHostMessage | RenderedHostMessage | PrintedHostMessage | ErrorHostMessage;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const isId = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isNullableStr = (x: unknown, max: number): boolean => x === null || (typeof x === "string" && x.length <= max);

/** A message from the parent, or null when it is not one the host may act on. A render's URL is checked later by sanitizeRenderRequest. */
export function parseParentMessage(m: unknown): ParentToHost | null {
  if (!isObj(m)) return null;
  if (m.t === "prepare") {
    const { concurrency, userAgent } = m;
    if (!isNum(concurrency) || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > MAX_HOST_CONCURRENCY) return null;
    if (typeof userAgent !== "string" || userAgent.length > CRAWL_USER_AGENT_MAX) return null;
    return { t: "prepare", concurrency, userAgent };
  }
  if (m.t === "render") {
    const { id, req } = m;
    if (!isId(id) || !isObj(req)) return null;
    if (typeof req.url !== "string" || req.url.length > 2048 || !isNum(req.timeoutMs) || !isNum(req.settleMs)) return null;
    return { t: "render", id, req: { t: "render", reqId: id, url: req.url, timeoutMs: req.timeoutMs, settleMs: req.settleMs } };
  }
  if (m.t === "print") {
    if (!isId(m.id) || typeof m.html !== "string" || m.html.length > MAX_PRINT_HTML_CHARS) return null;
    return { t: "print", id: m.id, html: m.html };
  }
  return null;
}

function parseOutcome(r: unknown): RenderOutcome | null {
  if (!isObj(r) || typeof r.ok !== "boolean" || typeof r.truncated !== "boolean") return null;
  if (!isNullableStr(r.finalUrl, 2048) || !isNullableStr(r.html, HTML_CAP) || !isNullableStr(r.error, MAX_ERROR_CHARS)) return null;
  if (r.status !== null && !(typeof r.status === "number" && Number.isInteger(r.status) && r.status >= 100 && r.status <= 599)) return null;
  if (r.ok && r.html === null) return null;
  return { ok: r.ok, finalUrl: r.finalUrl as string | null, status: r.status as number | null, html: r.html as string | null, truncated: r.truncated, error: r.error as string | null };
}

/** A message from the host, or null when it is not one the client may act on. */
export function parseHostMessage(m: unknown): HostToParent | null {
  if (!isObj(m)) return null;
  if (m.t === "ready") return { t: "ready" };
  if (m.t === "error") return typeof m.message === "string" ? { t: "error", message: m.message.slice(0, MAX_ERROR_CHARS) } : null;
  if (m.t === "rendered") {
    if (!isId(m.id)) return null;
    const result = parseOutcome(m.result);
    return result === null ? null : { t: "rendered", id: m.id, result };
  }
  if (m.t === "printed") {
    if (!isId(m.id)) return null;
    if (typeof m.pdf === "string" && m.pdf.length <= MAX_PRINT_PDF_CHARS) return { t: "printed", id: m.id, pdf: m.pdf };
    if (typeof m.error === "string") return { t: "printed", id: m.id, error: m.error.slice(0, MAX_ERROR_CHARS) };
    return null;
  }
  return null;
}
