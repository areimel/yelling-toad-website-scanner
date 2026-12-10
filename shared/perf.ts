// The performance monitor's contract: what main reports about the app's own processes and when the page calls it high.
// Pure: imports neither electron nor React.

/** Who a process is: main (with the crawl worker thread), the app window, the hidden render windows, the GPU, the rest. */
export type PerfGroup = "app" | "window" | "render" | "gpu" | "other";
export const PERF_GROUPS: readonly PerfGroup[] = ["app", "window", "render", "gpu", "other"];

export interface PerfGroupMetrics {
  group: PerfGroup;
  /** Share of the whole machine, 0..100 (Electron's per-core figure divided by the core count). */
  cpuPercent: number;
  /** Working set, bytes. */
  memoryBytes: number;
  /** Processes in the group. */
  count: number;
}

export interface PerfMetrics {
  /** Every process summed: share of the whole machine, 0..100. */
  cpuPercent: number;
  /** Every process summed: working set, bytes. */
  memoryBytes: number;
  /** Only groups with at least one process, in PERF_GROUPS order. */
  groups: PerfGroupMetrics[];
  /** Logical cores the CPU figures were divided by. */
  cores: number;
  /** When main sampled, epoch ms. */
  at: number;
}

/** At or over these a figure reads "High". */
export const PERF_THRESHOLDS = {
  cpuHighPercent: 80,
  memoryHighBytes: 1.5 * 1024 ** 3,
} as const;

/** How often the page asks while the monitor is shown and the window visible. */
export const PERF_POLL_MS = 2000;
