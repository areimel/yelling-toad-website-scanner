// robots.txt per origin, fetched through the crawler's own fetcher. A 2xx is parsed; a 4xx (404 included) or an unusable
// answer means everything is allowed (RFC 9309) and is cached. A 5xx, a timeout or any network failure is NOT cached as an
// answer: the origin's URLs wait (their requests sit in `allowed()`, nothing is fetched) while the fetch is retried up to
// 3 times in all, 5 s apart; after the third failure it logs one warning and allows everything, cached. An aborted fetch
// (pause or stop) is never cached. Redirects are followed (at most 5 hops). Never imports electron.
import type { FetchResult } from "../../shared/crawl/facts";
import type { FetchOptions } from "./fetcher";
import { ALLOW_ALL, crawlDelayMs, isAllowed, parseRobots, type RobotsRules } from "./robots";

const MAX_ROBOTS_BYTES = 500 * 1024;
const MAX_HOPS = 5;
const MAX_ATTEMPTS = 3;
const RETRY_MS = 5000;

export interface RobotsCacheOptions {
  userAgent: string;
  timeoutMs: number;
  signal: AbortSignal;
  fetchOnce(url: string, o: FetchOptions): Promise<FetchResult>;
  /** Told the Crawl-delay (ms, or null) of a host once its robots.txt is in. */
  onDelay(host: string, ms: number | null): void;
  /** Worker log (one warning when the retries are used up). */
  log?(level: "info" | "warn" | "error", msg: string): void;
  /** Wait between attempts (default 5000 ms); the wait ends early when the signal aborts. */
  retryMs?: number;
}

/** Sleeps `ms`, or less when the signal aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) { resolve(); return; }
    const done = (): void => { clearTimeout(t); signal.removeEventListener("abort", done); resolve(); };
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

export function createRobotsCache(o: RobotsCacheOptions) {
  const cache = new Map<string, Promise<RobotsRules>>();
  const retryMs = o.retryMs ?? RETRY_MS;

  /** The rules, ALLOW_ALL for a definitive "no file", or null when the answer is not known yet (retry later). */
  async function tryLoad(origin: string): Promise<RobotsRules | null> {
    let url = `${origin}/robots.txt`;
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      // kindOf "html" makes the fetcher read and decode the text body (it skips bodies of other kinds).
      const r = await o.fetchOnce(url, {
        userAgent: o.userAgent, timeoutMs: o.timeoutMs, maxHtmlBytes: MAX_ROBOTS_BYTES, signal: o.signal, kindOf: () => "html",
      });
      if (o.signal.aborted) return null;
      if (r.status !== null && r.status >= 300 && r.status < 400 && r.redirectUrl !== null) { url = r.redirectUrl; continue; }
      if (r.status !== null && r.status >= 200 && r.status < 300 && r.body !== null) return parseRobots(r.body);
      if (r.status === null || r.error !== null || r.status >= 500) return null;   // unknown for now
      return ALLOW_ALL;                                                           // 4xx and anything unusable
    }
    return ALLOW_ALL;
  }

  async function load(origin: string): Promise<RobotsRules | null> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let rules: RobotsRules | null = null;
      try { rules = await tryLoad(origin); } catch { rules = null; }
      if (o.signal.aborted) return null;
      if (rules !== null) return rules;
      if (attempt < MAX_ATTEMPTS) await sleep(retryMs, o.signal);
      if (o.signal.aborted) return null;
    }
    o.log?.("warn", `Could not read ${origin}/robots.txt after ${MAX_ATTEMPTS} tries; crawling it without robots rules`);
    return ALLOW_ALL;
  }

  function rulesFor(url: string): Promise<RobotsRules> {
    let origin: string;
    let host: string;
    try { const u = new URL(url); origin = u.origin; host = u.host; } catch { return Promise.resolve(ALLOW_ALL); }
    let p = cache.get(origin);
    if (p === undefined) {
      const fresh: Promise<RobotsRules> = load(origin).then((rules) => {
        if (rules === null) {
          if (cache.get(origin) === fresh) cache.delete(origin);   // aborted: never cached
          return ALLOW_ALL;                                         // the caller sees the aborted signal
        }
        o.onDelay(host, crawlDelayMs(rules));
        return rules;
      });
      p = fresh;
      cache.set(origin, fresh);
    }
    return p;
  }

  return {
    /** Whether the crawler may fetch `url` (fetches the origin's robots.txt the first time). */
    async allowed(url: string): Promise<boolean> {
      return isAllowed(await rulesFor(url), url);
    },
  };
}

export type RobotsCache = ReturnType<typeof createRobotsCache>;
