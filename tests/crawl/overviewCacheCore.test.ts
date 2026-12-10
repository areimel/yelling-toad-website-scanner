import { describe, expect, it } from "vitest";
import { createOverviewCache } from "../../electron/features/crawl/overviewCacheCore";

/** A cache on a fake clock; each compute takes `cost` ms of it and returns how many computes ran so far. */
function setup(cost = 10) {
  let t = 0;
  let runs = 0;
  const cache = createOverviewCache<number>({ now: () => t });
  const compute = () => { t += cost; return ++runs; };
  return { cache, compute, advance: (ms: number) => { t += ms; } };
}

describe("overview cache", () => {
  it("reuses the answer while the file's epoch and status are unchanged, however long ago it was read", () => {
    const { cache, compute, advance } = setup();
    expect(cache.get("a", { epoch: "3", status: "done" }, compute)).toBe(1);
    advance(60_000);
    expect(cache.get("a", { epoch: "3", status: "done" }, compute)).toBe(1);
  });

  it("a live crawl's new epoch reads afresh once 1 s has passed (a cheap read)", () => {
    const { cache, compute, advance } = setup(10);
    cache.get("a", { epoch: "1", status: "running" }, compute);
    advance(500);
    expect(cache.get("a", { epoch: "2", status: "running" }, compute)).toBe(1);
    advance(600);
    expect(cache.get("a", { epoch: "3", status: "running" }, compute)).toBe(2);
  });

  it("an expensive read spaces the next one by five times its cost", () => {
    const { cache, compute, advance } = setup(800);
    cache.get("a", { epoch: "1", status: "running" }, compute);
    advance(3000);
    expect(cache.get("a", { epoch: "2", status: "running" }, compute)).toBe(1);
    advance(1100);
    expect(cache.get("a", { epoch: "3", status: "running" }, compute)).toBe(2);
  });

  it("a status change always reads afresh (the final numbers after analysis)", () => {
    const { cache, compute } = setup(800);
    cache.get("a", { epoch: "1", status: "analysing" }, compute);
    expect(cache.get("a", { epoch: "1", status: "done" }, compute)).toBe(2);
  });

  it("keeps crawls apart and at most four of them", () => {
    const { cache, compute } = setup();
    for (const id of ["a", "b", "c", "d", "e"]) cache.get(id, { epoch: "1", status: "done" }, compute);
    expect(cache.size()).toBe(4);
    expect(cache.get("e", { epoch: "1", status: "done" }, compute)).toBe(5);
    expect(cache.get("a", { epoch: "1", status: "done" }, compute)).toBe(6);
  });
});
