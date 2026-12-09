import { describe, expect, it } from "vitest";
import { createAnsi, stripAnsi, visibleWidth } from "../../cli/output/ansi";
import { etaSeconds, percentOf, progressEvent, progressLine } from "../../cli/output/progressModel";
import type { CrawlProgress } from "../../shared/crawl/types";

const plain = createAnsi(false);
const color = createAnsi(true);

function prog(over: Partial<CrawlProgress> = {}): CrawlProgress {
  return {
    crawlId: "3f9a1c20b7e4d511", status: "running", crawled: 1240, queued: 890, discovered: 2130,
    errors: 3, issues: 41, elapsedMs: 33_000, perSecond: 38, epoch: 1, ...over,
  };
}

describe("percentOf", () => {
  it("is 0 with nothing discovered", () => {
    expect(percentOf({ crawled: 0, discovered: 0 })).toBe(0);
    expect(percentOf({ crawled: 5, discovered: 0 })).toBe(0);
  });
  it("floors to a whole number", () => {
    expect(percentOf({ crawled: 1240, discovered: 2130 })).toBe(58);
  });
  it("stays at 99 while anything is queued", () => {
    expect(percentOf({ crawled: 1000, discovered: 1000, queued: 1 })).toBe(99);
  });
  it("reaches 100 when done", () => {
    expect(percentOf({ crawled: 1000, discovered: 1000, queued: 0 })).toBe(100);
    expect(percentOf({ crawled: 1000, discovered: 1000 })).toBe(100);
  });
  it("clamps to 0..100", () => {
    expect(percentOf({ crawled: 20, discovered: 10 })).toBe(100);
    expect(percentOf({ crawled: -4, discovered: 10 })).toBe(0);
  });
});

describe("etaSeconds", () => {
  it("divides queued by the rate", () => {
    expect(etaSeconds({ queued: 890, perSecond: 38 })).toBe(24);
  });
  it("is null when it cannot be told", () => {
    expect(etaSeconds({ queued: 10, perSecond: 0 })).toBeNull();
    expect(etaSeconds({ queued: 10, perSecond: NaN })).toBeNull();
    expect(etaSeconds({ queued: 10, perSecond: Infinity })).toBeNull();
    expect(etaSeconds({ queued: 0, perSecond: 5 })).toBeNull();
  });
});

describe("progressEvent", () => {
  it("has the machine shape", () => {
    expect(progressEvent(prog({ perSecond: 37.84 }))).toEqual({
      event: "progress", crawlId: "3f9a1c20b7e4d511", status: "running", crawled: 1240, queued: 890,
      discovered: 2130, percent: 58, perSecond: 37.8, etaSeconds: 24, errors: 3, issues: 41, elapsedMs: 33_000,
    });
  });
  it("gives null eta at a zero rate", () => {
    expect(progressEvent(prog({ perSecond: 0 })).etaSeconds).toBeNull();
  });
});

describe("progressLine", () => {
  it("shows everything when it fits", () => {
    const line = progressLine(prog(), 120, plain);
    expect(line).toBe("[██████████████░░░░░░░░░░]  58%  1,240 / 2,130 URLs  38/s  ETA ~0:24  errors 3  issues 41  0:33");
  });
  it("shows ETA – without a rate", () => {
    expect(progressLine(prog({ perSecond: 0 }), 120, plain)).toContain("ETA –");
  });
  it("colours errors red only when above zero", () => {
    expect(progressLine(prog(), 120, color)).toContain(color.red("errors 3"));
    expect(progressLine(prog({ errors: 0 }), 120, color)).not.toContain("\x1b[31m");
  });
  it("never exceeds the width", () => {
    const cases = [prog(), prog({ crawled: 99_999_999, discovered: 999_999_999, queued: 5, errors: 1_000_000, issues: 9_999_999, elapsedMs: 400_000_000 }), prog({ discovered: 0, crawled: 0, queued: 0 })];
    for (const p of cases) {
      for (let w = 20; w <= 200; w++) {
        expect(visibleWidth(progressLine(p, w, color)), `width ${w}`).toBeLessThanOrEqual(w);
        expect(visibleWidth(progressLine({ ...p, status: "analysing" }, w, color)), `analysing ${w}`).toBeLessThanOrEqual(w);
      }
    }
  });
  it("drops parts in order: issues, errors, elapsed, rate", () => {
    const has = (w: number) => {
      const s = stripAnsi(progressLine(prog(), w, plain));
      return { bar: s.startsWith("["), issues: s.includes("issues"), errors: s.includes("errors"), time: s.includes("0:33"), rate: s.includes("/s"), counts: s.includes("URLs") };
    };
    let prev = has(200);
    expect(prev).toEqual({ bar: true, issues: true, errors: true, time: true, rate: true, counts: true });
    const order: Array<keyof typeof prev> = ["issues", "errors", "time", "rate", "bar"];
    const droppedAt: Record<string, number> = {};
    for (let w = 199; w >= 20; w--) {
      const cur = has(w);
      for (const k of order) if (prev[k] && !cur[k]) droppedAt[k] = w;
      prev = cur;
    }
    const ws = order.map((k) => droppedAt[k]);
    expect(ws.every((w) => w !== undefined)).toBe(true);
    for (let i = 1; i < ws.length; i++) expect(ws[i]).toBeLessThan(ws[i - 1]);
    expect(has(20).counts || stripAnsi(progressLine(prog(), 20, plain)).includes("1,240")).toBe(true);
  });
  it("keeps percent and counts without a bar", () => {
    const s = progressLine(prog(), 30, plain);
    expect(s).toBe("58%  1,240 / 2,130 URLs");
  });
  it("shows the analysing line without a bar", () => {
    const s = progressLine(prog({ status: "analysing", elapsedMs: 62_000 }), 80, plain);
    expect(s).toBe("Analysing… 1,240 URLs  1:02");
    expect(s).not.toContain("[");
  });
});
