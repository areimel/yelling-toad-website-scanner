// The pure part of rendered mode (renderPool.ts, renderSession.ts): which URLs a render window may load or go to,
// how big the pool is, when a window is replaced, how long a render may take and how its answer is shaped.
import type { RenderRequest, RenderResult } from "../../../shared/crawl/protocol";

export type RenderOutcome = Omit<RenderResult, "t" | "reqId">;

/** Most characters of rendered HTML sent back to the worker. */
export const HTML_CAP = 5_000_000;
/** Most render windows at once, whatever the crawl concurrency. */
export const MAX_WINDOWS = 2;
/** A window is replaced after this many renders (Chromium leaks a little per page). */
export const RECYCLE_AFTER = 50;
/** The worker gives up on a render request after timeoutMs + settleMs + this. */
export const WORKER_SLACK_MS = 10_000;
/** Answer this long before the worker would give up, so the answer is still wanted. */
export const ANSWER_MARGIN_MS = 3_000;
/** Kept back from a render's budget for reading the DOM. */
export const READ_GRACE_MS = 2_000;
/** A render that would get less than this is not started. */
export const MIN_BUDGET_MS = 250;
/** The error of every request the pool drops because it was destroyed. Main does not pass it on to the worker. */
export const STOPPED = "Stopped";
export const TIMED_OUT = "Timed out";

/**
 * Run in every frame before the page's own scripts: window.print() blocks a hidden window's page for good (there is
 * no one to close the dialog), so it does nothing. alert, confirm and prompt are already off (disableDialogs).
 */
export const PAGE_GUARD_CODE =
  "Object.defineProperty(window, \"print\", { value: function () {}, writable: false, configurable: false });";

/** Read in an isolated world, so the page cannot change what is read. */
export const READ_DOM_CODE = `document.documentElement ? document.documentElement.outerHTML.slice(0, ${HTML_CAP}) : ""`;

const schemeOf = (url: string): string | null => {
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(url);
  return m === null ? null : m[1].toLowerCase();
};

/** Any request of a render window (page, frame, subresource): http, https, data and blob only. */
export function isAllowedRequestUrl(url: string): boolean {
  const s = schemeOf(url);
  return s === "http" || s === "https" || s === "data" || s === "blob";
}

/** A navigation the page itself starts (link, location, redirect): http and https only. */
export function isAllowedNavigation(url: string): boolean {
  const s = schemeOf(url);
  return s === "http" || s === "https";
}

/** Longest a page may take to load, and longest it may settle, whatever the worker asks for. */
export const MAX_TIMEOUT_MS = 120_000;
export const MAX_SETTLE_MS = 30_000;

/**
 * The worker's request as main will act on it: the URL must be http or https, and the two times are clamped to
 * 0..MAX_*. Null when the request must not be loaded (the worker is told the render failed).
 */
export function sanitizeRenderRequest(req: RenderRequest): RenderRequest | null {
  if (typeof req.url !== "string" || req.url.length > 2048 || !isAllowedNavigation(req.url)) return null;
  if (!Number.isFinite(req.timeoutMs) || !Number.isFinite(req.settleMs)) return null;
  return { ...req, timeoutMs: Math.min(MAX_TIMEOUT_MS, Math.max(0, req.timeoutMs)), settleMs: Math.min(MAX_SETTLE_MS, Math.max(0, req.settleMs)) };
}

/** Windows for a crawl of this concurrency: 1 to MAX_WINDOWS. */
export function poolSize(concurrency: number): number {
  if (!Number.isFinite(concurrency)) return 1;
  return Math.max(1, Math.min(MAX_WINDOWS, Math.floor(concurrency)));
}

/** Destroy and replace a window after RECYCLE_AFTER renders, or once it crashed, hung or could not be reset. */
export function shouldRecycle(slot: { renders: number; broken: boolean }): boolean {
  return slot.broken || slot.renders >= RECYCLE_AFTER;
}

/**
 * Milliseconds the render of a request that arrived at `arrivedAt` may take when it starts at `now`: its own
 * timeoutMs + settleMs, cut so the answer (read included) reaches the worker before it gives up. Null when too
 * little is left: the request waited in the queue too long.
 */
export function renderBudget(o: { now: number; arrivedAt: number; timeoutMs: number; settleMs: number }): number | null {
  const own = o.timeoutMs + o.settleMs;
  const deadline = o.arrivedAt + own + WORKER_SLACK_MS - ANSWER_MARGIN_MS;
  const left = deadline - o.now - READ_GRACE_MS;
  const budget = Math.min(own, left);
  return budget >= MIN_BUDGET_MS ? budget : null;
}

/** The main frame's HTTP status from did-navigate (Electron gives -1 or 0 when there is none). */
export function httpStatus(code: unknown): number | null {
  return typeof code === "number" && Number.isInteger(code) && code >= 100 && code <= 599 ? code : null;
}

/** What the isolated-world read returned (untrusted): the HTML, capped, or null when it is not a non-empty string. */
export function shapeHtml(value: unknown): { html: string | null; truncated: boolean } {
  if (typeof value !== "string" || value.length === 0) return { html: null, truncated: false };
  const html = value.length > HTML_CAP ? value.slice(0, HTML_CAP) : value;
  return { html, truncated: html.length >= HTML_CAP };
}

export function failure(error: string, finalUrl: string | null = null, status: number | null = null): RenderOutcome {
  return { ok: false, finalUrl, status, html: null, truncated: false, error: error.slice(0, 200) };
}

/**
 * The answer after the DOM was read (or could not be). HTML that could be read wins, even after a timeout;
 * otherwise the error is `error` (timeout, load failure) or a generic one.
 */
export function buildOutcome(o: { html: unknown; finalUrl: string | null; status: number | null; error: string | null }): RenderOutcome {
  const { html, truncated } = shapeHtml(o.html);
  const finalUrl = o.finalUrl !== null && isAllowedNavigation(o.finalUrl) ? o.finalUrl : null;
  if (html === null) return failure(o.error ?? "The page could not be read", finalUrl, o.status);
  return { ok: true, finalUrl, status: o.status, html, truncated, error: null };
}

/** A did-fail-load that ends a render: main frame only, and not ERR_ABORTED (-3), which a newer navigation causes. */
export function isFatalLoadFailure(code: number, isMainFrame: boolean): boolean {
  return isMainFrame && code !== -3;
}
