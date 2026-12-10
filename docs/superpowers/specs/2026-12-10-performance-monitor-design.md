# Performance monitor (design)

## Intent
People cannot see what Yelling Toad costs their machine; a large crawl, and a rendered crawl with its hidden windows,
can be heavy. A small live readout in the global footer makes that visible: `CPU 12% · RAM 310 MB`.

## Goals, non-goals, anti-goals
- Goals: totals for every process the app runs (main with the crawl worker thread, the app window, the render windows,
  the GPU process, others); a breakdown on click or hover; a clear "High" when usage is high; a switch to hide it.
- Non-goals: history, charts, per-crawl figures, system-wide figures for other apps.
- Anti-goals: a monitor that itself costs noticeable CPU (it must stop asking while hidden or switched off); colour alone
  to signal high usage; any new network access or a channel that takes input from the page.

## Decisions (the owner's)
- Totals in the footer plus a breakdown popover.
- Placed directly left of the title block ("Yelling Toad | Home | Version") at the right end of the footer.
- The page polls (approach 1); main does not push.
- CPU is a share of the whole machine, 0..100% (Electron's per-core figure divided by the logical core count).
- A switch in Settings > Behaviour, "Show performance monitor", on by default.
- High usage gets a colour (`--danger`) and the word "High".

## Approaches considered
1. **The page asks every 2 s** (chosen): an `app:perf-metrics` invoke channel over `app.getAppMetrics()`; a hook polls
   it and stops while the window is hidden or the switch is off. Same shape as `app:update-status`; no timer in main;
   the single caller keeps Electron's "CPU since the last call" meaningful.
2. Main pushes on a timer: same data, but main samples while nobody looks and needs its own lifecycle.
3. The page measures itself (`performance.memory`): sees only its own process, misses the worker and render windows.

## Design
- `shared/perf.ts`: `PerfGroup`, `PerfMetrics`, `PERF_THRESHOLDS` (CPU 80%, RAM 1.5 GiB), `PERF_POLL_MS` (2000).
- Main: `electron/features/perfMetricsCore.ts` (pure aggregate: group by process type and pid, sum, divide CPU by cores,
  clamp 0..100, KB to bytes) and `perfMetrics.ts` (reads `app.getAppMetrics()`, the main window's pid, the render
  windows' pids, `os.availableParallelism()`); `app:perf-metrics` takes no arguments (`v.none`).
- Renderer: `renderer/shell/perfMonitorModel.ts` (pure: summary, tones, breakdown rows and their words),
  `renderer/hooks/usePerfMetrics.ts` (setTimeout chain, no overlap, latest answer wins, errors keep the last value,
  paused on `document.hidden` and when the setting is off), `renderer/shell/PerfMonitor.tsx` on `Popover` with a text
  trigger, mounted in the footer before `TitleBlock`. Hidden under 760 px. Tokens only.
- Setting `showPerfMonitor` (default true) in `shared/settings.ts`.

## Left to the builder
Exact spacing and the panel's layout within the existing kit (`KeyValue`/`Ledger`), the wording of the panel heading.
