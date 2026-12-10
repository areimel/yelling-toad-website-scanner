import { KeyValue, KeyValueList } from "../components/common/KeyValue";
import { Popover } from "../components/common/Popover";
import { usePerfMetrics } from "../hooks/usePerfMetrics";
import { breakdownRows, summarize, type PerfTone } from "./perfMonitorModel";

/** A figure; when high it is also marked in words, never by colour alone. */
function Figure({ name, value, tone }: { name: string; value: string; tone: PerfTone }) {
  return (
    <span className={`perf-monitor-figure ${tone === "high" ? "is-high" : ""}`.trim()}>
      <span className="perf-monitor-name">{name}</span> <span className="perf-monitor-value">{value}</span>
      {tone === "high" && <span className="perf-monitor-flag"> High</span>}
    </span>
  );
}

/** CPU and RAM of the app's own processes in the footer; the panel splits them by process group. */
export function PerfMonitor() {
  const metrics = usePerfMetrics();
  if (!metrics) return null;
  const s = summarize(metrics);
  const rows = breakdownRows(metrics);
  const trigger = (
    <>
      <Figure name="CPU" value={s.cpuText} tone={s.cpuTone} />
      <span className="perf-monitor-sep" aria-hidden="true">·</span>
      <Figure name="RAM" value={s.ramText} tone={s.ramTone} />
    </>
  );
  return (
    <div className="perf-monitor">
      <Popover trigger={trigger} label={s.label} title="Performance of this app" side="top" align="end" openOnHover
        className="perf-monitor-popover" panelClassName="perf-monitor-panel">
        <h3 className="perf-monitor-heading">This app's performance</h3>
        <KeyValueList>
          <KeyValue label="Total CPU">{s.cpuText}{s.cpuTone === "high" ? " (high)" : ""}</KeyValue>
          <KeyValue label="Total RAM">{s.ramText}{s.ramTone === "high" ? " (high)" : ""}</KeyValue>
        </KeyValueList>
        <KeyValueList className="perf-monitor-groups">
          {rows.map((r) => <KeyValue key={r.group} label={r.label}>{`${r.cpuText} · ${r.ramText}`}</KeyValue>)}
        </KeyValueList>
      </Popover>
    </div>
  );
}
