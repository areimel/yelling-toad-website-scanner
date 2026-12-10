# Yelling Toad

A free, open-source desktop SEO website crawler, in the same category as Screaming Frog, with no URL cap and no locked features (Electron 45, React 19, TypeScript strict, Vite 8, esbuild for the main process and the crawl worker, `htmlparser2`, `node:sqlite`, vitest, Playwright, pnpm 11). It started as a clone of the owner's Electron app template; the template's eight demos are gone and its shared plumbing stays: six themes (Toad, the default, plus Blueprint, Graphite, Kraft, Gruvbox, Kojima), each soft and hard, light and dark, plus an accent override; typed IPC; a generic collection store with a JSON or a SQLite backend; a native menu from one command table; tray, notifications, command palette, Settings; a dev-only styleguide; and a `yelling-toad` command line tool (`cli/`, plain Node) that runs the same crawl engine on the same data folder.

The app opens on **Home** (`START_ROUTE` in `renderer/shell/router.ts` is `home`, a route outside the sheets). Home is the landing screen: the start form, a resume or running strip, shortcut tiles, recent crawls and App news (the changelog, plus an update notice). There are two sheets: `crawls` (sheet 1, the full list of saved crawls) and `crawler` (sheet 2, the workspace; `recordId` is the crawl id), plus the dev-only `styleguide`. Home is reached with `Ctrl/Cmd+Shift+H`; the rail is hidden on Home. The template's sheet index is gone. Window: 1280x800 by default, at least 960x600.

Terms: the **main process** is the Node side (`electron/`). The **renderer** (`renderer/`) is the sandboxed, untrusted page. The **preload** (`electron/preload.ts`) is the only bridge and exposes `window.app`. The **crawl worker** is a `worker_threads` Worker running `electron/engine/` (bundled as `dist-electron/crawlWorker.js`). A **crawl file** is one SQLite database per crawl. The **CLI** is `cli/` (`dist-electron/cli.js`); for rendered crawls it starts a hidden Electron child, the **render host** (`electron/renderHost.ts`).

Product and roadmap: `docs/PRD.md`. Design: `docs/superpowers/specs/2026-12-09-yelling-toad-design.md`; its "As built" section lists where the code departs, and the code overrides both. The template's own spec and plan are in `docs/superpowers/` for history. Task guides: `docs/guides/` (inherited from the template; each says what no longer applies).

## Commands

```bash
pnpm dev            # vite (first free port from 5173, or APP_DEV_PORT) + esbuild watch + Electron
pnpm typecheck      # renderer/shared/tests tsconfig, then the electron tsconfig
pnpm test           # vitest (pure logic, the engine in-process, SQL against temp files; no Electron, no DOM)
pnpm theme:check [id]   # contrast check of every theme variant, or one id (pnpm theme:check toad)
pnpm test:e2e       # Playwright on the built app in a nested display; crawls the local fixture site (needs Xephyr or Xvfb)
pnpm build          # typecheck + renderer bundle (dist-renderer) + main, preload, crawlWorker and cli bundles (dist-electron)
pnpm build:electron # the four bundles alone (main, preload, crawlWorker, cli.js); no typecheck
pnpm cli <args>     # the command line tool (run build:electron first); `pnpm cli -- <args>` works too (one leading -- is dropped)
pnpm build:release  # as build, without the styleguide; scripts/check-release.mjs fails if it leaked in
pnpm dist           # build:release + .deb in release/ (Linux x64)
pnpm dist:win | dist:mac   # configured, never run
node scripts/capture.mjs --out shot.png --empty --fixture-site --crawl '{{SITE}}/'   # see "Verifying without a person"
```

Run `pnpm typecheck && pnpm test` before every commit and check the exit status itself: piping a gate through `tail` or `grep` hides a failure. CI (`.github/workflows/ci.yml`, Node 24) runs the same two on pushes to `main` and on pull requests, plus an e2e job under Xvfb; it skips changes that touch only `docs/`, `website/` or `*.md` (so never make these checks required in branch protection), cancels a pull request's run when a newer push supersedes it, and caps the jobs at 10 and 20 minutes. The repo is public, so its GitHub-hosted minutes are free. No lint or format script; follow the surrounding style (two spaces, double quotes, semicolons). `website/` is still the template's Astro site, a separate pnpm project with its own checks (`pnpm --dir website check|build|test:browser`, `website/README.md`); the root gates never see it, and nothing in it has been rebranded. Build-script approval for dependencies is in `pnpm-workspace.yaml` (`allowBuilds`).

## Layout

```
cli/                      the command line tool (`yelling-toad`); plain Node, never imports electron (build guard)
  main.ts run.ts args.ts commandTable.ts   entry (side effects only); one invocation; argument parsing over the command table
  errors.ts context.ts dataDir.ts          ERROR_CODES, EXIT_CODES, CliError, toCliError; the run's context; the data folder
  commands/               one file per command; index.ts is the registry; help.ts and schema.ts print from the table;
                          crawlView.ts (the status shown for a crawl, short ids)
  crawlRunner.ts crawlRunnerCore.ts crawlReporter.ts   a CLI crawl's lifecycle over crawlSession (runner); its pure decisions
                          and event shapes (core); what people and scripts see (reporter)
  renderClient.ts         finds Electron, starts the render host, forwards render requests
  writeGuard.ts crawlAccess.ts records.ts   the lock checks and stale records; id to record and read connection; crawls.json
  settingsFile.ts crawlSettingsFlags.ts     the app's settings.json (read only); flags over file over defaults
  rowsView.ts urlLookup.ts                  view flags as a query; a URL from an address or a numeric id
  bin.ts crawlIds.ts crawlMeta.ts issueCounts.ts pipeGuard.ts   the command name in messages; short ids and the id a
                          live lock names; the config a crawl file's meta holds (resume, show); the `issueCounts` JSON names; stdout
                          and stderr that survive a reader that went away (EPIPE)
  output/                 emit.ts (text or JSON; stdout and stderr), ansi.ts, safeText.ts, table.ts (renderTable),
                          plural.ts, progressBar.ts + progressModel.ts
  silenceWarnings.ts version.ts             drops only node:sqlite's ExperimentalWarning; the version from the build
electron/                 main process (Node)
  main.ts appMain.ts renderHost.ts   main.ts picks the app (appMain.ts: startup, lifecycle and shutdown) or the render host
                          (renderHost.ts: a hidden Electron child of the CLI for rendered crawls; no window, store or IPC)
  window.ts menu.ts menuTemplate.ts  window + close guard; native menu
  preload.ts devCapture.ts           the bridge; the screenshot harness (not in packaged builds)
  engine/                 the crawl worker. Never imports electron (scripts/build-electron.mjs fails the build if the
                          crawlWorker bundle does); runs in-process under vitest. worker.ts (entry, port adapter),
                          engine.ts (loop, pause/stop), scheduler.ts (concurrency, per-host delay), pagePipeline.ts
                          (one URL: robots, fetch, render, extract, link rules), fetcher.ts + fetchCore.ts, robots.ts +
                          robotsCache.ts, urlNorm.ts, htmlExtract.ts + htmlText.ts, urlFacts.ts, indexability.ts,
                          issueRules.ts (live checks), crawlStore.ts + crawlStoreSql.ts (single writer, batches),
                          analysis.ts + analysisSql.ts (post-crawl checks), schema.ts (CRAWL_MIGRATIONS, META_KEYS)
  features/crawl/         crawlManager.ts (the app's adapter over crawlSession.ts: records, tray, notification, power save,
                          the render pool, refusals while the CLI holds crawl.lock) + crawlManagerCore.ts (pure: exitStatus,
                          resumeError, cliLockRefusal), crawlSession.ts (one worker's lifecycle, shared with the CLI),
                          crawlRun.ts (state of one run), crawlReader.ts (the app's read-only connection cache) +
                          crawlReaderCore.ts (opens a crawl file read-only, shared with the CLI), crawlQuery.ts + viewSql.ts
                          (grid rows, overview), crawlDetail.ts (URL detail, links), csvExport.ts + csvCore.ts + csvWrite.ts
                          (rows to CSV; the atomic file write), crawlFiles.ts + crawlFilesCore.ts, crawlReconcile.ts (startup),
                          crawlDataPolicy.ts (what data:* may do to crawls), crawlRender.ts (render seam), renderPool.ts +
                          renderSession.ts + renderCore.ts, renderHostProtocol.ts (messages between the CLI and the render
                          host), dataLock.ts (app.lock, crawl.lock), dataFolder.ts (the app's side of the locks), cliLockWatchCore.ts
                          (re-reads the crawl list while the CLI crawls)
  features/               appProtocol.ts + appServe.ts, deepLink.ts + deepLinkParse.ts, files.ts + filesCore.ts (dialogs),
                          tray.ts, notifications.ts, logger.ts, links.ts, powerSave.ts, assets.ts,
                          updateCheck.ts + updateCheckCore.ts (the one GitHub release request; the pure parse and state)
  ipc/                    handle.ts (handle, handleDrop, emit), validate.ts (v.*), app.ts data.ts settings.ts,
                          crawl.ts + crawlArgs.ts (the crawl:* validators, kept apart so tests load them), index.ts
  store/                  the template's collection store (config.ts + configCore.ts, backend.ts, backends/json.ts and
                          sqlite.ts, sql/, migrations/ 001_initial + 002_crawls, collection.ts, settings.ts, windowState.ts,
                          bundle.ts + dataTransfer.ts); sql/dbOpen.ts openDatabase() also opens crawl files;
                          jsonStore.ts + jsonStoreCore.ts (the JSON files; the core is shared with the CLI)
shared/                   imports neither electron nor React
  brand.ts                name, ids, scheme, links, default theme: the one rebrand file
  crawl/                  the crawl contracts: views.ts, columns.ts, issues.ts (catalogue + THRESHOLDS), labels.ts (words
                          for every enum), facts.ts (FetchResult, PageFacts, UrlFacts, LINK_TYPE, URL_STATE), types.ts
                          (CrawlConfig, RowsQuery, Overview, UrlDetail, ...), status.ts, protocol.ts (worker messages; `healSavedConfig`),
                          fetchTypes.ts (what a crawl fetches: classes, extension tables, classifyTarget, wantsTarget), crawlSettings.ts, startUrl.ts (parseStartUrl), cellFormat.ts (how a grid cell is drawn; the CLI too),
                          crawlRecord.ts (sortCrawls, canResume, canDelete, isActive, crawlDuration, startedLabel)
  changelog.ts            parseChangelog: entries with headline (falls back to "Version X") and summary (first bullet)
  release.ts              VERSION_RE, isVersion, compareVersions, releaseUrl (the tag page), latestReleaseApiUrl
  ipc/                    define.ts, app.ts data.ts settings.ts crawl.ts, index.ts (IPC map + types), bridge.ts
  collections/            base.ts, heal.ts, crawls.ts (the only collection), index.ts (COLLECTIONS)
  throttle.ts             leading + trailing throttle with an injectable clock (crawl:progress)
  format.ts               counts, times, byte sizes and durations as words (the renderer and the CLI)
  commands.ts settings.ts theme.ts csp.ts superseded.ts
renderer/
  apps/                   registry.ts (BASE_APPS: crawls, crawler; DEV_APPS: styleguide), types.ts
    crawls/               CrawlsApp, CrawlRow, RenameCrawlDialog, crawlsModel.ts (filter, name check), crawls.css
    crawler/              CrawlerApp (layout), TopBar, GridToolbar, ResultsGrid, IssuesPanel, DetailPane +
                          DetailSummary + LinksTable + HeadersTable, useCrawlProgress/useOverview/useUrlDetail, pure
                          crawlerModel.ts issuesModel.ts detailModel.ts, cellFormat.ts (re-exports shared/crawl/cellFormat.ts),
                          crawler*.css
    styleguide/           dev only; entries/components/<Name>.tsx per common component, entries/patterns/CrawlIssuesPanel.tsx
  components/common/      the template's kit plus DataGrid (+ gridModel.ts: virtualized, fixed --row-h), Tabs, and SplitPane
                          extended (orientation, fixed end, draggable divider; splitModel.ts)
  components/crawl/       StartForm (+ startForm.css): the address field, mode switch and Start, plus FetchTypes (+ pure fetchTypesModel.ts, also used in Settings > Crawling), shared by Home and the
                          crawler TopBar; not common, so no styleguide sheet
  hooks/                  usePagedRows (+ pagedRowsModel.ts: 100-row pages, LRU of 20, epoch refresh), useCollection,
                          useSettings, useAppEvent, useShortcuts, useDismiss, useLatest, useCrawlActions (start a crawl or
                          resume one, then navigate to the crawler; toasts an error), useNow (a clock tick for "2 h ago")
  settings/               SettingsScreen, AppearanceSection, ThemeControls, CrawlSection + crawlSectionModel.ts, DataSection,
                          AboutSection
  shell/                  the template's shell; home/ is Home (Home.tsx: layout and the crawls read; HomeActions.tsx: start
                          form, resume or running strip, shortcut tiles; HomeRecents.tsx: 5 newest crawls; HomeNews.tsx: update
                          notice and 4 newest changelog entries; homeModel.ts: pure picks and HOME_TILES; home.css)
  theme/ styles/ utils/ types/   tokens (themes/toad.css added), styles (grid.css, tabs.css); utils/format.ts re-exports
                          shared/format.ts; utils/changelog.ts keeps only the ?raw CHANGELOG import
tests/                    vitest: engine/ (engine end to end against the fixture site, fetcher, robots, extraction, rules,
                          store, analysis, hostile input, worker), crawl/ (contracts, queries, viewSql, detail, CSV, IPC
                          args, manager core, render core, data policy, throttle, startUrl), apps/, components/, main/,
                          store/ (store/fixtures/ keeps notes/tasks/snippets specs as samples), settings/, top-level;
                          cli/ (the command line tool's units, no Electron; cliCrawlProcess runs the built cli.js and
                          crawlWorker.js as processes); crawl/ also has the session, render host protocol, locks and CSV write
e2e/                      Playwright: app.ts (fixtures: launch, relaunch, backend, seed, site, slowSite, stubDialogs),
                          smoke, crawl, pause, rendered, persistence, transfer specs, and the command line specs: cli (a crawl
                          through the built cli.js, rendered through the render host), renderHost, shared (a live CLI crawl,
                          the app's refusals, app.lock)
scripts/                  dev.mjs, build-electron.mjs (four bundles: main, preload, crawlWorker, cli; the no-electron guard
                          covers crawlWorker and cli), capture.mjs + capture-seed.mjs,
                          check-release.mjs, theme-check.mjs, make-icons.mjs; lib/ display.mjs, seed.mjs, devPort.mjs,
                          fixtureSite.mjs + fixturePages.mjs (the local test site), themeCheckEntry.ts
build/                    placeholder icons; linux/ and yelling-toad-cli.sh (the installed CLI wrapper, see cli-packaging.md).
                          electron-builder.yml (root) lists asarUnpack: dist-electron/crawlWorker.js*
docs/                     PRD.md, superpowers/ (specs, plan), guides/ (cli.md is the command line tool's guide)
```

## How a crawl works

- **Start.** `StartForm` (`renderer/components/crawl/`, used by Home's Actions and the crawler TopBar) shows a "Fetch" row under the address (`FetchTypes.tsx`: Pages locked on, PDFs, Images, CSS, JS, Videos, Fonts, "Other extensions"; ordinary settings, also in Settings > Crawling) and checks the address with `parseStartUrl`; `useCrawlActions` (start or resume, then navigate to the crawler, toast on error) calls `crawl:start {url, mode}`. Main validates it again, refuses if a crawl is running (one at a time: `ALREADY_RUNNING`), creates the `crawls` record (status `running`, name = host), and `launch()` starts a `crawlSession` (`crawlSession.ts`, shared with the CLI), which spawns `new Worker(crawlWorker.js)` (from `app.asar.unpacked` when packaged, `workerBundlePath`) with a `StartMessage` holding the crawl file path and `toCrawlConfig(getSettings())`. The worker opens and migrates the file, posts `ready`, and only then may main read it; if `ready` does not come in time the worker is terminated and `crawl:start` fails, leaving no record and no file (a failed resume puts the record's old status back). Timeouts: `READY_TIMEOUT_MS` 15 s, `RESUME_READY_TIMEOUT_MS` 60 s (`crawlManagerCore.ts`). Prevent-suspension power save is held while a worker lives.
- **Loop** (`engine.ts`). Takes queued URLs breadth first (`ORDER BY depth, id`, a buffer of 64), and `scheduler.ts` decides which may start: at most `concurrency` in flight; per host the delay is max(`delayMs`, robots Crawl-delay capped at 10 s), and a host with a delay takes one request at a time. `pagePipeline.processUrl` does one URL: external URLs get a check only (HEAD, then GET on 405/501, body cancelled, never followed further); internal URLs pass robots (`robotsCache.ts`), then `fetcher.ts` (global `fetch`, `redirect: "manual"`, one timeout over the whole request, HTML read up to 10 MB, other bodies only counted up to 5 MB when there is no Content-Length, headers at most 64 of 8 KB), then for an HTML 2xx page `htmlExtract.ts` (htmlparser2 SAX) gives `PageFacts`, `urlFacts.ts` flattens them, `indexability.ts` sets `indexable`/`index_reason`, `issueRules.ts` gives the live issues. A 3xx records `redirect_url`, links the hop (type `redirect`) and queues the target at the same depth.
- **Link rules** (`pageTargets`, `applyOutcome`). Every link target gets a `urls` row. Anchors are followed unless nofollow (link rel or page-level), internal within `maxDepth`, external only with `checkExternal`; every target is classified before any request (`classifyTarget` in `shared/crawl/fetchTypes.ts`: img, css and js links say what they are; anchors, iframes, canonicals, redirects and meta refresh go by the address's extension; none or unknown is a page) and fetched only when `wantsTarget` says so: pages always, other classes when their `CrawlConfig.fetchTypes` box is on or the extension was typed (zip, docx, mp3 and the like only when typed); it applies to internal and external targets on top of the depth, nofollow and `checkExternal` rules, and the start URL is always fetched. A target not wanted is marked skipped (reason "limit", with a `kind` hint so unfetched images still list in Images and `img_missing_alt` still fires) and held; a later wanted link revives it. `maxUrls` counts internal URLs fetched or in flight; once reached, queued internal URLs are marked skipped (`index_reason` null) and external checks go on.
- **Writes.** `crawlStore.ts` is the only writer: a transaction is committed every 100 saved URLs or 250 ms, then `epoch` is bumped in `meta` and `progress {counters, epoch, elapsedMs}` is posted. Each page's writes run in a savepoint (`applyGuarded`): if they throw, an error row is written instead. Main pushes `crawl:progress` through a 250 ms throttle (at most 4 a second, flushed at once on a status change), updates the record on status changes, and sets the tray text at most once a second.
- **End.** Queue empty: status `analysing`, then `analysis.ts` in one transaction recounts `inlinks` and rebuilds every post issue from `analysisSql.ts`, then status `done` and a "Crawl finished" notification. Stop: in-flight requests are aborted and requeued, then analysis runs on what was crawled, status `stopped`. Pause: no new requests, in-flight ones get `PAUSE_GRACE_MS` (5 s) then are aborted and requeued, status `paused`, no analysis. Any unexpected throw rolls back the open batch and posts `failed`. The worker closes the file and exits. Analysis blocks the worker's thread, so a stop or pause during `analysing` cannot be read: main kills the worker after `ANALYSIS_SIGNAL_KILL_MS` (5 s), the transaction rolls back, and the crawl is `interrupted`; analysis that runs past 10 minutes is killed the same way. The analysis a stop itself starts gets the full 10 minutes and ends `stopped`; only a second stop or a pause sent while it runs cuts it short.
- **Exit mapping** (`exitStatus`). A status the worker posted wins. Without one: a worker that raised an error event (out of memory included; the worker heap is capped at 2 GB) is `failed`; a worker main terminated (quit, a drain that took over 20 s, analysis killed) is `interrupted`; anything else is `failed`.
- **Resumable** (`RESUMABLE`): `paused` and `interrupted`. `done`, `stopped` and `failed` are final. Resume spawns a new worker with `resume: true`; start URL, mode and config come from the file's `meta` (the config main sends is ignored), `fetching` rows go back to `queued`, held URLs are reloaded, and the crawl carries on; analysis runs again at the end (it is idempotent). A file saved before fetch types has none in `meta.config`: `healSavedConfig` fills in "everything", so it resumes as it began. At startup `crawlReconcile.ts` turns records left `running` or `analysing` into `interrupted`, and only logs crawl files with no record and records with no file. Quit and window close pause the running crawl and terminate it after `SHUTDOWN_MS` (pause grace + 1 s, so 6 s); the record then reads `paused` or `interrupted`. `crawl:delete` refuses the running crawl. Settings > Data > Reset stops any crawl without draining and deletes every crawl file.
- **Read path.** Main reads a crawl file through its own read-only connection (`crawlReader.ts` keeps at most two cached, LRU, and refuses while the crawl is starting; `crawlReaderCore.ts` opens the file with `readOnly`, `query_only` and `busy_timeout` 2000, shared with the CLI). `crawl:rows` builds SQL only from allowlisted ids (`crawlQuery.ts` + `viewSql.ts`: the view's base WHERE, a predicate or `EXISTS` on `issues`, a `LIKE` search over the view's text and url columns with `%_\` escaped, `ORDER BY` with NULLs last and `id` as tie-break, `LIMIT/OFFSET`), clips text cells to 4000 characters in SQL, and runs a `COUNT(*)` per page. `crawl:overview` counts tabs, filters and issues for every view (up to 21 statements). The page reads through `usePagedRows` (100-row pages, at most 20 cached, refetching visible pages when the progress `epoch` passes the page's) into the virtualized `DataGrid`. `crawl:url` gives one `UrlDetail` (headers, issues, redirect chain); `crawl:links` pages the Inlinks, Outlinks and Images tabs (Inlinks and Outlinks list hyperlinks only, type `a`). CSV export opens its own connection and streams every matching row.
- **Rendered mode.** The raw request is always made first (status, headers, redirects come from it). For an internal HTML 2xx page the worker posts `render {url, timeoutMs, settleMs}`; main (`crawlRender.ts` -> `renderPool.ts`) clamps the request (`sanitizeRenderRequest`: http(s) only, at most 2048 characters, timeout at most 120 s, settle at most 30 s), queues it FIFO for up to two hidden windows (`MAX_WINDOWS`), loads the page, waits `settleMs` after `did-finish-load`, reads `outerHTML` (capped at 5,000,000 characters) in an isolated world, and answers `rendered`. Each render is held to a budget so the answer reaches the worker before its own timeout (timeout + settle + 10 s); a window is reset to `about:blank` after each render and replaced after 50 renders, a crash, a hang or a failed reset. On failure the raw HTML is used and the page gets `render_failed`. The pool is created per rendered crawl (`prepareRenderPool`, which also sets the user agent and clears the session) and destroyed when the crawl ends, when the main window closes and on quit, so hidden windows never keep the app alive. The CLI's rendered crawls do not use this pool: the CLI starts a render host, a hidden Electron child (`electron/renderHost.ts`, `cli/renderClient.ts`), which runs the same pool.

## How the rest fits together

The template's plumbing is unchanged; the short version:

- **Page origin and CSP.** The packaged page is served from `yelling-toad-app://renderer/` (`appProtocol.ts`, `appServe.ts`, confined to `dist-renderer`). `buildCsp()` (`shared/csp.ts`) sends one policy: everything from `'self'`, `connect-src 'none'` (the page never touches the network), fonts from `'self'` only, no `data:` fonts. In dev the page comes from Vite and `applyDevCsp` allows the HMR socket.
- **Window.** `contextIsolation`, `sandbox`, no `nodeIntegration`; shown on `ready-to-show`; bounds saved in `window-state.json`; `APP_WINDOW_BOUNDS` overrides them (the comment says it is ignored when packaged; the code does not check). `lockDownSession` grants only `fullscreen`; `lockDownContents` blocks navigation, popups and webviews (render windows get `lockDownRenderContents` instead, chosen in `main.ts` by session). Single-instance lock. Close to tray (off by default) hides the window; the crawl keeps running.
- **IPC.** Every channel is declared once in `shared/ipc/<part>.ts` (`invoke`, `drop`, `event`), merged in `shared/ipc/index.ts`, refused by the preload if unknown. `electron/ipc/<part>.ts` calls `handle(channel, validator, fn)`: main window top frame only, every argument checked with `v.*`, errors rethrown as plain `Error(message)`. `emit` pushes events; the page listens with `useAppEvent`. Channel names are `<part>:<verb-kebab>` (`tests/ipc.test.ts`). Parts: `app` (also `menu:`, `window:`, `log:`, `links:`), `data`, `settings`, `crawl`. The update check adds `app:update-status` (`invoke<[], UpdateStatus>`; the page reads it, nothing is pushed) and `links:open-release` (`invoke<[version], void>`: the version is checked by `VERSION_RE`, main builds the tag URL with `releaseUrl` and opens it through `openExternalHttps`; the page never sends a URL).
- **Collections and store backends.** `shared/collections/crawls.ts` is the only `CollectionSpec` (`max` 10,000). The generic store (`store/collection.ts`) does list/create/update/remove/restore/reorder, assigns 16-hex ids, heals every payload and pushes `data:changed`; `useCollection("crawls")` reads it. `STORE_BACKEND` (`store/config.ts`) is `json`; `APP_STORE_BACKEND=json|sqlite` overrides it in dev and the e2e suite runs both. The SQLite backend needs a `TableDef` (`store/sql/tables/crawls.ts`), migration `002_crawls.ts` and an `IMPORT_ORDER` entry, all present. Crawl results are never in the store: they live in crawl files.
- **Settings and themes.** `shared/settings.ts`: per-mode themes, mode, contrast, accent, `closeToTray`, `notifications`, `checkForUpdates` (default on; Settings > Behaviour, "Check for new versions"), plus the crawl keys from `shared/crawl/crawlSettings.ts` (healed and clamped there; `crawlPdfs|Images|Css|Js|Videos|Fonts` booleans, off, and `crawlExtensions`, a canonical list such as "zip, docx" of at most 50 entries, which `toCrawlConfig` maps to `CrawlConfig.fetchTypes`). `useSetting`, `settings:changed`. Six themes in `renderer/theme/themes/` (`THEMES` in `shared/theme.ts`, Toad first and `brand.defaultTheme`); main passes the variant to the preload so the first paint is right.
- **Commands.** One table: `SHELL_COMMANDS` and `goCommands()` in `shared/commands.ts`, plus each app's `commands` (`crawls.new` key `n`; `crawler.start|pause|resume|stop`, `crawler.export` `CmdOrCtrl+E`, `crawler.focusSearch` key `/`). It drives the shortcuts, the native menu, tooltips (`hint()`), the palette and the `?` help. Handlers register with `useCommandHandlers`; the palette lists only commands with a handler.
- **Shell.** `renderer/apps/registry.ts` is the only list of sheets; array order is the sheet number and `Ctrl/Cmd+1..9`. Each sheet is lazy loaded behind an `ErrorBoundary`. `router.ts` reduces `home | settings | app(appId, recordId)`; `START_ROUTE` is home, and an unknown app goes home. Home is not a sheet (no number, no rail entry).
- **Home and App news.** The changelog (`CHANGELOG.md`, bundled with `?raw`) is the only source of news; `shared/changelog.ts` parses it and `HomeNews` shows the 4 newest entries. Home's update notice reads `app:update-status` and shows "Version X is available" with a Get it button (`links:open-release`). The Crawl again and Resume actions use `useCrawlActions`; the form is disabled while a crawl is running. Apps use `ShellContext` hooks (`useShell`, `useTitleInfo`, `useCommandHandlers`, `useNavigationGuard`).
- **Styleguide.** Dev only (`__STYLEGUIDE__`, false for `--mode release`); every common component needs a sheet (`tests/styleguideCoverage.test.ts`); `docs/guides/styleguide.md`.
- **Deep links.** `yelling-toad://home`, `://settings`, `://open/<appId>[/<recordId>]` (`deepLinkParse.ts`, strict), for example `yelling-toad://open/crawler/<crawlId>`. Links that arrive before `app:ready` are queued. Registered as the default protocol client only when packaged.

## The command line tool

`yelling-toad` (`cli/`, bundled to `dist-electron/cli.js`) runs the crawl engine from a terminal and reads or changes the same data folder as the app. Usage for people and agents: `docs/guides/cli.md`.

- **Plain Node.** `cli/` never imports `electron`; the build guard fails `pnpm build:electron` if it does, as it does for the worker. It uses the pure parts of `electron/features/crawl/` (`crawlSession.ts`, `crawlManagerCore.ts`, `crawlQuery.ts`, `crawlDetail.ts`, `crawlReaderCore.ts`, `dataLock.ts`) and `electron/store/jsonStoreCore.ts`. The worker runs as a `worker_threads` Worker of the CLI process (`crawlRunner.ts`).
- **One command table.** `cli/commandTable.ts` declares each command's positionals, flags, defaults, ranges, choices, `writes` and examples. `args.ts` parses from it, `commands/help.ts` prints help from it, `commands/schema.ts` prints it as JSON, and each command is typed from its entry (`ParsedCommand<N>`). `commands/index.ts` maps every name to a function, so a missing one fails the typecheck. `cli/errors.ts` holds `ERROR_CODES` (code, exit, hint) and `EXIT_CODES`; `toCliError` maps the shared cores' plain messages to codes.
- **Output.** `main.ts` wraps stdout and stderr in `pipeGuard.ts`: after an EPIPE (`| head`) writes are dropped, and a running crawl is paused as by a first SIGTERM (exit 130, record `paused`, lock released); a command that only prints exits 0. `args.ts` drops one leading `--` (so `pnpm cli -- <args>` works), and `crawl` refuses an address starting with `-`. `cli/output/emit.ts` decides once per run: JSON or text (`--json`, `--no-json`, or stdout not a terminal). Results go to stdout; progress, notes, warnings and errors go to stderr; an error is `{"error":{code,message,hint}}` in JSON mode. `crawl` and `resume` print the events of `cli/crawlRunnerCore.ts` as NDJSON. Progress is a bar on a terminal, else a line every 5 s; JSON progress comes at most once a second.
- **Runs.** `cli/crawlRunner.ts` is the CLI's side of one crawl, as `crawlManager.ts` is the app's: it starts the render host for a rendered crawl, runs a `crawlSession`, keeps the record in step, turns SIGINT and SIGTERM into a pause (a second signal kills), reads the totals and runs `--export`. `commands/crawl.ts` and `commands/resume.ts` take the locks and create the record, through `writeGuard.ts`.
- **Shared data folder.** `writeGuard.ts` refuses writes with `APP_RUNNING` while `app.lock` is live and with `ALREADY_RUNNING` while any `crawl.lock` is; it also fixes records left `running` by a killed CLI. The app's side is `electron/features/crawl/dataFolder.ts`. `dataLock.ts` holds the rules for both: an exclusive create decides a race, a stale lock (dead pid, or invalid content) is replaced only when its content is unchanged, and a lock held by our own pid counts as live. The CLI writes `crawls.json` only, through `cli/records.ts`; the app's list re-reads it while a CLI crawl holds `crawl.lock` (`cliLockWatchCore.ts`).
- **Rendered mode.** `cli/renderClient.ts` finds Electron (`YELLING_TOAD_ELECTRON`, else this process when it is Electron, else the `electron` package) and starts `electron/renderHost.ts` as `--render-host --headless --disable-gpu` (no display and no GPU needed; the GPU is off because the host crashed with SIGSEGV on GitHub runners, which have none) with an IPC channel and a temporary user-data folder inside a private per-user folder (`<tmp>/yelling-toad-render-<uid>`, mode 0700, verified: a real directory we own, not group or world writable; else a fresh mkdtemp and no cleanup). Stale profiles are removed only inside it, never through a symlink. The sandbox flag is off only when `YELLING_TOAD_NO_SANDBOX=1`. Messages are checked by `renderHostProtocol.ts` on both sides. A render never rejects: a dead host answers "Rendering is not available" and the page keeps its raw HTML. The host exits when its channel closes.
- **Adding a command.** An entry in `COMMAND_TABLE` (`positionals`, `flags`, `writes`, `examples`); a file `cli/commands/<name>.ts` taking `ParsedCommand<"<name>">`; its line in `commands/index.ts` (the typecheck requires it); a test in `tests/cli/`. A write command sets `writes: true` and calls the guards in `writeGuard.ts` first. A new error code goes in `ERROR_CODES` with its exit code (never rename one); a new exit code also goes in `EXIT_CODES`. Exit 130 is an exit code only (`INTERRUPTED_EXIT`), with no error code. `INTERNAL` means a bug: an ordinary failed write is `WRITE_FAILED`. Config flags out of range are clamped as the app does, with a warning per flag (`clampWarnings`), and their ranges in help and `schema` come from `CRAWL_LIMITS`.
- **Tests.** The units in `tests/cli/` need no Electron. `tests/cli/cliCrawlProcess.test.ts` runs the built `cli.js` and `crawlWorker.js` as processes against the fixture site.

## Rules

- **One source of truth.** Brand in `shared/brand.ts` (`tests/brand.test.ts` checks `package.json` and `electron-builder.yml`). Channels in `shared/ipc/`. Commands in `shared/commands.ts` and the apps' `commands`; never hard-code a shortcut hint, use `hint()`. Tokens in `renderer/theme/`. Collections in `shared/collections/`. Crawl views, columns, issues, thresholds, labels, statuses, settings and the worker protocol in `shared/crawl/`; the SQL for each id in `viewSql.ts`, `issueRules.ts` or `analysisSql.ts`, each an exhaustive `Record` so a missing entry fails the typecheck. The CLI's commands and flags are in `cli/commandTable.ts`, its error and exit codes in `cli/errors.ts`; its help and `schema` are built from them.
- **Tokens only.** No raw hex or rgba outside `renderer/theme/`. Severity uses existing tokens (`--danger`, `--accent`, `--text-muted`) and is always shown with a label and a count. Fonts are bundled Barlow and Barlow Condensed, never from a CDN or `data:`.
- **Common components first.** Reuse `renderer/components/common/*` and the hooks; every common component has a styleguide sheet. Extract at the third use. Apps never build their own confirm dialog (`useShell().confirm`).
- **File size.** Under about 300 lines; split by responsibility.
- **Pure logic in tested modules** (`*Model.ts`, `*Core.ts`, `*Shape.ts`, and everything in `electron/engine/`); hooks and components stay thin; main files that import `electron` keep their pure part in a sibling. `electron/store/sql/`, `electron/engine/` and `crawlQuery.ts`/`viewSql.ts`/`crawlDetail.ts` take a `DatabaseSync` and never import electron.
- **Layering.** `shared/` imports neither `electron` nor React; `electron/` never imports from `renderer/`; `electron/engine/` never imports `electron` (build guard); `cli/` never imports `electron` either (build guard).
- **New IPC** goes `shared/ipc/` then `electron/ipc/` (handler plus validators). Never add a channel that takes a path, a URL or a command from the page (`crawl:start` is the one exception; see below).
- **Crawled text is hostile.** Render it as React text only, never as HTML; read it from the database clipped (`clipSql`); never build SQL or a regex from it. In the CLI's text output, crawled strings go through `cli/output/safeText.ts` or `renderTable` (`cli/output/table.ts`), which turns control characters into spaces.
- **Schema.** The crawl file schema is `CRAWL_MIGRATIONS` in `electron/engine/schema.ts`: append a version, never edit version 1. The app store's migrations are in `electron/store/migrations/`, same rule.
- **Styling.** Sentence-case copy; 2 px radii; motion only in answer to an action and not under `prefers-reduced-motion`; visible focus. App CSS classes start with the app id (`crawls-`, `crawler-`).

## Security model

The renderer is sandboxed with context isolation and treated as untrusted. Main validates everything it receives, from the page and from the worker.

- **Sender and arguments:** only the main window's top frame; every argument through a `v.*` validator (`crawlArgs.ts` for `crawl:*`): `crawlId` is `v.recordId`, `urlId` an int, view, filter, sort, direction and link kind `v.oneOf` their id lists, search a line of at most 200, offset at most 1e9, limit 1..500.
- **The one URL from the page.** `crawl:start` takes `{url <= 2048, mode}`; `parseStartUrl` runs in the form and again in main: trims, adds `https://` when there is no scheme, http and https only, no user name or password, a host required, no fragment. Localhost, private addresses and ports are allowed on purpose (staging sites). No other channel takes a URL, a path or a command.
- **Crawled content is hostile input.** Shown as React text only. The extractor clips text (titles and headings 2000, anchor text 200, alt 500, descriptions read to 10,000 and stored to 2000 with the real length kept), keeps at most 100 entries per list and 20,000 links per page (the rest are counted and logged), ignores hrefs over 4096; the fetcher caps bodies and headers; robots.txt is cut at 500 KB and 20,000 rules and its patterns are matched by scanning, never compiled to a regex. Opening and copying go by `(crawlId, urlId)`: main reads the URL from the crawl file and opens only http(s) (`crawl:open-url`). CSV cells starting with `=`, `+`, `-`, `@`, tab or CR get a `'` prefix (`csvCore.ts`); the file is chosen in main's save dialog and written to a temp file, then renamed.
- **SQL.** Built only from constants keyed by allowlisted ids; the filter and sort must belong to the view; every value is a parameter.
- **Worker.** Never imports electron; main checks every message with `isWorkerMessage` (an invalid one is dropped and logged once) and caps worker log lines at 200 per run. The worker checks main's with `isMainMessage`.
- **The `crawls` collection is a display cache** owned by the crawl manager. Through `data:*` the page may list crawls and rename one (`{name}` only); create, remove, restore, reorder and other fields are refused (`crawlDataPolicy.ts`). Delete goes through `crawl:delete`. Resume reads start URL, mode and config from the crawl file, not the record. Export and import skip the `crawls` collection (`BUNDLE_EXCLUDED`): crawl files are not in a bundle.
- **Render session** (`renderSession.ts`). Partition `crawl-render`, in memory only; every permission request and check denied, device and display-media requests denied, downloads cancelled, requests other than http, https, data and blob cancelled, spellcheck off, client certificates never picked. Windows: hidden, not focusable, `sandbox`, `contextIsolation`, no preload, no `nodeIntegration`, `disableDialogs`, images off, devtools off, audio muted; `window.open` denied, webviews refused, navigation and redirects only to http(s), `beforeunload` cannot block; `window.print` is disabled in every document through the DevTools protocol (`PAGE_GUARD_CODE`) because a print blocks a hidden page for good. The DOM is read in an isolated world. Storage, cache, auth cache and host cache are cleared before each rendered crawl, not between pages.
- **Update check** (`electron/features/updateCheck.ts`, pure part in `updateCheckCore.ts`). Main only, at the main window's `ready-to-show`, once per run: one global `fetch` to `api.github.com/repos/<owner>/<repo>/releases/latest` (built from `brand.links.source`), 8 s timeout, `redirect: "error"`, body capped at 256 KB, and only `tag_name` and `name` are read (`name` clipped to 120 characters and stripped of control characters). It runs only when packaged, or with `APP_UPDATE_CHECK=1` in dev, and only when `checkForUpdates` is on. The answer stays in memory; the page reads it through `app:update-status`, and asks once more after 10 s if the first answer was still `checking`. CSP is unchanged (`connect-src 'none'` still holds for the page). `links:open-release` takes a version, never a URL.
- **Session, menu, logging** as in the template: no permission but `fullscreen` for the app window; `sanitizeMenuContext` cuts down the page's menu context; `log:write` capped at 2000 characters and 20 a minute.
- **Command line tool and render host.** `crawl` takes its address through `parseStartUrl`, as the app does. The render host (`electron/renderHost.ts`) accepts only messages that pass `parseParentMessage` and `parseHostMessage` (`renderHostProtocol.ts`), renders in the app's render session (`lockDownRenderContents`), refuses every other web contents, and exits at once without its IPC channel. The render sandbox stays on unless `YELLING_TOAD_NO_SANDBOX=1` is set in the environment; the CLI warns on every such crawl. The lock files coordinate the app and the CLI; they are not access control, since any process that can write the data folder can change them.
- **Capture display:** the nested X server admits only clients with an owner-only cookie.

## Concurrency rules

- One crawl at a time. Each worker has its own `Run` (`crawlRun.ts`); a late message or exit from an earlier worker is ignored because `current` is no longer that run. After any `await` in main, re-check `current`.
- One crawl at a time across processes too: a live `crawl.lock`, held by the app or by the CLI, refuses another start (`cliLockRefusal` in `crawlManagerCore.ts` for the app; `writeGuard.ts` for the CLI).
- Replaced requests are "superseded": a stale request throws `supersededError()` (`shared/superseded.ts`); callers treat `isSuperseded(e)` as ignore silently.
- In the page only the latest request may set state (`usePagedRows`, `useOverview` and `useUrlDetail` drop stale answers; in `useCrawlProgress` a progress push beats an older `crawl:active` answer).
- Kill what you supersede, from the real shutdown path in `main.ts` (not `before-quit` alone, which a close guard can cancel): `destroyRenderPool()`, `shutdownCrawls()` (pause, kill after `SHUTDOWN_MS`, close the readers; the run's cleanup releases `setPreventSleep` and the tray text), `backend.close()`. `before-quit` defers the quit while a crawl is active; SIGINT and SIGTERM run the same steps, then `app.exit(0)`.
- A dialog or `await` in a main handler can outlive the window: check `getWindow()` afterwards (`crawl:export-csv`, `data:import`).

## Stored data

All in Electron's `userData` folder (Settings > Data > Show data folder). File names of the store match `^[a-z0-9-]+\.json$`; writes are atomic (temp then rename).

| Data | Where |
| --- | --- |
| settings | `settings.json` `{version, values}`, or the `settings` table of `yelling-toad.db` under SQLite |
| crawl list | `crawls.json` `{version, items}`, or the `crawls` table of `yelling-toad.db` (with `-wal`, `-shm`) |
| crawl results | `crawls/<crawlId>.db` (+ `-wal`, `-shm`), one per crawl, folder created mode 0700 |
| window | `window-state.json` `{bounds, maximized}` |
| log | `logs/main.log`, moved to `main.old.log` at 1 MB |
| app lock | `app.lock`, JSON `{pid, owner: "app", crawlId: null, at}`, held for the app's whole run (mode 0600) |
| crawl lock | `crawl.lock`, JSON `{pid, owner: "app" or "cli", crawlId, at}`, held while a crawl runs (mode 0600) |

- **The `crawls` record** (`name` 1..120, `startUrl`, `mode`, `status`, `urlCount`, `issueCount`, `startedAt`, `finishedAt`) is a cache for the Crawls screen; the crawl file's `meta` table (`start_url`, `mode`, `config`, `status`, `started_at`, `finished_at`, `elapsed_ms`, `epoch`) is the truth. A record without a valid name, mode or status is dropped by `heal()`.
- **A crawl file** has tables `meta`, `urls` (one row per URL with every column the grid shows; `state` 0 queued, 1 fetching, 2 done, 3 skipped), `links` (`from_id`, `to_id`, `type` per `LINK_TYPE`, anchor, alt, nofollow, pos; one row per target and type per page), `responses` (headers as JSON) and `issues` (`issue`, `url_id`, `detail`). WAL mode, `synchronous = NORMAL`; the worker writes, main reads. `PRAGMA user_version` tracks `CRAWL_MIGRATIONS`.
- **A damaged crawl file** (SQLite errors 11 or 26 on open) is never moved aside: the worker fails with "This crawl's data is damaged" and the reader throws the same; no `quick_check` runs on crawl files. **A newer crawl file** (`user_version` above the code's) fails the worker ("saved by a newer version") and the reader refuses it; the file is untouched. A record whose file is missing reads "This crawl's data is missing".
- **The app store** behaves as in the template: a damaged JSON file is moved to `<name>.json.unreadable-<timestamp>`; a newer one is read-only; a damaged `yelling-toad.db` is moved aside; the first SQLite open imports the JSON files once. Migration 001 still creates the template's `notes`, `tasks` and `snippets` tables (a shipped migration is never edited).
- **The CLI and the data folder.** It reads `settings.json` and never writes it; it reads and writes `crawls.json` only (`cli/records.ts`), so with the app's SQLite store its list is not visible to it. Lock files whose pid is gone are stale and ignored (`dataLock.ts`). Its default folder is the app's (`cli/dataDir.ts`): `--data-dir`, then `YELLING_TOAD_DATA_DIR`, then the platform's `userData` folder.
- **Export/import** (`store/bundle.ts`): `{format: "yelling-toad", version: 1, exportedAt, settings, collections}` with settings only (crawls excluded). **Reset** deletes every crawl file, every record and the settings.

## Verifying without a person

`scripts/capture.mjs` runs the built app in a nested X display (Xephyr, display `:77`, screen `APP_CAPTURE_SCREEN` default 1680x1000; Xvfb when Xephyr is missing, with `APP_CAPTURE_XVFB=1`, or when `CI` is set), so windows never open on your desktop. One capture at a time (a lock). Build first: `pnpm exec vite build --configLoader runner && pnpm build:electron`.

```bash
node scripts/capture.mjs --out shot.png --empty --fixture-site --crawl '{{SITE}}/' --delay 4000
node scripts/capture.mjs --out js.png --empty --fixture-site --crawl /js-page --crawl-mode rendered --delay 4000
node scripts/capture.mjs --out set.png --seed --link yelling-toad://settings --eval 'document.title'
node scripts/capture.mjs --stop        # shut the nested display down
```

- `--fixture-site` starts the local test site for the capture and replaces `{{SITE}}` (`http://127.0.0.1:<port>`) in `--link`, `--eval` and `--crawl`. `--crawl <addr>` starts a crawl through the page (`crawl:start`), waits until `crawl:active` is null or 30 s pass, and screenshots the crawler showing it; a path such as `/about` is joined to the fixture site. Without `--link` it opens `yelling-toad://open/crawler` first. `--crawl-mode raw|rendered` (default raw).
- Profiles: `--seed` (default) writes only `settings.json` (dark mode, crawl settings at their defaults; `--seed-light` for light); there are no seeded crawls. `--empty` writes nothing; `--profile <dir>` uses your directory. Other flags: `--link`, `--eval` (awaited, logged as `[eval]`), `--keys` (one second after load), `--size`, `--delay`. Check the PNG; the compositor may not honour `--size`.
- **Fixture site** (`scripts/lib/fixtureSite.mjs`, routes and expected issues in its header; page bodies in `fixturePages.mjs`): `startFixtureSite({slowMs, bigBytes})` gives `{url, external, close, hits}`; `external` is the same server as `http://localhost:<port>`, which the crawler treats as another site. Worth knowing: `/` links to everything; `/about` + `/about-copy` (duplicates), `/r301`, `/chain1`, `/loopA`, `/gone` 404, `/err` 500, `/slow`, `/big`, `/noindex`, `/xrobots`, `/canon-other`, `/img-noalt` + `/big.png`, `/assets` (a stylesheet `/style.css`, a script `/app.js`, links to `/doc.pdf`, `/clip.mp4`, `/font.woff2`, `/files.zip`), `/latin1`, `/base-href`, `/links`, `/private/x` (blocked by `/robots.txt`), `/js-page` (injects `/js-only` after 300 ms, found only when rendered), `/hostile` (alert, print, `window.open`, `beforeunload`, geolocation, `file://` link), external `/ext-ok`, `/ext-404`, `/head-405`.
- **e2e** (`pnpm test:e2e`, same display and seed helpers; `e2e/app.ts` passes `APP_STORE_BACKEND` and `APP_WINDOW_BOUNDS=1280x800`, starts the fixture site, and `stubDialogs` replaces the save and open dialogs): `smoke` (both backends: opens on Home, All crawls, New crawl; Home shows recents and App news), `crawl` (full raw crawl, issue filter, detail, CSV), `pause` (pause, relaunch, resume gives the same Internal count), `rendered` (raw misses `/js-only`, rendered finds it), `persistence` (both backends: relaunch, reopen, rename, delete), `transfer` (both backends: export, reset, import leave crawls out).
- Direct runs: `APP_CAPTURE=<png>`, `APP_CAPTURE_DELAY`, `APP_CAPTURE_SIZE`, `APP_CAPTURE_KEYS`, `APP_CAPTURE_EVAL`, `APP_WINDOW_BOUNDS`, `APP_LOG_LEVEL`, `APP_STORE_BACKEND` (dev only); always pass `--user-data-dir` (and `--no-sandbox` on Linux in dev): `pnpm exec electron --no-sandbox --user-data-dir=$S . yelling-toad://open/crawler`. Keys are Electron key codes; shortcuts are ignored while a text field has focus. The capture ends with `app.exit(0)`.
- **CLI checks** (after `pnpm build:electron`): `e2e/cli.spec.ts` (a rendered crawl through `cli.js`, and the raw one that misses the script-built link), `e2e/renderHost.spec.ts` (the render host's protocol and a hostile page), `e2e/shared.spec.ts` (a live CLI crawl: the app refuses its crawl actions, its list follows the crawl, and `app.lock` is held while the app runs). By hand: `node dist-electron/cli.js crawl <address> --data-dir <tmp>` against a `startFixtureSite()` from `scripts/lib/fixtureSite.mjs`; use a throwaway `--data-dir`, never the app's folder.

## Adding a crawl check, column or view

Each list is an `as const` table whose ids key exhaustive `Record`s elsewhere, so the typecheck names what is missing.

- **A live check** (decided per URL while crawling): an entry in `ISSUE_LIST` in `shared/crawl/issues.ts` with `phase: "live"` (severity, group, label, help, `view`, `scope`); its predicate in `LIVE_RULES` in `electron/engine/issueRules.ts` (on `UrlFacts`; if it needs a new fact, add it to `UrlFacts` in `shared/crawl/facts.ts` and fill it in `urlFacts.ts`); a test in `tests/engine/issueRules.test.ts`; a fixture route that triggers it (`scripts/lib/fixturePages.mjs`, the table in `fixtureSite.mjs`) and the expectation in `tests/engine/engine.test.ts`.
- **A post check** (needs the whole crawl): an entry with `phase: "post"`; its `INSERT INTO issues` statement in `POST_RULES` in `electron/engine/analysisSql.ts` (`?1` is the issue id; splice only constants; reach `links` through `links_to`); a test in `tests/engine/analysis.test.ts`. Rows must be rebuildable: analysis deletes and reinserts.
- **A column:** an entry in `COLUMNS` in `shared/crawl/columns.ts`; its expression in `COLUMN_SQL` in `electron/features/crawl/viewSql.ts` (and `NOT_NULL_COLUMNS` if the column is NOT NULL); a new `urls` column needs a migration appended to `CRAWL_MIGRATIONS` (`ALTER TABLE`, never edit version 1), a write in `crawlStoreSql.ts` (`SAVE_COLS`, `urlValues`) and, if the detail pane shows it, `crawlDetail.ts` and `detailModel.ts`; an enum column needs its words in `shared/crawl/labels.ts`. Add it to a view's `columns` to show it.
- **A view:** an id in `VIEW_IDS` and an entry in `VIEWS` (`shared/crawl/views.ts`: label, declarative `base`, columns with the address first, default sort, predicates with `all` first); a new predicate needs `PREDICATES` and `PREDICATE_SQL`; point issues at it with their `view`. Overview counts, tabs, filters and CSV follow from the table. `tests/crawl/contracts.test.ts` and `viewSql.test.ts` check the wiring.

## Adding an app

`docs/guides/add-an-app.md`: a folder `renderer/apps/<id>/` with `index.ts` (an `AppDefinition`: `id`, `name`, `icon`, `summary`, lazy `component`, optional `commands`), a default-exported component, CSS prefixed with the id, a pure model with a test; an icon path in `components/common/Icon.tsx`; one entry in `BASE_APPS` and the expected list in `tests/registry.test.ts`. A new common component needs a styleguide sheet. Saved records need a collection (spec, `TableDef`, migration, `IMPORT_ORDER`); main work needs channels (`docs/guides/add-an-ipc-channel.md`).

## Known gaps

Never exercised by a person (tests and capture runs against the local fixture site cover the logic and the screens, not these): essentially all interactive use; a crawl of a real site at scale; CSV through the real save dialog (the e2e test stubs it); the tray text while crawling and the "Crawl finished" notification and its click; close to tray during a crawl; keyboard-only use of the grid, tabs and Issues panel; the installed `.deb` and its deep links; the command line tool in a real terminal (the progress bar, colours, the delete prompt, Ctrl+C during a real crawl); Windows and macOS builds (configured only).

Measured or known limits:

- Rendered mode is slow: on the fixture site about 18 times slower than raw (43 URLs in 32.2 s against 42 in 1.8 s), with two windows and the 2 s settle delay. It never scrolls or clicks, so content loaded on scroll or interaction is missed. Service workers and storage are cleared between crawls, not between pages. It uses at most two windows whatever the concurrency.
- Every `crawl:rows` page runs its sorted `OFFSET` query and a `COUNT(*)` on main's thread, and `crawl:overview` scans every view; on very large crawls this is slow and can stall the window. Search is a `LIKE '%term%'` scan. Spike S4 (250,000 URLs) was not run as a benchmark.
- Inlinks are counted only by the end-of-crawl analysis: they read 0 while crawling and in a paused crawl, and post issues appear only after analysis.
- Raw mode uses Node's `fetch`: no proxy support (system or configured), no HTTP/2, no option to accept invalid TLS certificates. No cookies, login or custom headers.
- robots.txt: a 5xx, timeout or network error is retried, 3 tries 5 s apart (that host's URLs wait), then everything is allowed and one warning logged. 4xx means allow all. Redirects are followed up to 5 hops. Sitemap lines are parsed but not used.
- `maxUrls` counts internal URLs fetched, not discovered URLs; external checks and robots requests are not counted.
- The data export does not include crawl files or the crawl list.
- A SIGTERM to the app has been seen to end in a segfault after the shutdown work had run (under investigation).
- Not hardened: the packaged app still accepts Chromium switches such as `--remote-debugging-port`; turn them off with Electron fuses before shipping.
- Command line tool: the CLI cannot see the list of a SQLite-store app. Its totals count every URL found, including files recorded but not fetched (images, CSS, JavaScript and the like). Its `--pdfs --images --css --js --videos --fonts` flags can only switch a type on (as `--subdomains`); `--extensions ""` clears a list from settings.json.
- Fetch types: Videos and Fonts cover only files reached by a link, iframe or redirect (the extractor does not read `<video>`, `<source>`, font preloads or CSS `url()`). A file whose address has no telling extension is still fetched once. With a type off there is no large-image check and no broken, slow or redirect checks for those files (a broken link to an unfetched PDF is not reported). Unfetched files count in "crawled" totals and show in Response codes with a blank status. The top bar's boxes show the saved settings, not those of the crawl on screen.
- Update check: no release tag (`vX.Y.Z`) exists yet, so "Get it" and the 0.1.0 release notes link go to a 404 until a release is published. The check has never been run against the real GitHub API; only its pure parts are tested (`tests/main/updateCheckCore.test.ts`).
- `website/` is still the template's product site (copy, download page, installer, deploy settings) and is untouched. Icons are generated placeholders. Not built: auto-update (only the check and the release link exist), multiple windows, translations, code signing (`docs/guides/not-built.md`); the later phases in `docs/PRD.md`.

## Commits

Small, descriptive checkpoints: imperative subject line, optionally prefixed with the area (`Engine:`, `Crawl:`, `Crawler:`, `Crawls:`, `Main:`, `Store:`, `Shell:`, `Settings:`, `Theme:`, `Tests:`, `Docs:`), body listing what changed and why. One workstream per commit, and each commit should pass `pnpm typecheck && pnpm test` on its own.
