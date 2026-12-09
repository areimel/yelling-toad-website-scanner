import { describe, expect, it } from "vitest";
import { createThrottle, type ThrottleClock } from "../../shared/throttle";

/** A manual clock: advance(ms) moves time and runs due timers in order. */
function fakeClock(): ThrottleClock & { advance(ms: number): void; pending(): number } {
  let t = 0;
  let next = 1;
  const timers = new Map<number, { at: number; cb: () => void }>();
  return {
    now: () => t,
    setTimeout: (cb, ms) => { const id = next++; timers.set(id, { at: t + ms, cb }); return id; },
    clearTimeout: (h) => { timers.delete(h as number); },
    pending: () => timers.size,
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        t = due[1].at;
        due[1].cb();
      }
      t = end;
    },
  };
}

describe("createThrottle", () => {
  it("delivers the first value at once and the latest at the trailing edge", () => {
    const clock = fakeClock();
    const out: number[] = [];
    const th = createThrottle((v: number) => out.push(v), 250, clock);
    th.push(1);
    expect(out).toEqual([1]);
    clock.advance(50);
    th.push(2);
    th.push(3);
    expect(out).toEqual([1]);
    clock.advance(199);
    expect(out).toEqual([1]);
    clock.advance(1);
    expect(out).toEqual([1, 3]);
  });

  it("delivers immediately again once the interval has passed quietly", () => {
    const clock = fakeClock();
    const out: number[] = [];
    const th = createThrottle((v: number) => out.push(v), 100, clock);
    th.push(1);
    clock.advance(150);
    th.push(2);
    expect(out).toEqual([1, 2]);
    expect(clock.pending()).toBe(0);
  });

  it("spaces a steady stream at the interval", () => {
    const clock = fakeClock();
    const out: [number, number][] = [];
    const th = createThrottle((v: number) => out.push([clock.now(), v]), 100, clock);
    for (let i = 0; i < 30; i++) { th.push(i); clock.advance(10); }
    clock.advance(200);
    expect(out.map(([at]) => at)).toEqual([0, 100, 200, 300]);
    expect(out[out.length - 1][1]).toBe(29);
  });

  it("flush delivers a held value now and restarts the interval", () => {
    const clock = fakeClock();
    const out: number[] = [];
    const th = createThrottle((v: number) => out.push(v), 100, clock);
    th.push(1);
    th.push(2);
    th.flush();
    expect(out).toEqual([1, 2]);
    expect(clock.pending()).toBe(0);
    th.flush();
    expect(out).toEqual([1, 2]);
    th.push(3);
    expect(out).toEqual([1, 2]);
    clock.advance(100);
    expect(out).toEqual([1, 2, 3]);
  });

  it("cancel drops the held value", () => {
    const clock = fakeClock();
    const out: number[] = [];
    const th = createThrottle((v: number) => out.push(v), 100, clock);
    th.push(1);
    th.push(2);
    th.cancel();
    clock.advance(500);
    expect(out).toEqual([1]);
    expect(clock.pending()).toBe(0);
  });
});
