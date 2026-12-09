# Yelling Toad CLI: headless crawls for the terminal and for AI agents

## Context

Yelling Toad can only be driven through its window. The goal is a `yelling-toad` command that runs crawls headless, shows a progress bar with percentage, rate and time remaining, handles errors with stable codes, and lets an AI agent start a crawl and read the results as JSON without opening the app.

What makes this cheap: the crawl engine already runs in plain Node (`tests/engine/worker.test.ts` spawns the worker bundle under Node), and querying, URL detail and CSV text are pure functions over a `DatabaseSync`. Electron is only needed for the data folder path, dialogs and the hidden render windows.

Decisions you made:

- **Runtime:** plain Node for everything; `--mode rendered` starts Electron hidden as a render helper.
- **Storage:** shared with the desktop app (same data folder), `--data-dir` to override.
- **Commands:** crawl, resume, list, show, delete, issues, rows, export, url, config, schema.
- **Output:** progress bar in a terminal; JSON when `--json` is passed or stdout is piped.

My calls (say so if you disagree):

- No new dependencies: `node:util` `parseArgs` for arguments, hand-written ANSI.
- The CLI reads and writes the JSON store only. The SQLite store backend is dev-only (`APP_STORE_BACKEND`) and the CLI ignores it.
- CLI write commands (crawl, resume, delete) are refused while the desktop app is open on the same data folder; read commands always work. Reason: the app keeps the crawl list in memory and would overwrite the CLI's records.
- Ctrl+C pauses the crawl (resumable); a second Ctrl+C kills it (`interrupted`, still resumable).
- Percentage is `crawled / discovered`. The total grows as links are found, so the bar can move backwards early on; the ETA is `queued / rate` and is labelled as an estimate.

## Design

### Shape

New top-level `cli/` folder, bundled by esbuild to `dist-electron/cli.js` next to `crawlWorker.js` (so `workerBundlePath(__dirname)` finds the worker). It never imports `electron`; the existing worker guard in `scripts/build-electron.mjs` is extended to the `cli` output. `cli/` is added to `tsconfig.electron.json`. `package.json` gets `"bin": {"yelling-toad": "dist-electron/cli.js"}` (shebang via esbuild `banner`) and a `"cli"` script.

```
cli/
  main.ts            entry: parse, dispatch, map errors to exit codes; filters the node:sqlite ExperimentalWarning
  commandTable.ts    the one table of commands and flags: drives parsing, help text and `schema`
  args.ts            parseArgs over the table; crawl id resolution (full id, unique prefix, `latest`)
  errors.ts          CliError {code, message, hint}; ERROR_CODES -> exit codes
  context.ts         data dir, output mode (tty/json/color), records, settings; passed to every command
  dataDir.ts         --data-dir > YELLING_TOAD_DATA_DIR > the platform's Electron default for brand.name
  records.ts         crawls collection over the shared JSON store core; read-modify-write per change
  crawlRunner.ts     CLI adapter over the shared crawl session: record, lock, signals, progress events
  renderClient.ts    spawns the Electron render host and answers render requests
  commands/          crawl.ts resume.ts list.ts show.ts delete.ts issues.ts rows.ts exportCmd.ts url.ts config.ts schema.ts
  output/            ansi.ts, progressModel.ts (pure: percent, ETA, bar cells), progressBar.ts (TTY redraw on stderr),
                     table.ts, emit.ts (human vs JSON, NDJSON events)
```

### Commands

```
yelling-toad crawl <url> [--mode raw|rendered] [--name <text>]
      [--concurrency n] [--delay ms] [--max-urls n] [--max-depth n] [--timeout ms] [--render-wait ms]
      [--user-agent s] [--no-robots] [--no-external] [--follow-nofollow] [--subdomains]
      [--export <file> [--view id] [--format csv|json|jsonl]] [--fail-on error|warning|notice]
yelling-toad resume <id>
yelling-toad list | show <id> | delete <id> [--yes]
yelling-toad issues <id> [--severity error|warning|notice]
yelling-toad rows <id> [--view id] [--filter id] [--search s] [--sort col] [--dir asc|desc] [--offset n] [--limit n]
yelling-toad export <id> [--view id] [--filter id] [--search s] [--format csv|json|jsonl] [-o file|-]
yelling-toad url <id> <address|urlId> [--links inlinks|outlinks|images]
yelling-toad config            effective crawl settings and where each came from
yelling-toad schema            views, columns, filters, issues, statuses, error codes, exit codes (JSON)
Global: --json | --no-json, --no-progress, --no-color (and NO_COLOR), --quiet, --verbose, --data-dir <dir>, --help, --version
```

Crawl settings: flags over the app's `settings.json` over defaults, through `healCrawlSettingsPatch` and `toCrawlConfig` (`shared/crawl/crawlSettings.ts`), so clamps match the app. `resume` rejects config flags (the crawl file's saved config wins).

### Output

Terminal (bar on stderr, results on stdout):

```
example.com  raw  crawl 3f9a1c20b7e4d511
[██████████████░░░░░░░░░░]  58%  1,240 / 2,130 URLs   38/s   ETA ~0:23   errors 3   issues 41   0:33
Analysing…
Done in 1 min 02 s: 2,130 URLs, 12 errors, 48 warnings, 96 notices
Next: yelling-toad issues 3f9a1c20   |   yelling-toad export 3f9a1c20 -o site.csv
```

JSON mode, one object per line on stdout for `crawl`/`resume`: `started`, `progress` (crawled, queued, discovered, percent, perSecond, etaSeconds, errors, issues, elapsedMs, status; at most one a second), `status`, `log` (with `--verbose`), `finished` (status, crawlId, totals, issues by severity, file, durationMs). Other commands print one JSON document. Errors go to stderr as `{"error":{"code","message","hint"}}`.

Exit codes: 0 ok; 1 crawl failed or unexpected error; 2 usage; 3 not found; 4 busy (`ALREADY_RUNNING`, `APP_RUNNING`); 5 data problem (damaged, newer, missing file); 6 `--fail-on` threshold met; 130 paused or interrupted by a signal.

### Shared code pulled out of Electron-bound files (the DRY part)

Each is a move, not a copy; the app keeps using it through the old call sites.

| New pure module | From | Used by |
| --- | --- | --- |
| `electron/features/crawl/crawlSession.ts`: spawn the worker, ready timeout, `isWorkerMessage` check, rate samples, kill timers, `exitStatus`; hooks `onProgress/onStatus/onLog/onRender/onEnd` | the lifecycle half of `crawlManager.ts` (`launch`, `onMessage`, `armKill`, `onExit`, `signal`) | `crawlManager.ts` (adds record, tray, notification, IPC, power save, render pool) and `cli/crawlRunner.ts` |
| `electron/store/jsonStoreCore.ts`: read, atomic write, quarantine, taking a directory | `jsonStore.ts` | `jsonStore.ts`, `cli/records.ts`, CLI settings read |
| `electron/features/crawl/crawlReaderCore.ts`: `openCrawlReader(path)` with the damaged/newer/missing messages | `crawlReader.ts` | `crawlReader.ts`, CLI read commands |
| `csvCore.ts` gains `writeCsv(sink, header, rows)` and the atomic file writer | private `writeAtomically` in `csvExport.ts` | `csvExport.ts`, `cli/commands/exportCmd.ts` (file or stdout) |
| `shared/format.ts`: `formatCount`, `formatBytes`, `formatTime`, `durationLabel` | `renderer/utils/format.ts`, `renderer/apps/crawls/crawlsModel.ts` (which re-export) | renderer, CLI |
| `electron/features/crawl/dataLock.ts`: lock files with a pid, stale when the pid is dead | new | app and CLI |

Reused as is: `crawlManagerCore.ts` (`buildProgress`, `pushRate`, `recordPatch`, `hostName`, `resumeError`, `reconcilePlan`, timeouts), `crawlRun.ts`, `crawlFilesCore.ts`, `crawlQuery.ts` (`queryRows`, `iterateRows`, `queryOverview`), `crawlDetail.ts`, `collectionCore.ts` `createCollection`, `shared/crawl/*` (views, columns, issues, labels, `parseStartUrl`), `shared/throttle.ts`, `renderCore.ts` `sanitizeRenderRequest`, `scripts/lib/fixtureSite.mjs`.

### Sharing the data folder safely

Two lock files in the data folder (`app.lock`, `crawl.lock`: `{pid, owner, crawlId?, at}`, created with `wx`, stale when the pid is gone):

- The app takes `app.lock` at startup and releases it in the real shutdown path. The app and the CLI both take `crawl.lock` for a running crawl.
- CLI crawl/resume/delete: refused with `APP_RUNNING` if `app.lock` is live, `ALREADY_RUNNING` if `crawl.lock` is live.
- App started while a CLI crawl runs: `crawlReconcile` leaves that crawl alone (today it would mark it `interrupted`), `crawl:start`, `crawl:resume`, `crawl:delete` and rename are refused with a clear message, and the app reloads the crawl list from disk when the lock goes away (a small `reload()` on the collection). This is the riskiest piece; fallback if `reload()` proves invasive is to refuse to open the app's Crawls actions until restart.
- A CLI crawl killed hard leaves a stale lock and a `running` record: the next CLI command fixes the record with `reconcilePlan`, as the app does at startup.

### Rendered mode

`electron/main.ts` becomes a small switch: `--render-host` runs new `electron/renderHost.ts`, otherwise the current body (moved unchanged into `electron/appMain.ts` `startApp()`). The render host takes no single-instance lock and opens no window, tray, store or IPC: on ready it installs `lockDownRenderContents` and the client-certificate rule, calls `prepareRenderPool`, and answers `render` requests from its parent with `renderWithPool` after `sanitizeRenderRequest`. It exits when the parent's channel closes. `cli/renderClient.ts` spawns it with a throwaway `--user-data-dir` and forwards the worker's render requests.

- Transport: Node's child-process IPC channel. Step 0 of this work is a spike to confirm Electron's main process gets `process.send` when spawned with an `ipc` stdio slot; if not, newline-delimited JSON over extra pipes.
- Electron binary: `YELLING_TOAD_ELECTRON`, else the `electron` package resolved at run time (dev), else `process.execPath` when the CLI itself runs under a packaged Electron.
- No display on Linux: try `--ozone-platform=headless` in the spike; if that fails, error `NO_DISPLAY` with the hint to use `xvfb-run`.
- If the host dies mid-crawl, pending renders fail and those pages keep their raw HTML with `render_failed`, as in the app.

### Packaging (last, smallest)

`electron-builder.yml`: unpack `dist-electron/cli.js*` and ship a `yelling-toad-cli` wrapper script in resources that runs the CLI with the app's own binary (`ELECTRON_RUN_AS_NODE=1`). Checked by building the `.deb` and running the wrapper from `dpkg-deb -x` output. Known conflict to note in the docs: the hardening item "turn off run-as-node with fuses" would break this wrapper.

## Build order, commits and agents

I orchestrate, run the gates and make each commit. Agents in the same wave own separate files, so they can run in parallel in one working tree. About 24 agents in total.

| # | Commit | Work | Agents |
| --- | --- | --- | --- |
| 0 | `Docs: add the CLI design` | Spec to `docs/superpowers/specs/2026-12-09-cli-design.md`; the IPC and headless-display spike (throwaway, findings into the spec) | 1 Opus (spec review), 1 Sonnet (spike) |
| 1 | `Store: split the pure cores the CLI needs` | `jsonStoreCore`, `crawlReaderCore`, `csvCore` writer, `shared/format.ts`, tests for each | 4 Sonnet in parallel, 1 Haiku (import updates) |
| 2 | `Crawl: move the worker lifecycle into crawlSession` | Extract `crawlSession.ts`, thin `crawlManager.ts`, unit tests with a fake worker; full `pnpm test:e2e` | 1 Opus (design the seam), 1 Sonnet (implement), 1 Sonnet (tests) |
| 3 | `CLI: add the command table, arguments, errors and build entry` | `commandTable`, `args`, `errors`, `context`, `dataDir`, `main`, esbuild entry + guard, tsconfig, `bin`; `help`, `--version`, `schema`, `config` | 1 Opus (plan the CLI team), 2 Sonnet, 2 Haiku (`schema`, `config`) |
| 4 | `CLI: add the progress bar and output modes` | `output/*` with `progressModel` tests (percent, ETA, narrow terminals, non-TTY) | 1 Sonnet, 1 Haiku (table, ansi) |
| 5 | `CLI: run, pause and resume crawls` | `records`, `dataLock`, `crawlRunner`, `crawl`, `resume`, signals, `--fail-on`, `--export` | 2 Sonnet |
| 6 | `CLI: add list, show, delete, issues, rows, export and url` | Read commands over the shared cores | 3 Sonnet in parallel (management / results / url), 1 Haiku (human tables) |
| 7 | `Main: share the data folder with the CLI safely` | App takes the locks, reconcile skips a live CLI crawl, refusals, list reload | 1 Sonnet, 1 Sonnet (tests) |
| 8 | `Crawl: add the render host for CLI rendered crawls` | `main.ts` switch, `appMain.ts`, `renderHost.ts`, `renderClient.ts` | 1 Opus (review the security model against CLAUDE.md), 1 Sonnet |
| 9 | `Tests: run the built CLI end to end` | Process-level tests (below) | 2 Sonnet |
| 10 | `Build: ship the CLI in the .deb` | Wrapper, builder config, check | 1 Sonnet |
| 11 | `Docs: document the CLI` | `docs/guides/cli.md` (with an agent quick start), CLAUDE.md (layout, commands, security, known gaps), README | 1 Haiku, then 1 Opus code review of the whole branch and fixes |

Every commit passes `pnpm typecheck && pnpm test` on its own (exit status checked directly, never through a pipe). Files stay under about 300 lines.

## Verification

- **Unit (vitest, `tests/cli/`):** command table and argument parsing, error and exit-code mapping, data dir resolution per platform, `progressModel`, table and JSON emitters, lock files (live, stale, races), records read-modify-write, `crawlSession` with a fake worker, plus the moved cores' existing tests still passing.
- **Process level (vitest, `tests/cli/cliProcess.test.ts`):** build `cli` and `crawlWorker` with esbuild into a temp dir (as `worker.test.ts` does), run `node cli.js` against `startFixtureSite` with a temp `--data-dir`, and check: a full raw crawl matches the engine test's expected counts; NDJSON events parse and end with `finished`; `issues`, `rows`, `export` (CSV and JSON, file and stdout) and `url` return the fixture's known data; SIGINT gives `paused` and exit 130, `resume` finishes with the same Internal count; exit codes for a bad URL, an unknown id, a live `crawl.lock` and `--fail-on error`.
- **Rendered (Playwright, `e2e/cli.spec.ts`, nested display):** `crawl /js-page --mode rendered` finds `/js-only`; raw does not. A second spec: a crawl made by the CLI appears in the app's Crawls list and opens; the CLI refuses to crawl while the app is open.
- **By hand, in this session:** `pnpm build:electron && node dist-electron/cli.js crawl <fixture>` in a real terminal capture to check the bar redraws on one line; the same piped through `cat` to confirm JSON lines; `pnpm test:e2e` in full after commits 2, 7 and 8, since they touch the app's crawl lifecycle and startup.
- **Not verifiable here:** Windows and macOS data folder defaults (unit-tested only), the installed `.deb` wrapper beyond the extracted-package check.
