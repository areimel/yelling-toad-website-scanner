import { describe, expect, it } from "vitest";
import { createScheduler } from "../../electron/engine/scheduler";

function clock(start = 1000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

const host = (x: { host: string }) => x.host;

describe("scheduler", () => {
  it("returns null when there is nothing to pick", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 2, delayMs: 0, now: c.now });
    expect(s.pick([], host)).toBeNull();
  });

  it("caps requests in flight at the concurrency", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 2, delayMs: 0, now: c.now });
    const items = [{ host: "a" }, { host: "a" }, { host: "a" }];
    expect(s.pick(items, host)).toEqual({ index: 0 });
    s.start("a");
    expect(s.pick(items, host)).toEqual({ index: 0 });
    s.start("a");
    expect(s.hasSlot()).toBe(false);
    expect(s.pick(items, host)).toEqual({ waitMs: null });
    s.finish("a");
    expect(s.inFlight()).toBe(1);
    expect(s.pick(items, host)).toEqual({ index: 0 });
  });

  it("with a delay, keeps one request per host and waits the delay after it ends", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 4, delayMs: 500, now: c.now });
    const items = [{ host: "a" }, { host: "a" }];
    expect(s.pick(items, host)).toEqual({ index: 0 });
    s.start("a");
    expect(s.pick(items, host)).toEqual({ waitMs: null });
    c.advance(100);
    s.finish("a");
    expect(s.pick(items, host)).toEqual({ waitMs: 500 });
    c.advance(499);
    expect(s.pick(items, host)).toEqual({ waitMs: 1 });
    c.advance(1);
    expect(s.pick(items, host)).toEqual({ index: 0 });
  });

  it("skips a waiting host for a ready one, in the order given", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 4, delayMs: 300, now: c.now });
    s.start("a");
    s.finish("a");
    const items = [{ host: "a" }, { host: "b" }, { host: "c" }];
    expect(s.pick(items, host)).toEqual({ index: 1 });
    s.start("b");
    expect(s.pick(items, host)).toEqual({ index: 2 });
    s.start("c");
    expect(s.pick(items, host)).toEqual({ waitMs: 300 });
  });

  it("uses the larger of the config delay and the host's Crawl-delay", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 4, delayMs: 200, now: c.now });
    s.setHostDelay("a", 1000);
    s.setHostDelay("b", 50);
    expect(s.delayFor("a")).toBe(1000);
    expect(s.delayFor("b")).toBe(200);
    expect(s.delayFor("c")).toBe(200);
    s.setHostDelay("a", null);
    expect(s.delayFor("a")).toBe(200);
  });

  it("without any delay a host takes parallel requests", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 3, delayMs: 0, now: c.now });
    const items = [{ host: "a" }];
    for (let i = 0; i < 3; i++) { expect(s.pick(items, host)).toEqual({ index: 0 }); s.start("a"); }
    expect(s.pick(items, host)).toEqual({ waitMs: null });
  });

  it("a Crawl-delay alone turns politeness on for that host only", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 4, delayMs: 0, now: c.now });
    s.setHostDelay("slow", 2000);
    s.start("slow");
    const items = [{ host: "slow" }, { host: "fast" }];
    expect(s.pick(items, host)).toEqual({ index: 1 });
    s.finish("slow");
    expect(s.readyAt("slow")).toBe(1000 + 2000);
    expect(s.readyAt("fast")).toBe(Number.NEGATIVE_INFINITY);
  });

  it("drops idle hosts: at once without a delay, in a later sweep once a delay has passed, never with a Crawl-delay", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 4, delayMs: 0, now: c.now });
    for (let i = 0; i < 1000; i++) { s.start(`h${i}`); s.finish(`h${i}`); }
    s.setHostDelay("slow", 2000);
    s.start("slow");
    s.finish("slow");
    expect(s.hostCount()).toBe(1);
    expect(s.readyAt("slow")).toBe(c.now() + 2000);

    const d = createScheduler({ concurrency: 4, delayMs: 100, now: c.now });
    d.start("a");
    d.finish("a");
    expect(d.readyAt("a")).toBe(c.now() + 100);
    c.advance(150);
    for (let i = 0; i < 300; i++) { d.start(`h${i}`); d.finish(`h${i}`); }
    expect(d.readyAt("a")).toBe(Number.NEGATIVE_INFINITY);
    expect(d.hostCount()).toBe(300);         // "a" swept; the 300 new hosts are still inside their delay
    c.advance(150);
    for (let i = 0; i < 212; i++) { d.start("z"); d.finish("z"); }
    expect(d.hostCount()).toBe(1);           // the 512th finish swept them; "z" just ended
  });

  it("ignores a finish without a start", () => {
    const c = clock();
    const s = createScheduler({ concurrency: 1, delayMs: 0, now: c.now });
    s.finish("a");
    expect(s.inFlight()).toBe(0);
    expect(s.hasSlot()).toBe(true);
  });
});
