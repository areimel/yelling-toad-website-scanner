// robots.txt per origin, fetched once through the crawler's own fetcher. Missing, failed, 4xx, 5xx or unreadable:
// everything is allowed. Redirects are followed (at most 5 hops, as RFC 9309 asks). Never imports electron.
import type { FetchResult } from "../../shared/crawl/facts";
import type { FetchOptions } from "./fetcher";
import { ALLOW_ALL, crawlDelayMs, isAllowed, parseRobots, type RobotsRules } from "./robots";

const MAX_ROBOTS_BYTES = 500 * 1024;
const MAX_HOPS = 5;

export interface RobotsCacheOptions {
  userAgent: string;
  timeoutMs: number;
  signal: AbortSignal;
  fetchOnce(url: string, o: FetchOptions): Promise<FetchResult>;
  /** Told the Crawl-delay (ms, or null) of a host once its robots.txt is in. */
  onDelay(host: string, ms: number | null): void;
}

export function createRobotsCache(o: RobotsCacheOptions) {
  const cache = new Map<string, Promise<RobotsRules>>();

  async function load(origin: string): Promise<RobotsRules> {
    let url = `${origin}/robots.txt`;
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      // kindOf "html" makes the fetcher read and decode the text body (it skips bodies of other kinds).
      const r = await o.fetchOnce(url, {
        userAgent: o.userAgent, timeoutMs: o.timeoutMs, maxHtmlBytes: MAX_ROBOTS_BYTES, signal: o.signal, kindOf: () => "html",
      });
      if (r.status !== null && r.status >= 300 && r.status < 400 && r.redirectUrl !== null) { url = r.redirectUrl; continue; }
      if (r.status !== null && r.status >= 200 && r.status < 300 && r.body !== null) return parseRobots(r.body);
      return ALLOW_ALL;
    }
    return ALLOW_ALL;
  }

  function rulesFor(url: string): Promise<RobotsRules> {
    let origin: string;
    let host: string;
    try { const u = new URL(url); origin = u.origin; host = u.host; } catch { return Promise.resolve(ALLOW_ALL); }
    let p = cache.get(origin);
    if (p === undefined) {
      p = load(origin).catch(() => ALLOW_ALL).then((rules) => { o.onDelay(host, crawlDelayMs(rules)); return rules; });
      cache.set(origin, p);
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
