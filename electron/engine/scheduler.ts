// Decides which queued URL may start now. Pure: the clock is injected, nothing here waits or fetches.
//
// Rules:
// - At most `concurrency` requests in flight overall.
// - Per host, the politeness delay is max(config.delayMs, robots Crawl-delay for that host). With a delay of 0 a host
//   takes as many parallel requests as the global limit allows. With a delay above 0 the host takes one request at a
//   time, and the next one starts no sooner than `delay` ms after the previous one on that host ended.
// - Candidates are tried in the order given (the caller keeps them breadth first); the first whose host is ready wins.
// - A host's state is dropped once it holds nothing a default would not give (idle, no Crawl-delay, its delay passed),
//   so a crawl that checks links to many external hosts keeps only the hosts in use.

export interface SchedulerOptions {
  concurrency: number;
  delayMs: number;
  now(): number;
}

/** What `pick` decided: start candidate `index`, wait `waitMs` (null: until a request finishes), or nothing to do. */
export type Pick = { index: number } | { waitMs: number | null } | null;

interface HostState { inFlight: number; lastEnd: number; crawlDelay: number }

export function createScheduler(o: SchedulerOptions) {
  const concurrency = Math.max(1, Math.floor(o.concurrency));
  const baseDelay = Math.max(0, o.delayMs);
  const hosts = new Map<string, HostState>();
  let inFlight = 0;
  let finishes = 0;
  const SWEEP_EVERY = 256;

  const hostState = (host: string): HostState => {
    let h = hosts.get(host);
    if (h === undefined) { h = { inFlight: 0, lastEnd: Number.NEGATIVE_INFINITY, crawlDelay: 0 }; hosts.set(host, h); }
    return h;
  };

  /** The delay that applies to a host, in ms. */
  function delayFor(host: string): number {
    return Math.max(baseDelay, hosts.get(host)?.crawlDelay ?? 0);
  }

  /** When `host` may start its next request: a time (ms on the injected clock), or Infinity while one is in flight. */
  function readyAt(host: string): number {
    const d = delayFor(host);
    const h = hosts.get(host);
    if (d === 0 || h === undefined) return Number.NEGATIVE_INFINITY;
    if (h.inFlight > 0) return Number.POSITIVE_INFINITY;
    return h.lastEnd + d;
  }

  /** True when a host's entry says nothing the default entry would not: no request in flight, no wait left. */
  const idle = (h: HostState, now: number): boolean => h.inFlight === 0 && h.crawlDelay === 0 && h.lastEnd + baseDelay <= now;
  function sweep(now: number): void {
    for (const [host, h] of hosts) if (idle(h, now)) hosts.delete(host);
  }

  return {
    delayFor,
    readyAt,
    /** Robots Crawl-delay for a host (ms, null for none). The larger of it and config.delayMs applies. */
    setHostDelay(host: string, ms: number | null): void {
      hostState(host).crawlDelay = Math.max(0, ms ?? 0);
    },
    inFlight(): number { return inFlight; },
    hasSlot(): boolean { return inFlight < concurrency; },
    /** Chooses among `items` (in priority order). Never picks when every slot is taken. */
    pick<T>(items: readonly T[], hostOf: (item: T) => string): Pick {
      if (items.length === 0) return null;
      if (inFlight >= concurrency) return { waitMs: null };
      const now = o.now();
      let soonest = Number.POSITIVE_INFINITY;
      for (let i = 0; i < items.length; i++) {
        const at = readyAt(hostOf(items[i]));
        if (at <= now) return { index: i };
        if (at < soonest) soonest = at;
      }
      return { waitMs: Number.isFinite(soonest) ? Math.max(1, Math.ceil(soonest - now)) : null };
    },
    /** A request to `host` started. */
    start(host: string): void {
      inFlight++;
      hostState(host).inFlight++;
    },
    /** A request to `host` ended (whatever the outcome). */
    finish(host: string): void {
      const h = hostState(host);
      if (h.inFlight > 0) { h.inFlight--; inFlight--; }
      const now = o.now();
      h.lastEnd = now;
      if (baseDelay === 0 && idle(h, now)) hosts.delete(host);
      else if (++finishes % SWEEP_EVERY === 0) sweep(now);
    },
    /** Hosts with state kept (for tests). */
    hostCount(): number { return hosts.size; },
  };
}

export type Scheduler = ReturnType<typeof createScheduler>;
