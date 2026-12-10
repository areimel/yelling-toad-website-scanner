import { formatBytes } from "../../shared/format";
import { PERF_THRESHOLDS, type PerfGroup, type PerfMetrics } from "../../shared/perf";

export type PerfTone = "high" | "plain";

export interface PerfSummary {
  cpuText: string;
  ramText: string;
  cpuTone: PerfTone;
  ramTone: PerfTone;
  /** The trigger's accessible name. */
  label: string;
}

export interface PerfRow {
  group: PerfGroup;
  label: string;
  cpuText: string;
  ramText: string;
}

const GROUP_WORDS: Record<PerfGroup, string> = {
  app: "App and crawl",
  window: "Window",
  render: "Render windows",
  gpu: "Graphics",
  other: "Other",
};

/** Whole percent; never negative or NaN. */
export function cpuText(percent: number): string {
  return `${Math.round(Number.isFinite(percent) ? Math.max(0, percent) : 0)}%`;
}

export function ramText(bytes: number): string {
  return formatBytes(Number.isFinite(bytes) ? Math.max(0, Math.round(bytes)) : 0);
}

export function summarize(m: PerfMetrics): PerfSummary {
  const cpuTone: PerfTone = m.cpuPercent >= PERF_THRESHOLDS.cpuHighPercent ? "high" : "plain";
  const ramTone: PerfTone = m.memoryBytes >= PERF_THRESHOLDS.memoryHighBytes ? "high" : "plain";
  const cpu = cpuText(m.cpuPercent);
  const ram = ramText(m.memoryBytes);
  const label = `Performance: CPU ${cpu}${cpuTone === "high" ? " (high)" : ""}, RAM ${ram}${ramTone === "high" ? " (high)" : ""}`;
  return { cpuText: cpu, ramText: ram, cpuTone, ramTone, label };
}

export function breakdownRows(m: PerfMetrics): PerfRow[] {
  return m.groups.map((g) => ({
    group: g.group,
    label: g.group === "render" && g.count > 1 ? `${GROUP_WORDS.render} (${g.count})` : GROUP_WORDS[g.group],
    cpuText: cpuText(g.cpuPercent),
    ramText: ramText(g.memoryBytes),
  }));
}
