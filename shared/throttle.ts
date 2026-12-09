// Leading + trailing throttle: the first value goes out at once, later ones within `intervalMs` are held and only
// the latest is delivered when the interval ends. The clock is injectable so tests need no real timers.

export interface ThrottleClock {
  now(): number;
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface Throttle<T> {
  push(value: T): void;
  /** Delivers a held value now (if any) and starts a new interval. */
  flush(): void;
  /** Drops a held value and the pending timer. */
  cancel(): void;
}

const realClock: ThrottleClock = {
  now: () => Date.now(),
  setTimeout: (cb, ms) => setTimeout(cb, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export function createThrottle<T>(fn: (value: T) => void, intervalMs: number, clock: ThrottleClock = realClock): Throttle<T> {
  let last = Number.NEGATIVE_INFINITY;   // when a value was last delivered
  let pending: { value: T } | null = null;
  let timer: unknown = null;

  const clearTimer = (): void => {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
  };

  const deliver = (value: T): void => {
    last = clock.now();
    fn(value);
  };

  const onTimer = (): void => {
    timer = null;
    if (pending === null) return;
    const { value } = pending;
    pending = null;
    deliver(value);
  };

  return {
    push(value) {
      const wait = last + intervalMs - clock.now();
      if (wait <= 0 && timer === null) {
        pending = null;
        deliver(value);
        return;
      }
      pending = { value };
      if (timer === null) timer = clock.setTimeout(onTimer, Math.max(0, wait));
    },
    flush() {
      clearTimer();
      if (pending === null) return;
      const { value } = pending;
      pending = null;
      deliver(value);
    },
    cancel() {
      clearTimer();
      pending = null;
    },
  };
}
