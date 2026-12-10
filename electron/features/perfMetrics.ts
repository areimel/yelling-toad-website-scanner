// The performance monitor's Electron side. app.getAppMetrics() reports CPU since its previous call, so this is its only caller.
import { app, webContents } from "electron";
import { availableParallelism } from "node:os";
import type { PerfMetrics } from "../../shared/perf";
import { getWindow } from "../window";
import { isRenderContents } from "./crawl/renderSession";
import { aggregateMetrics } from "./perfMetricsCore";

function mainWindowPid(): number | null {
  const win = getWindow();
  if (win === null || win.isDestroyed() || win.webContents.isDestroyed()) return null;
  return win.webContents.getOSProcessId() || null;
}

/** OS pids of the hidden render windows: contents in the crawl render session. */
function renderPids(): Set<number> {
  // isRenderContents never creates the render session, so polling before a rendered crawl changes nothing.
  const pids = new Set<number>();
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed() || !isRenderContents(wc)) continue;
    const pid = wc.getOSProcessId();
    if (pid) pids.add(pid);
  }
  return pids;
}

export function readPerfMetrics(): PerfMetrics {
  const processes = app.getAppMetrics().map((m) => ({
    pid: m.pid,
    type: m.type,
    cpuPercent: m.cpu.percentCPUUsage,
    workingSetKb: m.memory.workingSetSize,
  }));
  return aggregateMetrics(processes, {
    mainWindowPid: mainWindowPid(),
    renderPids: renderPids(),
    cores: availableParallelism(),
    now: Date.now(),
  });
}
