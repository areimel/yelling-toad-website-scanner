import { describe, expect, it } from "vitest";
import { aggregateMetrics, type ProcessSample } from "../../electron/features/perfMetricsCore";

const p = (pid: number, type: string, cpuPercent: number, workingSetKb: number): ProcessSample => ({ pid, type, cpuPercent, workingSetKb });
const base = { mainWindowPid: 2, renderPids: new Set([3, 4]), cores: 4, now: 1000 };

describe("aggregateMetrics", () => {
  it("groups by pid first, then type, in group order", () => {
    const m = aggregateMetrics(
      [p(1, "Browser", 10, 100), p(2, "Tab", 20, 200), p(3, "Tab", 4, 10), p(4, "Tab", 4, 10), p(5, "GPU", 8, 50), p(6, "Utility", 0, 5)],
      base,
    );
    expect(m.groups.map((g) => g.group)).toEqual(["app", "window", "render", "gpu", "other"]);
    expect(m.groups.find((g) => g.group === "render")).toMatchObject({ count: 2, memoryBytes: 20 * 1024, cpuPercent: 2 });
    expect(m.at).toBe(1000);
    expect(m.cores).toBe(4);
  });
  it("lets window and render pids win over the Browser type", () => {
    const m = aggregateMetrics([p(2, "Browser", 4, 1), p(3, "Browser", 4, 1)], base);
    expect(m.groups.map((g) => g.group)).toEqual(["window", "render"]);
  });
  it("divides by cores, converts KB to bytes and sums the total", () => {
    const m = aggregateMetrics([p(1, "Browser", 40, 1), p(9, "Utility", 40, 2)], base);
    expect(m.cpuPercent).toBe(20);
    expect(m.memoryBytes).toBe(3 * 1024);
  });
  it("clamps at 100 and treats bad numbers as 0", () => {
    const m = aggregateMetrics([p(1, "Browser", 900, 1), p(9, "Utility", NaN, -5), p(8, "GPU", -3, Infinity)], base);
    expect(m.cpuPercent).toBe(100);
    expect(m.groups.find((g) => g.group === "app")?.cpuPercent).toBe(100);
    expect(m.groups.find((g) => g.group === "other")).toMatchObject({ cpuPercent: 0, memoryBytes: 0 });
    expect(m.memoryBytes).toBe(1024);
  });
  it("returns zeros and no groups for an empty list", () => {
    expect(aggregateMetrics([], base)).toEqual({ cpuPercent: 0, memoryBytes: 0, groups: [], cores: 4, at: 1000 });
  });
  it("floors cores at 1", () => {
    for (const cores of [0, -2, NaN, 0.5]) {
      const m = aggregateMetrics([p(1, "Browser", 30, 1)], { ...base, cores });
      expect(m.cores).toBe(1);
      expect(m.cpuPercent).toBe(30);
    }
  });
  it("has no window group when there is no main window pid", () => {
    const m = aggregateMetrics([p(2, "Tab", 1, 1)], { ...base, mainWindowPid: null });
    expect(m.groups.map((g) => g.group)).toEqual(["other"]);
  });
});
