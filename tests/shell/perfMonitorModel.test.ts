import { describe, expect, it } from "vitest";
import { PERF_THRESHOLDS, type PerfMetrics } from "../../shared/perf";
import { breakdownRows, cpuText, ramText, summarize } from "../../renderer/shell/perfMonitorModel";

const MB = 1024 * 1024;
const metrics = (over: Partial<PerfMetrics> = {}): PerfMetrics => ({
  cpuPercent: 12.4, memoryBytes: 310 * MB, cores: 8, at: 0,
  groups: [
    { group: "app", cpuPercent: 5, memoryBytes: 100 * MB, count: 1 },
    { group: "render", cpuPercent: 3.6, memoryBytes: 150 * MB, count: 2 },
    { group: "gpu", cpuPercent: 0, memoryBytes: 60 * MB, count: 1 },
  ],
  ...over,
});

describe("figures", () => {
  it("rounds CPU to whole percent and guards bad numbers", () => {
    expect(cpuText(12.4)).toBe("12%");
    expect(cpuText(12.5)).toBe("13%");
    expect(cpuText(-3)).toBe("0%");
    expect(cpuText(Number.NaN)).toBe("0%");
  });
  it("formats memory", () => {
    expect(ramText(310 * MB)).toBe("310 MB");
    expect(ramText(-1)).toBe("0 B");
  });
});

describe("summarize", () => {
  it("is plain below the thresholds", () => {
    const s = summarize(metrics());
    expect(s).toMatchObject({ cpuText: "12%", ramText: "310 MB", cpuTone: "plain", ramTone: "plain" });
    expect(s.label).toBe("Performance: CPU 12%, RAM 310 MB");
  });
  it("is high at exactly the thresholds", () => {
    const s = summarize(metrics({ cpuPercent: PERF_THRESHOLDS.cpuHighPercent, memoryBytes: PERF_THRESHOLDS.memoryHighBytes }));
    expect(s.cpuTone).toBe("high");
    expect(s.ramTone).toBe("high");
    expect(s.label).toBe("Performance: CPU 80% (high), RAM 1.5 GB (high)");
  });
  it("marks one figure at a time", () => {
    const s = summarize(metrics({ cpuPercent: 95 }));
    expect([s.cpuTone, s.ramTone]).toEqual(["high", "plain"]);
    expect(s.label).toBe("Performance: CPU 95% (high), RAM 310 MB");
  });
});

describe("breakdownRows", () => {
  it("uses words and counts render windows only when more than one", () => {
    const rows = breakdownRows(metrics());
    expect(rows.map((r) => r.label)).toEqual(["App and crawl", "Render windows (2)", "Graphics"]);
    expect(rows[1]).toMatchObject({ cpuText: "4%", ramText: "150 MB" });
    const one = breakdownRows(metrics({ groups: [{ group: "render", cpuPercent: 1, memoryBytes: MB, count: 1 }] }));
    expect(one[0]!.label).toBe("Render windows");
  });
  it("names window and other", () => {
    const rows = breakdownRows(metrics({ groups: [
      { group: "window", cpuPercent: 1, memoryBytes: MB, count: 1 },
      { group: "other", cpuPercent: 1, memoryBytes: MB, count: 3 },
    ] }));
    expect(rows.map((r) => r.label)).toEqual(["Window", "Other"]);
  });
});
