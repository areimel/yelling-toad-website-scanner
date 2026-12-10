// What happens to one URL taken from the queue: the async part (robots check, fetch, render, extract) returns an
// Outcome, and applyOutcome writes it to the store in one synchronous go. Never imports electron.
//
// Link-following rules (decided here, applied by applyOutcome):
// - Every link target gets a urls row (enqueued before saveLinks), so every link is recorded.
// - A target is "wanted" (will be fetched) when:
//   - anchor: the link may be followed (no rel=nofollow unless config.followNofollow, and the page itself is not
//     nofollow by meta robots or X-Robots-Tag), and, internal, depth + 1 is within maxDepth; external, checkExternal.
//   - img, css, js, iframe: internal, or external with checkExternal (no depth limit: they belong to a crawled page).
//   - canonical: as an anchor without the nofollow test. Redirect and meta refresh targets: internal, or external with
//     checkExternal, at the same depth as the URL (a redirect is not a click).
//   - and, for every kind of target, its file type is fetched: wantsTarget(config.fetchTypes, link type, url) is true
//     (pages always; PDFs, images, CSS, JS, videos, fonts and typed extensions only when switched on). The start URL
//     is never a target and is always fetched.
// - A target that is not wanted and is new is marked skipped ("limit") and remembered as held; when a later wanted
//   link reaches a held URL it is revived (queued again), so "skipped" only sticks when no path allowed it. A file
//   skipped for its type gets a kind hint (kindHint) so it is listed (Images view) and img_missing_alt still fires.
// - External URLs are checked (HEAD, GET on 405/501) and never followed further: an external redirect is recorded
//   (redirect_url) but its target is not queued. Every internal URL is fetched the same way (GET, body read only
//   for HTML), so an internal resource that turns out to be HTML is crawled like a page.
import { kindHint, wantsTarget } from "../../shared/crawl/fetchTypes";
import type { CrawlConfig, CrawlMode } from "../../shared/crawl/types";
import { LINK_TYPE, URL_STATE, type FetchResult, type LinkTypeName, type LinkTypeValue, type ResourceKind, type PageFacts, type RuleContext, type UrlFacts } from "../../shared/crawl/facts";
import type { LiveIssueId } from "../../shared/crawl/issues";
import type { RenderResult } from "../../shared/crawl/protocol";
import type { CrawlStore, LinkInput, QueuedUrl } from "./crawlStore";
import type { FetchOptions } from "./fetcher";
import { MAX_LINKS_PER_PAGE, extractPageEx } from "./htmlExtract";
import { hasNofollow, xRobotsTokens } from "./indexability";
import { liveIssues } from "./issueRules";
import type { RobotsCache } from "./robotsCache";
import { buildUrlFacts } from "./urlFacts";
import { kindFromContentType, normalizeUrl, urlShape, type CrawlScope } from "./urlNorm";

export type RenderOutcome = Omit<RenderResult, "t" | "reqId">;
export type RenderFn = (url: string, timeoutMs: number, settleMs: number) => Promise<RenderOutcome>;
export type FetchFn = (url: string, o: FetchOptions) => Promise<FetchResult>;
export type CheckFn = (url: string, o: Omit<FetchOptions, "method" | "maxHtmlBytes" | "maxOtherBytes">) => Promise<FetchResult>;

export interface PipelineDeps {
  config: CrawlConfig;
  mode: CrawlMode;
  scope: CrawlScope;
  ruleCtx: RuleContext;
  maxHtmlBytes: number;
  fetchOnce: FetchFn;
  checkExternal: CheckFn;
  robots: RobotsCache | null;
  render?: RenderFn;
}

interface LinkSpec { type: LinkTypeValue; anchor: string | null; alt: string | null; nofollow: boolean }
export interface Target { url: string; internal: boolean; want: boolean; depth: number; link: LinkSpec; kind?: ResourceKind | null }

export type Outcome =
  | { kind: "aborted" }
  | { kind: "blocked" }
  | {
    kind: "saved"; facts: UrlFacts; headers: [string, string][]; issues: LiveIssueId[];
    targets: Target[]; redirectIndex: number | null; savesLinks: boolean;
    /** A message for the worker log (a page that hit a cap), if any. */
    note?: string;
  };

const ABORTED: Outcome = { kind: "aborted" };

function linkOf(type: LinkTypeValue, anchor: string | null = null, alt: string | null = null, nofollow = false): LinkSpec {
  return { type, anchor, alt, nofollow };
}

/** A target: `want` is the link rules AND the file type switches; `kind` is the hint kept when it is not fetched. */
function target(d: Pick<PipelineDeps, "config">, name: LinkTypeName, url: string, t: Omit<Target, "want" | "kind" | "url">, want: boolean): Target {
  return { url, ...t, want: want && wantsTarget(d.config.fetchTypes, name, url), kind: kindHint(name, url) };
}

/** The link targets of one page, in document order, then canonicals, then the meta refresh. Pure. */
export function pageTargets(item: QueuedUrl, page: PageFacts, headers: [string, string][], d: Pick<PipelineDeps, "config" | "scope">): Target[] {
  const { config, scope } = d;
  const pageNofollow = hasNofollow(page.metaRobots, xRobotsTokens(headers));
  const next = item.depth + 1;
  const depthOk = config.maxDepth === 0 || next <= config.maxDepth;
  const out: Target[] = [];
  for (const l of page.links) {
    const internal = scope.isInternal(l.href);
    if (l.type === "a") {
      const nofollow = l.nofollow || pageNofollow;
      const follow = !pageNofollow && (config.followNofollow || !l.nofollow);
      const want = follow && (internal ? depthOk : config.checkExternal);
      out.push(target(d, "a", l.href, { internal, depth: next, link: linkOf(LINK_TYPE.a, l.text, null, nofollow) }, want));
    } else {
      out.push(target(d, l.type, l.href, { internal, depth: next, link: linkOf(LINK_TYPE[l.type], null, l.alt) }, internal || config.checkExternal));
    }
  }
  for (const c of page.canonicals) {
    const internal = scope.isInternal(c);
    out.push(target(d, "canonical", c, { internal, depth: next, link: linkOf(LINK_TYPE.canonical) }, internal ? depthOk : config.checkExternal));
  }
  const refresh = page.metaRefresh?.url ?? null;
  if (refresh !== null) {
    const internal = scope.isInternal(refresh);
    out.push(target(d, "refresh", refresh, { internal, depth: item.depth, link: linkOf(LINK_TYPE.refresh) }, internal || config.checkExternal));
  }
  return out;
}

function saved(item: QueuedUrl, fetch: FetchResult, d: PipelineDeps, extra: {
  page?: PageFacts | null; rendered?: boolean; renderError?: string | null; targets?: Target[]; redirectIndex?: number | null;
  note?: string;
} = {}): Outcome {
  const page = extra.page ?? null;
  const facts = buildUrlFacts({
    url: item.url, internal: item.internal, depth: item.depth, blocked: false, fetch, page,
    rendered: extra.rendered ?? false, renderError: extra.renderError ?? null, shape: urlShape(item.url),
  });
  const targets = extra.targets ?? [];
  return {
    kind: "saved", facts, headers: fetch.headers, issues: liveIssues(facts, d.ruleCtx), targets,
    redirectIndex: extra.redirectIndex ?? null, savesLinks: targets.length > 0 || page !== null,
    ...(extra.note !== undefined ? { note: extra.note } : {}),
  };
}

/** A FetchResult for a URL whose processing failed in the crawler itself. */
export function failedFetch(url: string, detail: string): FetchResult {
  return {
    url, ok: false, status: null, statusText: null, headers: [], contentType: null, kind: kindFromContentType(null, url), size: null,
    responseMs: null, redirectUrl: null, body: null, truncated: false, error: "other", errorDetail: detail.slice(0, 200),
  };
}

/** The outcome recorded for a URL whose processing threw: error "other", no links. */
export function errorOutcome(item: QueuedUrl, d: PipelineDeps, detail: string): Outcome {
  return saved(item, failedFetch(item.url, detail), d);
}

function abortable<T>(p: Promise<T>, signal: AbortSignal): Promise<T | typeof ABORTED> {
  if (signal.aborted) return Promise.resolve(ABORTED);
  return new Promise((resolve, reject) => {
    const onAbort = () => resolve(ABORTED);
    signal.addEventListener("abort", onAbort, { once: true });
    p.then((v) => { signal.removeEventListener("abort", onAbort); resolve(v); },
      (e: unknown) => { signal.removeEventListener("abort", onAbort); reject(e); });
  });
}

async function renderPage(url: string, d: PipelineDeps, signal: AbortSignal): Promise<RenderOutcome | typeof ABORTED> {
  const render = d.render as RenderFn;
  try {
    return await abortable(render(url, d.config.timeoutMs, d.config.renderWaitMs), signal);
  } catch (e) {
    return { ok: false, finalUrl: null, status: null, html: null, truncated: false, error: e instanceof Error ? e.message : "Rendering failed" };
  }
}

async function internalOutcome(item: QueuedUrl, fetch: FetchResult, d: PipelineDeps, signal: AbortSignal): Promise<Outcome> {
  const { status } = fetch;
  if (status !== null && status >= 300 && status < 400 && fetch.redirectUrl !== null) {
    const internal = d.scope.isInternal(fetch.redirectUrl);
    const t = target(d, "redirect", fetch.redirectUrl, { internal, depth: item.depth, link: linkOf(LINK_TYPE.redirect) }, internal || d.config.checkExternal);
    return saved(item, fetch, d, { targets: [t], redirectIndex: 0 });
  }
  if (fetch.kind !== "html" || fetch.body === null || status === null || status < 200 || status >= 300) return saved(item, fetch, d);

  let html = fetch.body;
  let base = item.url;
  let used = fetch;
  let rendered = false;
  let renderError: string | null = null;
  if (d.mode === "rendered" && d.render !== undefined) {
    const r = await renderPage(item.url, d, signal);
    if ("kind" in r || signal.aborted) return ABORTED;
    if (r.ok && r.html !== null) {
      html = r.html;
      rendered = true;
      base = (r.finalUrl !== null ? normalizeUrl(r.finalUrl) : null) ?? item.url;
      if (r.truncated) used = { ...fetch, truncated: true };
    } else {
      renderError = r.error ?? "Rendering failed";
    }
  }
  const { facts: page, droppedLinks } = extractPageEx(html, base, normalizeUrl);
  const note = droppedLinks > 0 ? `${item.url} has more than ${MAX_LINKS_PER_PAGE} links: ${droppedLinks} were not recorded` : undefined;
  return saved(item, used, d, { page, rendered, renderError, note, targets: pageTargets(item, page, fetch.headers, d) });
}

/** Robots check, fetch (or external check), render and extract one URL. Never writes; never throws on a fetch error. */
export async function processUrl(item: QueuedUrl, d: PipelineDeps, signal: AbortSignal): Promise<Outcome> {
  if (signal.aborted) return ABORTED;
  const { config } = d;
  if (!item.internal) {
    const fetch = await d.checkExternal(item.url, { userAgent: config.userAgent, timeoutMs: config.timeoutMs, signal, kindOf: kindFromContentType });
    return signal.aborted ? ABORTED : saved(item, fetch, d);
  }
  if (d.robots !== null) {
    const allowed = await d.robots.allowed(item.url);
    if (signal.aborted) return ABORTED;
    if (!allowed) return { kind: "blocked" };
  }
  const fetch = await d.fetchOnce(item.url, {
    userAgent: config.userAgent, timeoutMs: config.timeoutMs, maxHtmlBytes: d.maxHtmlBytes, signal, kindOf: kindFromContentType,
  });
  if (signal.aborted) return ABORTED;
  return internalOutcome(item, fetch, d, signal);
}

/**
 * Writes one outcome: enqueues every target first, then the page's links in one saveLinks call, then the URL row.
 * A target no wanted link has reached yet is marked skipped ("limit") and held; a later wanted link revives it (enqueue
 * says whether a known row is held). Call inside the store's open batch.
 */
export function applyOutcome(store: CrawlStore, item: QueuedUrl, outcome: Outcome): void {
  if (outcome.kind === "aborted") { store.requeue(item.id); return; }
  if (outcome.kind === "blocked") { store.markSkipped(item.id, "blocked_robots"); return; }
  const links: LinkInput[] = [];
  let redirectTo: number | null = null;
  outcome.targets.forEach((t, i) => {
    const { id, isNew, held } = store.enqueue(t.url, { internal: t.internal, depth: t.depth, foundFrom: item.id });
    if (t.want) {
      if (held) store.revive(id);
    } else if (isNew) {
      store.markSkipped(id, "limit", t.kind ?? undefined);
    }
    if (i === outcome.redirectIndex) redirectTo = id;
    links.push({ toId: id, ...t.link });
  });
  if (outcome.savesLinks) store.saveLinks(item.id, links);
  store.saveUrl(item.id, outcome.facts, { headers: outcome.headers, issues: outcome.issues, redirectTo, state: URL_STATE.done });
}

/**
 * applyOutcome with a safety net: the page's writes run in a savepoint, so if one throws, everything it wrote and every
 * counter it moved is undone before the fallback error row is written (the counters then match the database).
 * Returns the error message when the fallback was used, else null.
 */
export function applyGuarded(store: CrawlStore, item: QueuedUrl, outcome: Outcome, d: PipelineDeps): string | null {
  try {
    store.guarded(() => applyOutcome(store, item, outcome));
    return null;
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 300);
    store.guarded(() => applyOutcome(store, item, errorOutcome(item, d, msg)));
    return msg;
  }
}
