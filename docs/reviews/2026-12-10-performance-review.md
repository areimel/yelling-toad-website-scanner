# Performance and memory review, 2026-12-10

Branch `perf/review-2026-12-10` (worktree `../yelling-toad-perf`), based on `feat/home-page-content` at 6fb0f6f.
I checked every finding below against the code. A finding marked "reproduced" or "measured" was also run.

## Summary

No classic memory leaks. Every listener, timer, window, worker, child process, power-save blocker and SQLite connection is
released on every path traced: stop, fail, ready timeout, kill, quit, window close, SIGINT/SIGTERM, EPIPE, and React unmount.
A 30,000-URL crawl held a steady ~290 MB RSS from 6k to 28k URLs.

The real problems:

1. **A crawl hangs for good when it reaches its URL limit** with more than 64 internal URLs still queued. This is a bug, reproduced.
2. **The main thread spends most of its time on grid counts during a crawl** once a crawl has tens of thousands of URLs.
3. **The crawler page renders far more than it needs to on every progress tick.**
4. **The worker's SQLite uses the default 2 MB page cache.** A bigger cache makes crawls about 30% faster.

## Measurements

Generated site, 30,000 pages, 25 links and 5 images per page. The CLI used `--concurrency 10`, raw mode, and the built
`cli.js`, sampled with `/usr/bin/time -v` and `/proc/<pid>/status`.

| Run | Wall | User | Sys | Peak RSS | Disk written |
|---|---|---|---|---|---|
| As is (2 MB page cache) | 71.3 s | 45.6 s | 24.5 s | 290 MB | 3.9 GB |
| Worker `cache_size` 16 MB | 56.7 s | 40.9 s | 15.1 s | 326 MB | 3.8 GB |
| Worker `cache_size` 64 MB | 46.9 s | 34.7 s | 13.1 s | 399 MB | 3.7 GB |

The result was 30,501 URLs and 985,353 links, in an 82 MB crawl file. RSS was flat across the crawl: 288 MB at 12k URLs, 292 MB at 28k.

Main-thread read costs on that file (the real query code, warm):

| Call | 30k URLs (measured here) | 250k URLs (synthetic, measured by reviewer) |
|---|---|---|
| `crawl:overview` | **265 ms** (of which ~200 ms is the 9 per-view issue joins) | ~1,250 ms |
| `crawl:rows` offset 0 | 8 ms | 83 ms |
| `crawl:rows` offset 20k, sort title | 147 ms | 1,317 ms (offset 125k) |
| `crawl:rows` search | 28 ms | 229 ms |

While a crawl runs, the page asks for the overview once a second and refetches the visible row pages once a second.

## Findings

### H1. Engine: the crawl never ends after `maxUrls` is reached (high, a bug)

- **Where:** `electron/engine/engine.ts:157-198` (`refill`, `skipOverCap`, `pump`).
- **What happens:**
  1. Once the cap is reached, `refill()` takes at most 64 queued rows.
  2. `skipOverCap()` marks each internal row skipped, which empties `buffer`.
  3. `sched.pick([])` returns `null`, so the loop breaks.
  4. The finish check needs `queuedCount() === 0`, so nothing runs `pump` again. The crawl stays `running` forever.
- **Reproduced:**
  - In process: a page with 200 links and `maxUrls: 1` stops at 136 queued, 1 done, 64 skipped.
  - With the CLI: `--max-urls 50` on the generated site stopped at 188 queued, 50 done, 542 skipped. It stayed `running` until it was killed.
  - The existing test passes only because the fixture site has fewer than 64 URLs.
- **Fix:** when the cap is reached, mark every remaining queued internal URL skipped in one statement (`UPDATE urls SET state = 3 ... WHERE state = 0 AND internal = 1`) and update the counters. External checks go on, as documented. Add an engine test with more than 64 queued URLs.
- **Risk:** low.

### H2. Main: grid counts block the main thread during a crawl (high on large crawls)

- **Where:** `electron/features/crawl/crawlQuery.ts:116-153` (`queryOverview`), called synchronously from `electron/ipc/crawl.ts`. The page asks for it once a second (`renderer/apps/crawler/useOverview.ts`).
- **What happens:**
  - At 30k URLs each call blocks main for ~265 ms, which is a quarter of every second.
  - At 250k URLs a call takes longer than the one-second interval, so main is busy most of the time. IPC, menu and progress pushes queue behind it, and the window stutters.
  - Most of the cost is the 9 per-view `issues JOIN urls ... GROUP BY issue` statements, each joining every URL of its view.
- **Fix, in two parts:**
  - (a) Replace the 9 joins with one pass over `issues`: `SELECT i.issue, SUM(<view 1 base>), SUM(<view 2 base>), ... FROM issues i JOIN urls u ON u.id = i.url_id GROUP BY i.issue`. It gives the same numbers from the same constants, so the expected saving is ~200 of the 265 ms. `tests/crawl/` compares the output before and after.
  - (b) In main, cache the overview per crawl and space the calls by how long the last one took: at most once per max(1 s, 5 × last duration), with the cached value served in between. A status change still forces a fresh read. That way a huge crawl's window stays responsive.
- **Not proposed now:**
  - Keyset paging for deep `OFFSET`s: it changes the `crawl:rows` contract.
  - Moving reads to a worker thread: a bigger redesign.
  - Both are noted for later.
- **Risk:** low for (a), medium-low for (b).

### M1. Renderer: every visible grid row re-renders on every tick (medium)

- **Where:** `renderer/apps/crawler/CrawlerApp.tsx:118-127`. `openUrl` and `select` are new functions on every `Workspace` render. They reach the memoised `GridRow` (`components/common/DataGrid.tsx:58,233`) and defeat its `memo`.
- **When:** every progress tick (up to 4 a second), every row page or overview answer, and every pointermove while dragging a divider. Each time, about 40 rows × N cells re-render and `formatCell` runs for each.
- **Fix:** make both callbacks stable with `useCallback`, and read `rows.idAt` through `useLatest`, which already exists. The other `GridRow` props are already stable.
- **Risk:** low.

### M2. Renderer: each tick renders the shell and the whole crawler twice (medium)

- **Where:** `CrawlerApp.tsx:58` calls `useTitleInfo({count})`, and the count changes almost every tick. That makes `setTitleInfo` state change in `AppShell` (`renderer/shell/AppShell.tsx:36`), which re-renders the shell. The shell builds a new `<Sheet />` element, so the crawler renders a second time.
- **Fix:** memoise the sheet element in `AppShell` on `[route.view, app?.id]` so a title-info change re-renders only the shell chrome. A further option is to move `titleInfo` into the title block component.
- **Risk:** low.

### M3. Engine: the worker's SQLite page cache is 2 MB (medium)

- **Where:** `electron/store/sql/dbCore.ts:9`. No `cache_size` is set, so the worker gets the 2 MB default, and the random inserts into `links_to` and the url indexes keep missing the cache.
- **Measured:** wall time went from 71 s to 57 s with 16 MB, or 47 s with 64 MB. Peak RSS went up by about 35 MB and 108 MB respectively.
- **Fix:** set `PRAGMA cache_size = -32768` (32 MB) on the crawl worker's connection only. That is the middle of the trade-off; the app store and the readers stay unchanged. The worker heap cap (2 GB) is untouched.
- **Risk:** low.

### M4. Engine: the `held` set grows without limit and can drift from the database (medium)

- **Where:** `engine.ts:61,115` and `pagePipeline.ts:209-226`.
- **What happens:** every link target that isn't fetched goes into the set: external links when external checks are off, and images, CSS, JS, PDFs and so on when their type is off.
  - **Size:** 2M ids is about 40 MB of heap, and more while the set resizes.
  - **Drift:** `store.guarded()` rolls back the database but not the set. A revive or skip that gets rolled back leaves the set out of step, so that URL can never be revived.
  - **Duplicate data:** the set equals `state = 3 AND index_reason IS NULL`, which the database already holds.
- **Fix:** drop the set. Have `enqueue` return the row's `state` and `index_reason` (with `RETURNING`), and revive when a wanted target finds a held row. Resume needs no reload. This adds no statements.
- **Risk:** medium-low. It touches the core link rules, but the engine tests cover revive and resume.

### L1. Crawl files: WAL size and leftovers (low)

- No `journal_size_limit` is set. The worker never checkpoints with TRUNCATE at the end. A `-wal` (MBs) is left behind when the app's reader still has the file open as the worker closes.
- **Fix:**
  - The worker runs `PRAGMA wal_checkpoint(TRUNCATE)` before closing the file.
  - Set `PRAGMA journal_size_limit = 67108864` on the worker's connection.

### L2. Main: the tray menu is rebuilt every second during a crawl (low)

- **Where:** `electron/features/tray.ts:14-25`. Each status text change runs `Menu.buildFromTemplate` + `setContextMenu`. On Linux that re-exports the menu over D-Bus each second, and Electron has had leak reports for this pattern. Not measured.
- **Fix:** the tooltip (and the macOS title) gets the live counts. The menu shows a fixed word ("Crawl running" or "Analysing") and is rebuilt only when that word changes.

### L3. Renderer: `LinksTable` defeats its grid's memo too (low)

- **Where:** `renderer/apps/crawler/LinksTable.tsx:23,34`. `linkColumns(use)` and `renderCell` are new on every render.
- **Fix:** memoise the columns on `use`, and move `renderCell` to module scope.

### L4. Engine: the scheduler's per-host map is never pruned (low)

- **Where:** `electron/engine/scheduler.ts:24`. With external checks on, there is one entry per external host for the whole crawl, about 15 MB per 100k hosts.
- **Fix:** delete a host's entry when it is idle and its delay has passed.

### L5. CLI: render host output is not capped (low)

- **Where:** `cli/crawlRunner.ts:130`. Every Chromium stdout and stderr line becomes a log event, an NDJSON event in JSON mode. Worker lines are capped at 200; these are not.
- **Fix:** the same cap of 200.

### Found, not recommended now

| Item | Why it can wait |
|---|---|
| Each link target's URL is parsed ~5 times (`classifyTarget` twice, `hostKey`, `hostOf`); `sched.pick` parses every buffered URL per pump | CPU only, microseconds; worth doing with M4 if it is cheap, but no measured gain |
| `cliLockWatchCore` re-reads and reparses `crawls.json` every 2 s while the CLI crawls | Tens of ms only at the 10,000-crawl maximum |
| Robots rules matched linearly (up to 20,000 rules) | Only for huge robots.txt files; safe, no regex |
| Crawls list re-renders every row each minute (`useNow`), not virtualised | Real lists are small |
| Toast timer ids are not kept | `AppShell` never unmounts, so this is not a leak |
| Keyset paging, a read worker, live-maintained counts | Contract or architecture changes; follow-ups after H2 |

## Checked and fine

- **Main process:**
  - `crawlSession` cleanup removes all worker listeners and clears the shared timer: ready timeout, kill, and exit after terminate.
  - On every crawl end path, the throttle, power save, tray text, `crawl.lock` and render pool are released.
  - `renderPool` timers are cleared on every path, and windows are destroyed on crash, hang, failed reset and the 50-render recycle.
  - Main window listeners are removed on `closed`.
  - `notifications` empties its live set.
  - `crawlReader` LRU (2) closes evicted connections.
  - CSV export closes its connection and removes its temp file on failure.
  - Logs rotate at 1 MB.
  - Delete and reset remove `.db`, `-wal` and `-shm`.
  - The update check makes one fetch with a timeout.
- **CLI:** the render host's timers are cleared, with SIGKILL as a fallback. Profiles are removed on all paths, signal handlers are removed in `finally`, the lock is released in `finally`, and EPIPE releases waiters. The 30k crawl process exited on its own.
- **Engine:**
  - Fetch bodies are cancelled or read on every path, with one timer per request cleared in `finally`.
  - Abort listeners use `once` and are removed.
  - Pending renders are bounded by concurrency, and the robots cache holds one entry per internal origin.
  - No long-lived page strings are kept.
  - Prepared statements are cached.
  - Every hot statement uses an index (EXPLAIN QUERY PLAN checked), nothing is O(n²), and analysis of 100k pages / 6M links takes ~3 s.
- **Renderer:**
  - Every effect that subscribes cleans up: `useAppEvent`, `useShortcuts`, `useDismiss`, `useTheme`, `DataGrid` ResizeObserver and rAF, `SplitPane` (pointer capture), Popover, GridToolbar debounce, `useNow`, `usePagedRows`.
  - The page cache is bounded at 20 pages.
  - Stale answers are dropped in `useOverview`, `useUrlDetail`, `useCrawlProgress` and `useCollection`.
  - Only visible rows plus 8 overscan rows are mounted.
  - No module-level cache grows across crawls.

## Recommended fixes (for your approval)

| # | Fix | Commit area |
|---|---|---|
| H1 | Skip all queued internal URLs once the cap is reached; regression test with >64 queued | `Engine:` |
| H2a | One-pass issue counts in `queryOverview`; same-output test | `Crawl:` |
| H2b | Overview cached in main and spaced by its own cost | `Crawl:` |
| M1 + L3 | Stable grid callbacks in `CrawlerApp`, memoised `LinksTable` columns | `Crawler:` |
| M2 | Memoised sheet element in `AppShell` | `Shell:` |
| M3 + L1 | Worker connection: `cache_size` 32 MB, `journal_size_limit`, checkpoint TRUNCATE at close | `Engine:` |
| M4 | Replace the `held` set with the row's own state | `Engine:` |
| L2 | Tray menu rebuilt only when the status word changes | `Main:` |
| L4 | Prune idle scheduler hosts | `Engine:` |
| L5 | Cap render host log lines in the CLI | `CLI:` (prefix not in CLAUDE.md's list; or `Crawl:`) |

After the fixes I'll run the 30k measurement again (wall time, RSS, overview time) and the `--max-urls` CLI check, with
`pnpm typecheck && pnpm test` before each commit and `pnpm build` before the merge. CLAUDE.md's "Known gaps" and the
CHANGELOG will need a line or two, but your main checkout has uncommitted edits to both, so I'll leave those two
files alone and give you the text to add instead, unless you'd rather I commit them.

## Results after the fixes

Same 30,000-page generated site, same CLI command, on the built branch:

| | Before | After |
|---|---|---|
| Wall time | 71.3 s | 46.5 s |
| User / sys CPU | 45.6 s / 24.5 s | 33.7 s / 12.7 s |
| Peak RSS | 290 MB | 347 MB (the 32 MB worker page cache, as expected) |
| URLs, warnings, notices | 30,501 / 504 / 60,105 | identical |
| `-wal` left after the crawl | 0 bytes (no reader open) | 0 bytes; also 0 with a reader open (new worker test) |
| `crawl:overview` on the result | 280 ms | 76 ms, and spaced by its cost while a crawl runs |
| `--max-urls 50` on a 5,000-page site | hung at 188 queued | `done` in under a second, 50 fetched, 730 skipped |

Gates: `pnpm typecheck`, `pnpm test` (123 files, 1,938 tests), `pnpm build` and `pnpm test:e2e` (27 passed) all pass.
