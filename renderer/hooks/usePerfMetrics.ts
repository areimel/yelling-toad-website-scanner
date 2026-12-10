import { useEffect, useState } from "react";
import { PERF_POLL_MS, type PerfMetrics } from "../../shared/perf";
import { useSetting } from "./useSettings";

/**
 * The app's own CPU and memory, polled from main while the setting is on and the window is visible.
 * One poll at a time (the next is scheduled after the answer); a failed poll keeps the last value.
 * Null when off, or before the first answer.
 */
export function usePerfMetrics(): PerfMetrics | null {
  const [enabled] = useSetting("showPerfMonitor");
  const [metrics, setMetrics] = useState<PerfMetrics | null>(null);

  useEffect(() => {
    if (!enabled) { setMetrics(null); return; }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    const stop = () => { clearTimeout(timer); timer = undefined; };
    const poll = () => {
      if (!alive || running || document.hidden) return;
      running = true;
      window.app.invoke("app:perf-metrics").then(
        (m) => { if (alive) setMetrics(m); },
        () => { /* keep the last value */ },
      ).finally(() => {
        running = false;
        if (alive && !document.hidden) timer = setTimeout(poll, PERF_POLL_MS);
      });
    };
    const onVisibility = () => {
      stop();
      if (!document.hidden) poll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    poll();
    return () => { alive = false; stop(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [enabled]);

  return enabled ? metrics : null;
}
