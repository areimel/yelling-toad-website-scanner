// The performance monitor's pure part: Electron's per-process figures to the page's PerfMetrics. No electron import.
import { PERF_GROUPS, type PerfGroup, type PerfGroupMetrics, type PerfMetrics } from "../../shared/perf";

/** The few fields of Electron's ProcessMetric the monitor reads (workingSetKb is workingSetSize, in KB). */
export interface ProcessSample {
  pid: number;
  type: string;
  /** Percent of one core, as Electron reports it (can pass 100 on a busy multi-threaded process). */
  cpuPercent: number;
  workingSetKb: number;
}

export interface AggregateOptions {
  mainWindowPid: number | null;
  renderPids: ReadonlySet<number>;
  cores: number;
  now: number;
}

function nonNegative(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function groupOf(p: ProcessSample, mainWindowPid: number | null, renderPids: ReadonlySet<number>): PerfGroup {
  if (mainWindowPid !== null && p.pid === mainWindowPid) return "window";
  if (renderPids.has(p.pid)) return "render";
  if (p.type === "Browser") return "app";
  if (p.type === "GPU") return "gpu";
  return "other";
}

export function aggregateMetrics(processes: ProcessSample[], opts: AggregateOptions): PerfMetrics {
  const cores = Number.isFinite(opts.cores) ? Math.max(1, Math.floor(opts.cores)) : 1;
  const sums = new Map<PerfGroup, { cpu: number; kb: number; count: number }>();
  for (const p of processes) {
    const g = groupOf(p, opts.mainWindowPid, opts.renderPids);
    const s = sums.get(g) ?? { cpu: 0, kb: 0, count: 0 };
    s.cpu += nonNegative(p.cpuPercent);
    s.kb += nonNegative(p.workingSetKb);
    s.count += 1;
    sums.set(g, s);
  }
  const share = (cpu: number): number => Math.min(100, Math.max(0, cpu / cores));
  const groups: PerfGroupMetrics[] = [];
  let cpu = 0;
  let kb = 0;
  for (const group of PERF_GROUPS) {
    const s = sums.get(group);
    if (s === undefined || s.count === 0) continue;
    groups.push({ group, cpuPercent: share(s.cpu), memoryBytes: s.kb * 1024, count: s.count });
    cpu += s.cpu;
    kb += s.kb;
  }
  return { cpuPercent: share(cpu), memoryBytes: kb * 1024, groups, cores, at: opts.now };
}
