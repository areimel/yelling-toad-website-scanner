# Yelling Toad Website Scanner: design

Date: 2026-12-09. Status: approved by Alec (plan review) for scope; the "how" was left to the builder. Built as version 0.1.0: see "As built" at the end, and the code overrides this document. Items marked **(call)** were decided by the builder, not by Alec, and are collected at the end. Product requirements: `docs/PRD.md`.

## Intent

Turn this copy of the Electron app template into Yelling Toad, a free, open-source desktop SEO site crawler in the same category as Screaming Frog SEO Spider, with no URL cap and no locked features. A crawler starts at one URL, follows internal links, and records status, redirects, titles, descriptions, headings, canonicals, directives, links and images for every URL, then reports the problems it found.

Why a desktop app: crawl data is large and often confidential, staging sites sit on private networks, and a local tool needs no account. Why on the template: its security model, typed IPC, settings, themes, menu and test harness are already built and match the owner's habits.

The first session builds phases P0 to P5 of the PRD to a usable demo: crawl from a start URL into a live table, an issues overview, per-URL detail, external link checks, saved crawls, CSV export, and both raw and JavaScript-rendered modes.

## Goals

- Crawl a site of hundreds of thousands of URLs without the window stalling and without holding the results in memory.
- One table each for columns, views and issues, so adding a column or an issue check is a one-place change the compiler checks.
- Every crawl is one file the user owns, can reopen offline, and can resume after a pause, quit or crash.
- Keep the template's security model, with one documented exception (`crawl:start` takes a URL).
- Keep the template's code rules: files under about 300 lines, pure tested logic, tokens only.

## Non-goals

The later phases in the PRD (list mode, sitemaps, custom extraction, structured data, hreflang, near-duplicates, SERP checks, crawl comparison, visualisations, configuration profiles, scheduling and CLI, integrations, accessibility and spelling checks, reports, Windows and macOS builds). Also: a column chooser, saved filters, persisted pane sizes, cookies and login, proxies, HTTP/2 in raw mode, several crawls at once, crawl files in the data export bundle.

## Anti-goals

- Artificial limits of any kind.
- Telemetry, accounts, or any network traffic besides the crawl requests.
- A plugin system or a rules DSL. Issue checks are plain TypeScript functions and SQL statements listed in one table.
- Loosening the page's sandbox or CSP to make the UI easier. The page never touches the network.
- Rendering crawled HTML in the app's own page.

## Constraints (from the template)

- The renderer is sandboxed and untrusted; IPC is declared once in `shared/ipc/` and every argument is validated in main with `v.*`.
- `shared/` imports neither `electron` nor React; `electron/` never imports from `renderer/`.
- Files under about 300 lines; branching logic in pure modules (`*Model.ts`, `*Core.ts`) with vitest tests; main files that import `electron` keep their pure part in a sibling.
- Colours only from tokens; no raw hex outside `renderer/theme/`; new themes pass `pnpm theme:check`.
- Common components first; every common component has a styleguide sheet (`tests/styleguideCoverage.test.ts`).
- Channel names match `^[a-z]+:[a-z]+(-[a-z]+)*$`.
- Concurrency rules: superseded requests are ignored silently; only the latest request sets state in the page; whatever is superseded is killed or cleared from the real shutdown path in `main.ts`.
- `pnpm typecheck && pnpm test` pass on every commit.

## Decisions taken with the owner

| Topic | Decision |
| --- | --- |
| Demo scope | Crawl into a live table, Issues overview, per-URL detail (inlinks, outlinks, images, headers), external link checks, saved crawls, CSV export |
| Fetch modes | Both raw HTML and JavaScript-rendered in the demo |
| Template demos | All eight removed; shared plumbing and the dev-only styleguide kept |
| Engine | Written from scratch; no port of the owner's older terminal scanners |

## Approaches

| Question | Picked | Rejected, and why |
| --- | --- | --- |
| Where the engine runs | A Node `worker_thread` (second esbuild entry) that fetches, parses and writes | Main thread: HTML parsing and synchronous SQLite would stall the window. `utilityProcess`: kept as the fallback behind a two-method port adapter |
| Where crawl data lives | One SQLite file per crawl, `userData/crawls/<id>.db`; the list of crawls is one generic collection `crawls` | The generic collection store: holds whole lists in memory and is capped. One shared database: slow deletes, the file never shrinks, and it needs the store's private handle |
| How the grid gets rows | Paged `crawl:rows` queries built from allowlisted ids; a virtualized grid | Pushing all rows to the page: does not scale past a few thousand URLs |
| JavaScript rendering | Raw fetch first for status, headers and redirects; then a hidden, locked-down `BrowserWindow` pool renders internal 2xx HTML and returns the DOM to the same parser | Reading status and headers from the hidden window: a second code path for the same facts |
| Shell | Two registry apps: `crawls` (saved crawls, the start screen) and `crawler` (the workspace, crawl id as `recordId`) | Replacing the Home route: a Home screen gets no commands, palette entries or menu context |
| HTML parsing | `htmlparser2` SAX stream into a `PageFacts` object | A DOM (jsdom, linkedom): several times the memory and time per page for facts a SAX pass collects |

## Process model

| Process | Code | Does | Never does |
| --- | --- | --- | --- |
| Main | `electron/main.ts`, `electron/features/crawl/`, `electron/ipc/crawl.ts` | Starts and stops the worker; owns the `crawls` record; reads crawl files through a read-only connection; serves `crawl:*` IPC; renders pages for the worker; tray status and the "crawl finished" notification; CSV export | Write to a crawl file; parse HTML |
| Crawl worker | `electron/engine/` bundled as `dist-electron/crawlWorker.js` | Frontier, robots.txt, raw fetch, extraction, indexability, live issue rules, batched writes, post-crawl analysis | Import `electron`; talk to the page |
| Render windows | `renderPool.ts`, `renderSession.ts`, `renderCore.ts` in main | Load one internal HTML page each, wait, return the serialised DOM | Run with a preload, share a session with the app, show on screen |
| Page | `renderer/apps/crawls/`, `renderer/apps/crawler/`, `renderer/settings/CrawlSection.tsx` | Show crawls, the grid, issues and detail; send commands | Use the network (`connect-src 'none'`); see a file path; render crawled HTML |

`worker.ts` talks through a port adapter with two methods, `post(msg)` and `onMessage(fn)`, built on `parentPort ?? process.parentPort`. If `worker_threads` misbehaves under Electron (spike S1), switching to `utilityProcess` changes this one file and the spawn call in `crawlManager.ts`.

Build: `scripts/build-electron.mjs` gains a second entry for `crawlWorker.js` and fails the build if that bundle imports `electron`. The packaged app lists `crawlWorker.js` in `asarUnpack` in `electron-builder.yml`.

One crawl runs at a time. `crawl:start` and `crawl:resume` fail with "A crawl is already running. Pause or stop it first." while a worker is alive. **(call: wording)**

## Data model

### The `crawls` collection

`shared/collections/crawls.ts` is a `CollectionSpec` (generic store, `max` 10000). It replaces the template's notes, tasks and snippets collections. The record id (16 hex) is the crawl id. The record is a display cache for the Crawls screen; the crawl file's `meta` table is the source of truth for the start URL, mode and config.

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string, at most 120 | Defaults to the start URL's host **(call)**; renamed through the existing `data:update` |
| `startUrl` | string, at most 2048 | As normalised by `parseStartUrl` |
| `mode` | `"raw" \| "rendered"` | `CrawlMode` |
| `status` | `CrawlStatus` | `running`, `analysing`, `paused`, `done`, `stopped`, `failed`, `interrupted` |
| `urlCount` | int | Crawled URLs, updated on status changes and when the crawl ends |
| `issueCount` | int | Rows in `issues`, same timing |
| `startedAt` | int (ms) | |
| `finishedAt` | int (ms) or null | Set on `done`, `stopped`, `failed` |

On startup, records with status `running` or `analysing` become `interrupted`. A crawl with status `paused` or `interrupted` can be resumed. A crawl in `stopped`, `done` or `failed` cannot **(call)**.

Under the SQLite backend the collection needs a `TableDef` in `electron/store/sql/tables/`, a migration and an `IMPORT_ORDER` entry, as for any collection. `STORE_BACKEND` stays `json`. **(call)**

### Crawl files

Path: `userData/crawls/<crawlId>.db`, node:sqlite `DatabaseSync`, WAL mode. `crawlFiles.ts` (with pure `crawlFilesCore.ts`) builds the path from a record id only (`^[0-9a-f]{16}$`), creates the folder, and deletes a crawl's `.db`, `-wal` and `-shm` files. The worker is the only writer. Main opens a second connection (`crawlReader.ts`) with `PRAGMA query_only=ON; busy_timeout=2000` only after the worker posts `ready`, and for finished crawls on demand.

`electron/store/sql/dbOpen.ts` gains a parameterised `openDatabase(path, {migrations, quickCheck, onDamage})`; the existing `openStore` keeps its behaviour. `dbCore.ts`'s `configure`, `transaction` and `migrate` are reused. A crawl file that fails to open or fails `quick_check` is reported as damaged on open and is not moved aside **(call: crawl files are evidence the user may want; the crawl is shown as failed with "This crawl file is damaged")**.

Schema, `CRAWL_MIGRATIONS[0]` in `electron/engine/schema.ts`, tracked by `PRAGMA user_version`:

```sql
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);  -- start_url, mode, config(json), status, started_at, finished_at
CREATE TABLE urls (
  id INTEGER PRIMARY KEY, url TEXT NOT NULL UNIQUE, host TEXT NOT NULL,
  internal INTEGER NOT NULL, state INTEGER NOT NULL DEFAULT 0,      -- 0 queued 1 fetching 2 done 3 blocked/skipped
  depth INTEGER, found_from INTEGER, status INTEGER, status_text TEXT, error TEXT,
  content_type TEXT, kind TEXT,                                     -- html css js image pdf other
  size INTEGER, response_ms INTEGER, redirect_url TEXT, redirect_to INTEGER,
  title TEXT, title_len INTEGER, title_count INTEGER, meta_desc TEXT, desc_len INTEGER, desc_count INTEGER,
  h1 TEXT, h1_len INTEGER, h1_count INTEGER, h2 TEXT, h2_count INTEGER,
  canonical TEXT, canonical_count INTEGER, meta_robots TEXT, x_robots TEXT,
  indexable INTEGER, index_reason TEXT, word_count INTEGER, lang TEXT,
  inlinks INTEGER NOT NULL DEFAULT 0, outlinks INTEGER NOT NULL DEFAULT 0, ext_outlinks INTEGER NOT NULL DEFAULT 0,
  rendered INTEGER NOT NULL DEFAULT 0, crawled_at INTEGER);
CREATE INDEX urls_queue ON urls(depth, id) WHERE state = 0;
CREATE INDEX urls_view ON urls(internal, state, kind, id);
CREATE INDEX urls_status ON urls(status);
CREATE INDEX urls_title ON urls(title) WHERE kind = 'html';
CREATE INDEX urls_desc ON urls(meta_desc) WHERE kind = 'html';
CREATE INDEX urls_inlinks ON urls(inlinks);
CREATE INDEX urls_resp ON urls(response_ms);
CREATE TABLE links (from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, type INTEGER NOT NULL, -- 0 a 1 img 2 canonical 3 css 4 js 5 iframe 6 redirect 7 refresh
  anchor TEXT, alt TEXT, nofollow INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL);
CREATE INDEX links_to ON links(to_id, type);
CREATE INDEX links_from ON links(from_id, type, pos);
CREATE TABLE responses (url_id INTEGER PRIMARY KEY, headers TEXT NOT NULL) WITHOUT ROWID;   -- JSON [[k,v]...], max 64 headers, 8 KB each
CREATE TABLE issues (issue TEXT NOT NULL, url_id INTEGER NOT NULL, detail TEXT, PRIMARY KEY (issue, url_id)) WITHOUT ROWID;
CREATE INDEX issues_url ON issues(url_id);
```

Rules on this schema:

- Every redirect hop is its own `urls` row: `status` 3xx, `redirect_url` the raw `Location`, `redirect_to` the target row id, plus a `links` row of type 6.
- Duplicate links on one page (same `to_id` and `type`) are stored once, with the first anchor and position.
- `blocked_robots` URLs have `state = 3` and are never fetched.
- An issue filter is `EXISTS (SELECT 1 FROM issues i WHERE i.issue = ? AND i.url_id = u.id)`.
- `inlinks` counts distinct pages linking with type 0 (anchor), excluding self links; it is maintained by `crawlStore.ts` as link rows are inserted and recomputed once in post-crawl analysis **(call)**. `outlinks` and `ext_outlinks` are set when the page is stored.
- `meta.status` mirrors the last status the worker posted, so a file opened without its record still says what state it is in.

### Settings

Scalar keys added to `shared/settings.ts` through `shared/crawl/crawlSettings.ts` (keys, defaults, `heal`). They are snapshotted into `meta.config` as a `CrawlConfig` when a crawl starts; resume reads the snapshot, not the current settings.

| Key | Range | Default |
| --- | --- | --- |
| `crawlConcurrency` | 1 to 20 | 5 |
| `crawlDelayMs` | 0 to 10000 | 0 |
| `crawlRespectRobots` | boolean | true |
| `crawlUserAgent` | at most 200 characters | `Mozilla/5.0 (compatible; YellingToad/1.0; +https://github.com/areimel/yelling-toad-website-scanner)` |
| `crawlMaxUrls` | int, 0 = no limit | 0 |
| `crawlMaxDepth` | int, 0 = no limit | 0 |
| `crawlCheckExternal` | boolean | true |
| `crawlFollowNofollow` | boolean | false |
| `crawlSubdomains` | boolean | false |
| `crawlTimeoutMs` | 1000 to 120000 | 20000 |
| `crawlRenderWaitMs` | 0 to 30000 | 2000 |

The template's existing settings (themes, mode, contrast, accent, close to tray, notifications) stay. `renderer/settings/CrawlSection.tsx` edits the crawl keys.

## IPC

Declared in `shared/ipc/crawl.ts`, merged in `shared/ipc/index.ts`, handled in `electron/ipc/crawl.ts`.

| Channel | Args | Result |
| --- | --- | --- |
| `crawl:start` | `{url: string <= 2048, mode: CrawlMode}`, then `parseStartUrl` | `{crawlId}`; error if a crawl is running |
| `crawl:pause` | `crawlId` (`v.recordId`) | void |
| `crawl:resume` | `crawlId` | void |
| `crawl:stop` | `crawlId` | void |
| `crawl:delete` | `crawlId` | void; refused for the running crawl **(call)** |
| `crawl:active` | none | `CrawlProgress` or null |
| `crawl:rows` | `{crawlId, view: ViewId, filter: FilterId ("all" default), search: line <= 200, sort: ColumnId, dir: "asc" \| "desc", offset: int 0..1e9, limit: int 1..500}` | `RowsPage {total, offset, ids: number[], rows: Cell[][], epoch}` |
| `crawl:overview` | `crawlId` | `Overview {issues: {id, count}[], filters: Record<string, number>, totals}` |
| `crawl:url` | `crawlId`, `urlId` int | `UrlDetail` or null: all columns, headers, issue ids, redirect chain |
| `crawl:links` | `{crawlId, urlId, dir: "in" \| "out", kind: "link" \| "image" \| "resource", offset, limit}` | `{total, rows: LinkRow[]}`; each row carries the other end's url, status, anchor or alt, nofollow and type |
| `crawl:export-csv` | the `crawl:rows` object without `offset` and `limit` | `{saved: boolean, rows: number}`; main suggests `<host>-<view>-<date>.csv` |
| `crawl:open-url` | `crawlId`, `urlId` | void; opens only http(s) via `openExternalHttps` |
| `crawl:copy-url` | `crawlId`, `urlId` | void; writes the URL to the clipboard |
| `crawl:progress` (event) | | `CrawlProgress {crawlId, status, crawled, queued, discovered, errors, issues, elapsedMs, perSecond, epoch}`; at most 4 per second, flushed at once on a status change |

Rename uses the existing `data:update` on collection `crawls`; list uses `data:list` through `useCollection("crawls")`.

The `crawl:rows` SQL builder (`viewSql.ts`, `crawlQuery.ts`) rejects a filter or sort that does not belong to the view; it builds SQL only from allowlisted ids, and search text goes in as a parameter. Search is a `LIKE` over the view's text and url columns, with `%`, `_` and `\` escaped **(call: which columns)**. Ties in a sort are broken by `id`, so paging is stable.

`epoch` is a counter the worker bumps after each flushed batch. A `RowsPage` carries the epoch it was read at; the page refetches visible pages when the progress epoch moves past it.

## Worker protocol

Declared in `shared/crawl/protocol.ts` with an `isWorkerMessage` guard; main drops any message that fails it.

| Direction | Message | Meaning |
| --- | --- | --- |
| Main to worker | `{t: "start", crawlId, dbPath, startUrl, mode, config, resume}` | Also passed as `workerData` |
| Main to worker | `{t: "pause"}` | Stop taking work, finish requests in flight, flush, post `paused`, exit |
| Main to worker | `{t: "stop"}` | Abort requests in flight, flush, run analysis, post `stopped`, exit |
| Main to worker | `{t: "rendered", reqId, ok, finalUrl, status, html, truncated, error}` | Answer to a `render` request |
| Worker to main | `{t: "ready"}` | File opened and migrated; main may open its reader |
| Worker to main | `{t: "progress", counters, epoch}` | About every 250 ms, after a flush |
| Worker to main | `{t: "status", status, error?}` | `running`, `analysing`, `paused`, `done`, `stopped`, `failed` |
| Worker to main | `{t: "render", reqId, url, timeoutMs, settleMs}` | Ask main to render one page |
| Worker to main | `{t: "log", level, msg}` | Forwarded to the app log |

A worker exit without a final status is treated as `failed`. Stop runs analysis on what was crawled **(call)**; pause does not. Main answers outstanding `render` requests with `ok: false` when the worker exits, and drops `rendered` replies for unknown `reqId`s.

Resume starts a new worker with `resume: true`. It reads start URL, mode and config from `meta`, sets rows with `state = 1` back to `0`, reloads robots.txt rules, and continues. The same path recovers a crawl interrupted by a crash or quit.

## Engine pipeline

`electron/engine/` (sizes are targets): `worker.ts` 70, `engine.ts` 250, `scheduler.ts` 150, `fetcher.ts` 150 + `fetchCore.ts` 100, `urlNorm.ts` 100, `robots.ts` 150, `htmlExtract.ts` 250, `indexability.ts` 80, `issueRules.ts` 150, `crawlStore.ts` 250, `analysis.ts` 150, `schema.ts` 90.

1. **Open.** `crawlStore.ts` opens the file, migrates, writes `meta` (fresh start) or reads it (resume), inserts the start URL at depth 0, posts `ready` and status `running`.
2. **Frontier.** `scheduler.ts` takes queued rows ordered by `(depth, id)` (index `urls_queue`), marks them `state = 1`, and keeps up to `crawlConcurrency` requests in flight. It applies `crawlDelayMs` and any robots Crawl-delay (capped at 10 s) per host, and stops queuing past `crawlMaxUrls` or `crawlMaxDepth`. External URLs are scheduled for a one-hop check only.
3. **Normalise.** `urlNorm.ts` resolves links against the page URL or its `<base href>`, drops fragments, lower-cases scheme and host, removes default ports, and discards non-http(s) schemes (`mailto:`, `tel:`, `javascript:`, `data:`) **(call: exact normalisation rules)**. It decides internal or external: same host including port as the start URL, or a subdomain of it when `crawlSubdomains` is on.
4. **Robots.** `robots.ts` fetches `/robots.txt` once per host before the first request to it, matches group `YellingToad` else `*`, applies longest-match Allow/Disallow with `*` and `$`, and reads Crawl-delay. A missing or 4xx robots.txt allows all; a 5xx or network failure also allows all **(call)**. With `crawlRespectRobots` off, nothing is blocked. Blocked URLs get `state = 3` and the `blocked_robots` issue.
5. **Fetch.** `fetcher.ts` uses Node's global `fetch` with `redirect: "manual"`, the configured user agent, and an `AbortController` timeout of `crawlTimeoutMs`. It records status, status text, headers (at most 64, 8 KB each), content type, kind, size and response time. HTML bodies are read up to 10 MB; non-HTML bodies are never read in full (size from `Content-Length`, else a capped stream count), and `res.body?.cancel()` is always called on an unread body. A 3xx records `redirect_url`, queues the target, and links the hop. Errors are mapped from `cause.code` in pure `fetchCore.ts` to kinds `dns`, `refused`, `tls`, `timeout`, `too-large`, `other`. External URLs: HEAD, then GET on 405 or 501, body cancelled. Charset comes from the header, then `<meta charset>`, then UTF-8, decoded with `TextDecoder` **(call: order)**.
6. **Render (rendered mode only).** For internal 2xx `text/html` responses, the worker posts `render` with `timeoutMs = crawlTimeoutMs` and `settleMs = crawlRenderWaitMs` and waits for `rendered`. On success the rendered HTML replaces the raw HTML for extraction and `rendered = 1`; on failure the raw HTML is used and the page gets `render_failed`.
7. **Extract.** `htmlExtract.ts` streams the HTML through `htmlparser2` into `PageFacts`: title (first, plus count), meta description (first, plus count), first H1 and H2 with counts and lengths, canonical (first, plus count), meta robots, language, word count of visible text (excluding `script`, `style`, `noscript`, `template`), and ordered links with type, anchor text, alt and nofollow (`a`, `img`, `link rel=canonical`, stylesheets, scripts, iframes, meta refresh).
8. **Indexability.** `indexability.ts` combines status, meta robots, `X-Robots-Tag`, canonical and robots blocking into `indexable` and `index_reason` (`non-200`, `noindex`, `canonicalised`, `blocked`) **(call: reason codes)**.
9. **Live issue rules.** `issueRules.ts` runs every `phase: "live"` check from `issues.ts` against the stored facts of one URL and returns issue rows.
10. **Batched store.** `crawlStore.ts` buffers URL updates, new URL inserts (`INSERT OR IGNORE` on `url`), links, headers and issues, and writes them in one transaction per batch, at most every 250 ms or every 200 URLs **(call: batch size)**. After each flush it bumps `epoch` and posts `progress`.
11. **Post-crawl analysis.** When the queue is empty (or on stop), the worker posts `analysing`, and `analysis.ts` runs the `phase: "post"` checks as SQL over the whole file, recomputes `inlinks`, writes `meta.finished_at`, posts `done` (or `stopped`), and exits.

## Single source of truth: columns, views and issues

- `shared/crawl/columns.ts`: `COLUMNS: Record<ColumnId, {label, type, width, align}>` with `type` one of `text`, `url`, `int`, `bytes`, `ms`, `status`, `bool`, `enum`; `COLUMN_IDS`.
- `shared/crawl/views.ts`: `VIEWS: {id, label, columns: ColumnId[], defaultSort, predicates: PredicateId[]}[]`, `VIEW_IDS`, `PREDICATES` (labels), and `FILTER_IDS` (predicate ids plus issue ids).
- `shared/crawl/issues.ts`: the catalogue `{id, severity, group, label, help, view, phase}` and the thresholds.
- `electron/features/crawl/viewSql.ts`: an exhaustive `Record<ViewId, base WHERE>`, `Record<PredicateId, WHERE>` and `Record<ColumnId, SQL expression>`, so adding an id without its SQL fails the typecheck.
- The same ids drive the tab strip, the grid columns, the filter dropdown (counts from `crawl:overview`), the SQL and the CSV column order. Every view's first column is the address.

| View | Label | Base rows | Predicates (plus that view's issues) |
| --- | --- | --- | --- |
| `internal` | Internal | internal, `state = 2` | all, html, js, css, image, pdf, other |
| `external` | External | external, `state = 2` | all, 2xx, 3xx, 4xx, 5xx, no_response |
| `response` | Response codes | `state` in (2, 3) | all, 2xx, 3xx, 4xx, 5xx, blocked, no_response |
| `url` | URL | internal, `state = 2` | all |
| `titles` | Page titles | internal, kind html, status 2xx | all |
| `descriptions` | Meta description | internal, kind html, status 2xx | all |
| `headings` | Headings | internal, kind html, status 2xx | all |
| `canonicals` | Canonicals | internal, kind html, status 2xx | all |
| `directives` | Directives | internal, kind html, status 2xx | all |
| `images` | Images | kind image | all |

Clicking an issue sets `{view: issue.view, filter: issue.id}`. Which columns each view shows beyond the address is the builder's call in `views.ts`, following the familiar layout of commercial crawlers (for example Titles: address, status, indexable, title, title length, title count).

## Issue catalogue

Severity E error, W warning, N notice. Phase "live" runs in `issueRules.ts` per URL; "post" runs as SQL in `analysis.ts` after the crawl. The catalogue has 40 entries (the plan said "about 34").

| Id | Sev | Group (view) | Rule | Phase |
| --- | --- | --- | --- | --- |
| `status_4xx` | E | Response codes (`response`) | Status 400 to 499 | live |
| `status_5xx` | E | Response codes | Status 500 to 599 | live |
| `no_response` | E | Response codes | No status: dns, refused, tls, timeout, too-large or other error | live |
| `redirect_3xx` | N | Response codes | Status 300 to 399 | live |
| `redirect_chain` | W | Response codes | Following `redirect_to` from this URL takes 2 or more hops | post |
| `redirect_loop` | E | Response codes | Following `redirect_to` revisits a URL | post |
| `broken_internal_link` | E | Response codes | Page links (type 0) to an internal 4xx, 5xx or no-response URL | post |
| `broken_external_link` | W | Response codes | Internal page links to an external 4xx, 5xx or no-response URL; recorded on the linking page; the External view shows the targets through its status predicates | post |
| `link_to_redirect` | N | Response codes | Page links to a URL that is a 3xx | post |
| `blocked_robots` | N | Response codes | Disallowed by robots.txt; `state = 3` | live |
| `http_url` | W | Security (`url`) | Internal URL is http while the start URL is https | live |
| `mixed_content` | W | Security (`url`) | https page loads an http image, stylesheet, script or iframe **(call: which types)** | live |
| `title_missing` | E | Titles (`titles`) | No title or empty title | live |
| `title_multiple` | W | Titles | More than one `<title>` | live |
| `title_duplicate` | W | Titles | Same title as another indexable page | post |
| `title_long` | N | Titles | Over 60 characters | live |
| `title_short` | N | Titles | Under 30 characters | live |
| `desc_missing` | W | Meta description (`descriptions`) | No description or empty | live |
| `desc_duplicate` | W | Meta description | Same description as another indexable page **(call: indexable only, as for titles)** | post |
| `desc_long` | N | Meta description | Over 155 characters | live |
| `desc_short` | N | Meta description | Under 70 characters | live |
| `h1_missing` | W | Headings (`headings`) | No H1 | live |
| `h1_multiple` | N | Headings | More than one H1 | live |
| `h1_duplicate` | N | Headings | Same H1 as another indexable page | post |
| `noindex` | W | Directives (`directives`) | `noindex` in meta robots or `X-Robots-Tag` | live |
| `nofollow_page` | N | Directives | `nofollow` in meta robots or `X-Robots-Tag` | live |
| `canonicalised` | N | Canonicals (`canonicals`) | Canonical points to a different URL | live |
| `canonical_missing` | N | Canonicals | No canonical | live |
| `canonical_multiple` | W | Canonicals | More than one canonical | live |
| `canonical_broken` | W | Canonicals | Canonical target is 4xx, 5xx, no response or blocked | post |
| `thin_content` | N | Content (`internal`) | Indexable HTML page under 200 words | live |
| `slow_response` | W | Content | Response over 1000 ms | live |
| `page_too_large` | N | Content | HTML body reached the 10 MB cap and was truncated **(call: threshold)** | live |
| `render_failed` | W | Content | Rendered mode: the render failed; raw data used | live |
| `img_missing_alt` | W | Images (`images`) | Recorded on the image row when any type 1 link to it has a null or empty alt | post |
| `img_large` | N | Images | Image over 100 KB | live |
| `url_uppercase` | N | URL (`url`) | Path contains upper-case letters | live |
| `url_underscore` | N | URL | Path contains `_` | live |
| `url_params` | N | URL | URL has a query string | live |
| `url_long` | N | URL | Over 115 characters | live |

Post checks delete their own rows before inserting, so running analysis twice (stop, then resume and finish) gives the same result.

## Renderer

### Shell

- `renderer/apps/registry.ts` lists two apps in `BASE_APPS`: `crawls` (sheet 1) and `crawler` (sheet 2); the styleguide stays in `DEV_APPS`.
- `START_ROUTE` in `router.ts` opens the app on `crawls`. The workspace is `app("crawler", crawlId)`; without a record id it shows the active crawl, or the new-crawl form when there is none **(call)**.
- Default window 1280x800, minimum 960x600.
- Commands (palette, menu, keys) for Start crawl, Pause, Stop, Export CSV and focus search are registered through the apps' `commands`; exact keys and accelerators are the builder's, checked against the shell's.

### Files

- `renderer/apps/crawls/`: `index.ts`, `CrawlsApp.tsx` (list from `useCollection("crawls")`, open, rename, delete with `useShell().confirm`, resume), `NewCrawlForm.tsx`, `crawlsModel.ts`, `crawls.css`.
- `renderer/apps/crawler/`: `index.ts`, `CrawlerApp.tsx`, `TopBar.tsx`, `GridToolbar.tsx`, `ResultsGrid.tsx`, `IssuesPanel.tsx`, `DetailPane.tsx`, `DetailSummary.tsx`, `LinksTable.tsx` (Inlinks, Outlinks, Images), `HeadersTable.tsx`, `useCrawlProgress.ts`, pure `crawlerModel.ts`, `issuesModel.ts`, `cellFormat.ts`, and `crawler.css`, `crawler-issues.css`, `crawler-detail.css`.
- `renderer/settings/CrawlSection.tsx`.
- `shared/throttle.ts`: leading and trailing throttle with an injected clock and `flush()`, used for `crawl:progress`.

Layout of the workspace:

```
+------------------------------------------------------------------+
| [ https://example.com            ] (Raw|Rendered) Start Pause Stop|
|  412 crawled  88 queued  12 errors  6.1/s                        |
+----------------------------------------------+-------------------+
| Internal External Response Titles Meta H1 ...| Issues            |
| [filter v] [search          ]     Export CSV | Errors       ####  |
| Address            Status Title      Words   |  4xx pages     12 |
| /                  200    Home       640     |  Missing title  3 |
| /about             200    About      210     | Warnings     ###  |
| /old               301    -          -       | Notices      ##   |
+----------------------------------------------+-------------------+
| Details  Inlinks  Outlinks  Images  Headers                      |
+------------------------------------------------------------------+
```

### UI kit contracts

New or changed components in `renderer/components/common/`, each with a styleguide sheet at `renderer/apps/styleguide/entries/components/<Name>.tsx`. `Cell` is `string | number | null` from `shared/crawl/types.ts`.

```ts
// DataGrid.tsx (+ gridModel.ts pure: visible window maths, keyboard moves, column resize clamp)
export interface GridColumn { id: string; label: string; width: number; align?: "start" | "end"; sortable?: boolean }
export interface DataGridProps {
  ariaLabel: string; columns: readonly GridColumn[]; rowCount: number;
  rowAt(index: number): readonly Cell[] | undefined;      // undefined = not loaded yet (draw a placeholder row)
  onRange?(first: number, last: number): void;            // visible window changed (the paging hook loads pages)
  selectedIndex: number | null; onSelect(index: number): void; onActivate?(index: number): void;
  sort: { column: string; dir: "asc" | "desc" } | null; onSort(column: string): void;
  renderCell?(columnId: string, value: Cell, rowIndex: number): ReactNode;
  empty?: ReactNode; className?: string;
}
// Tabs.tsx
export interface TabsProps<T extends string> { label: string; tabs: readonly { id: T; label: string; count?: number }[]; value: T; onChange(id: T): void; size?: "md" | "sm"; className?: string }
// hooks/usePagedRows.ts (+ pagedRowsModel.ts pure page cache: 100-row pages, LRU of 20 pages, epoch invalidation)
export function usePagedRows(o: { queryKey: string; epoch: number; pageSize?: number;
  fetchPage(offset: number, limit: number): Promise<{ total: number; offset: number; ids: number[]; rows: Cell[][] }> }):
  { total: number; rowAt(i: number): readonly Cell[] | undefined; idAt(i: number): number | undefined; onRange(first: number, last: number): void; status: "loading" | "ready" | "error"; error: string | null };
```

- **DataGrid:** fixed row height from a new token `--row-h` (28px); an ARIA grid built from divs (`aria-rowcount`, `aria-rowindex`); sticky header; horizontal scroll; column resize by dragging the header edge (widths in component state); Up, Down, Page Up, Page Down, Home, End move the selection; Enter calls `onActivate`.
- **Tabs:** `role="tablist"`, roving tabindex, arrow keys; the strip scrolls horizontally when it overflows.
- **SplitPane** (extended; existing props keep working): `orientation?: "row" | "column"`, `fixed?: "start" | "end"`, `size?: number` (px), `onSizeChange?(px)` (when given, draws a draggable `role="separator"` with arrow-key steps), `min?`, `max?`. Pure clamp and step in `splitModel.ts`.
- **usePagedRows:** only the latest request per page sets state; a changed `queryKey` clears the cache; a changed `epoch` refetches visible pages without blanking rows.
- Small changes: `TextField` gets a `url` type; `BarList` a `danger` tone; `Icon` new paths.

Crawled strings are rendered as React text only; nothing from a crawl reaches `dangerouslySetInnerHTML`. Rows are addressed by `(crawlId, urlId)` from `idAt`.

## Security model

The template's model holds: sandboxed renderer with context isolation, top-frame-only senders, every argument validated, no paths from the page, collections by allowlisted name, no SQL from page input. Additions:

- **The one exception.** `crawl:start` takes a URL. `shared/crawl/startUrl.ts` `parseStartUrl(raw)` returns `{ok: true, url}` or `{ok: false, error}`: trims; prepends `https://` when there is no scheme; http and https only; at most 2048 characters; no username or password; hostname required; localhost and private hosts allowed (staging sites). The page keeps `connect-src 'none'`. No other channel takes a URL, a path or a command.
- **Crawled data is untrusted.** Shown as React text only. Opening and copying go by `(crawlId, urlId)`; main reads the URL from the crawl file and opens only http(s) through `openExternalHttps`.
- **CSV.** Cells starting with `=`, `+`, `-`, `@`, tab or carriage return get a `'` prefix (`csvCore.ts`). The file is chosen with main's save dialog (`pickSaveFile`, `safeFileName`); `getWindow()` is rechecked after the dialog.
- **SQL.** Built only from allowlisted view, predicate, column and issue ids; values are parameters.
- **Worker.** Never imports `electron` (build guard); main validates every worker message with `isWorkerMessage`.
- **The record is a cache.** Resume reads start URL, mode and config from the crawl file's `meta`, not from the page-editable record.
- **Rendered-mode session.** Hidden windows use partition `crawl-render` (non-persistent), `sandbox`, `contextIsolation`, no preload, no `nodeIntegration`, `show: false`, audio muted. On the session: every permission request and check denied; downloads cancelled (`will-download`); requests other than http, https, data and blob cancelled (`webRequest.onBeforeRequest`); no cache shared with the app. On the contents: `window.open` denied; dialogs (`alert`, `confirm`, `prompt`, `print`) suppressed; `beforeunload` does not block (`will-prevent-unload` is overridden). `main.ts`'s blanket `lockDownContents` gets a branch so render windows may follow redirects in their own top frame but still open nothing else. The pool (`renderPool.ts`, at most 2 windows **(call)**) is destroyed when the crawl ends, when the main window closes, and in `shutdown()`, so the app still quits. Each render returns `{finalUrl, status, html, truncated, error}`, with the HTML from `document.documentElement.outerHTML` capped at 10 MB (`truncated`) **(call)**. The session's storage is cleared at the start of each crawl **(call)**.
- **Politeness.** robots.txt respected by default, an honest user agent, concurrency 5 by default.

## Visual identity

- **Theme Toad**, first in `THEMES` and the default (the other five stay): olive and moss-brown grounds from a common toad's skin, pale belly-cream text in dark mode, a copper "eye" accent. Starting values, tuned to pass `pnpm theme:check toad` in all four variants:

| Variant | `--bg` | `--text` | `--accent` |
| --- | --- | --- | --- |
| Light, hard | `#ECE8D9` | `#2B2A1A` | `#9A5A12` |
| Dark, hard | `#22241A` | `#EDE6CF` | `#D9922E` (with dark `--accent-ink`) |

- **Type:** Barlow, and Barlow Condensed for column headers; tabular figures are already global.
- **Severity:** no new colour tokens. Errors use `--danger` and `--danger-text`, Warnings `--accent` and `--accent-text`, Notices `--text-muted`. Always shown with a label and a count.
- **The one memorable element:** the Issues panel as "the yell", loudness-style bars per severity built on `BarList`. Everything else stays quiet.
- **Copy:** plain, sentence case, active verbs ("Start crawl", "Export CSV"); errors say what went wrong and how to fix it; no all-caps labels; no jokes in labels.

## Test strategy

- **Pure modules, vitest.** `startUrl`, `crawlSettings`, `throttle`, `urlNorm`, `robots`, `fetchCore`, `htmlExtract`, `indexability`, `issueRules`, `viewSql`, `csvCore`, `crawlFilesCore`, `renderCore`, `gridModel`, `splitModel`, `pagedRowsModel`, `crawlerModel`, `issuesModel`, `cellFormat`, `crawlsModel`. Plus a test that every issue's `view` exists and every view's predicates and columns exist.
- **Fixture site.** `scripts/lib/fixtureSite.mjs` (+ `.d.ts`): `startFixtureSite() -> Promise<{url, external, close}>`, a `node:http` server on port 0; internal host `http://127.0.0.1:<port>`, external host `http://localhost:<port>` (same server). Routes: `/robots.txt` (Disallow: `/private/`), `/private/x`, `/` (links to everything), `/about` and `/about-copy` (same title), `/no-title`, `/long-title`, `/no-desc`, `/multi-h1`, `/r301` to `/about`, `/chain1` to `/chain2` to `/about`, `/loopA` and `/loopB`, `/gone` 404, `/err` 500, `/slow` (1500 ms), `/noindex` (meta), `/xrobots` (header), `/canon-other` (canonical to `/about`), `/nofollow`, `/img-noalt` (`/big.png` without alt, `/small.png` with alt), `/big.png` (200 KB), `/big` (HTML over a cap passed as an option), `/latin1` (ISO-8859-1, accented title), `/base-href`, mailto, tel and javascript links, fragment and duplicate links, `/UPPER`, external `/ext-ok` and `/ext-404` (through the localhost host), `/js-page` (link to `/js-only` injected by `setTimeout` plus `fetch('/api.json')`), `/api.json`, `/js-only`, `/hostile` (alert, print, `window.open`, `beforeunload`, a geolocation request, a `file://` link).
- **End-to-end crawl in vitest.** The engine runs in-process against the fixture site with a fake port adapter and a temp crawl file, and the test asserts the URL set, statuses, issues per URL and inlink counts; a second test pauses mid-crawl, resumes with a new engine, and asserts the same result.
- **Capture harness.** After a build, `node scripts/capture.mjs` with a new `--fixture-site` flag against the fixture: Crawls screen, workspace mid-crawl and finished, an issue filter applied with a row selected, a rendered crawl finding `/js-only`, Toad light and dark. Each PNG is inspected.
- **Playwright e2e** (`pnpm test:e2e`, rewritten): smoke on both store backends; raw crawl with an issue filter; detail inlinks; CSV through a stubbed dialog; rendered crawl; relaunch and reopen; delete removes the file.
- **Gates:** `pnpm typecheck && pnpm test` on every commit; `pnpm theme:check toad`.

## Spikes

Run before the code that depends on them; record the result here.

**S1: `node:sqlite` and `fetch` in a `worker_thread` under Electron, with a second reader.** Start a worker from Electron's main process that opens a WAL `DatabaseSync`, writes rows in batches while fetching the fixture site with global `fetch`, and posts `ready`; main opens a second connection with `query_only` and `busy_timeout=2000` and reads while the worker writes. Pass: no `SQLITE_BUSY` surfaced to main, no crash, reads see committed batches, the worker exits cleanly on pause, and the packaged path (`asarUnpack`) loads the worker. Fail: switch to `utilityProcess` behind the port adapter.
Result: PASSED. Under Electron's Node 24.22, a worker thread wrote 10,000 rows in WAL mode while a second, read-only connection in the parent read climbing counts; `fetch` with `redirect: "manual"` returned the real 301 and its `Location`. The worker stayed on `worker_threads`; the `utilityProcess` branch of the port adapter is kept but never spawned.

**S3: hidden-window rendering of a JS page and a hostile page.** Render `/js-page` and `/hostile` from the fixture through the locked-down pool. Pass: `/js-page`'s HTML contains the `/js-only` link after the settle wait; `/hostile` returns HTML or a clean error within the timeout; no window, dialog or print prompt appears in the nested display; no file is downloaded; the geolocation request is denied; the app quits normally with the pool open.
Result: PASSED. A rendered crawl of the fixture's `/js-page` found `/js-only`; a raw crawl did not. `/hostile` (alert, print, `window.open`, `beforeunload`, geolocation, a `file://` link) crawled cleanly with no window or dialog appearing, once `window.print` was disabled through the DevTools protocol (`PAGE_GUARD_CODE`; without it a print call blocks the hidden page). Closing the main window mid-crawl exited in about 3 s and left the crawl interrupted and resumable. The whole fixture: raw 42 URLs in 1.8 s, rendered 43 URLs in 32.2 s (two windows and the default 2 s settle delay).

**S4: query latency on 250,000 rows.** Generate a crawl file with 250,000 `urls` rows, realistic `links` (about 30 per page) and issues, then time `crawl:rows` (first page and a deep offset) for each view with its default sort, a sort on title and on response time, an issue filter, a `LIKE` search, and `crawl:overview`. Target: each under 200 ms **(call: target)**. If not met, add indexes or keyset paging before the workspace is built, and note the change here.
Result: NOT RUN as a benchmark; the 200 ms target is unmeasured and no keyset paging was added. One related measurement: the post-crawl analysis on a synthetic file of 100,000 URLs and 5,000,000 links took about 3.4 s.

The plan numbered the spikes S1, S3 and S4; there is no S2.

## Risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| `node:sqlite` or `fetch` misbehaves in a worker under Electron | Engine cannot run off the main thread | Spike S1; `utilityProcess` fallback behind the port adapter |
| Write and read contention on one WAL file | Grid stalls or `SQLITE_BUSY` during a crawl | Short batched transactions; reader is `query_only` with `busy_timeout`; S1 checks it |
| Deep `OFFSET` and `LIKE` scans slow on big crawls | Scrolling or search lags | S4; indexes on sort columns; keyset paging if needed |
| Hostile pages in rendered mode | Dialogs, popups, hangs, blocked quit | Session lockdown; timeouts; pool destroyed on shutdown; S3 |
| A site blocks or rate-limits the crawler | Partial crawl full of errors | Polite defaults; delay and concurrency settings; errors recorded per URL |
| Memory growth from large pages or huge link lists | Worker runs out of memory | 10 MB HTML cap; non-HTML not downloaded; SAX parsing; links written per batch |
| Fetch differences from browsers (no HTTP/2, no system proxy, strict TLS) | Some sites answer differently or fail | Documented as known limits; error kinds make the cause visible |
| `lockDownContents` change weakens the main window | Navigation from the app page | Branch only for windows from the render pool, identified by their session |
| Many agents editing one tree | Conflicting edits to hub files | One owner per hub file per wave; gates and commits between waves |

## Left to the builder

Exact columns per view beyond the address, exact `PageFacts` and `UrlDetail` shapes, issue labels and help text, the word-count definition, command keys and accelerators, wording of copy and empty states, derived Toad token values beyond the starting ones, icon paths, `CrawlProgress` formatting, file splits that keep files under about 300 lines, and test selection beyond the list above.

## Calls made without the owner

Decisions the owner did not explicitly choose. Each may be changed.

1. The engine runs in a Node `worker_thread`, with `utilityProcess` as the fallback.
2. One SQLite file per crawl, plus a `crawls` collection as a display cache.
3. Two registry apps (`crawls` and `crawler`) instead of replacing the Home route.
4. Rendered mode always does the raw fetch first and renders only internal 2xx HTML, so a rendered crawl makes two requests per such page.
5. Severity colours map to existing tokens (`--danger`, `--accent`, `--text-muted`); no new colour tokens.
6. `website/` is left untouched in this session.
7. The env prefix stays `APP` (`APP_CAPTURE`, `APP_STORE_BACKEND` and the rest).
8. Work happens on the branch `yelling-toad-demo`.
9. `STORE_BACKEND` stays `json`; the `crawls` collection still gets a SQLite `TableDef` so both backends work.
10. A new crawl is named after its start URL's host.
11. Stopped, done and failed crawls cannot be resumed; paused and interrupted ones can.
12. Stop runs post-crawl analysis on what was crawled; pause does not.
13. Deleting the running crawl is refused; stop it first.
14. A damaged crawl file is reported and left in place, not moved aside.
15. A missing, 4xx, 5xx or unreachable robots.txt allows everything.
16. URL normalisation: drop fragments, lower-case scheme and host, remove default ports, ignore non-http(s) schemes; paths and queries are kept as they are.
17. Charset order: `Content-Type` header, then `<meta charset>`, then UTF-8.
18. Indexability reason codes: `non-200`, `noindex`, `canonicalised`, `blocked`.
19. Store batches flush at most every 250 ms or every 200 URLs.
20. `inlinks` counts distinct linking pages (anchor links, no self links), kept as links are written and recomputed after the crawl.
21. `crawl:rows` search is a `LIKE` over the view's text and url columns; ties in a sort break by `id`.
22. `mixed_content` covers http images, stylesheets, scripts and iframes on an https page.
23. `desc_duplicate` counts indexable pages only, like `title_duplicate`.
24. `page_too_large` means the HTML body hit the 10 MB cap.
25. The render pool holds at most 2 windows; rendered HTML is capped at 10 MB; the render session's storage is cleared at the start of each crawl.
26. The query latency target for S4 is 200 ms.
27. The crawler sheet without a record id shows the active crawl, else the new-crawl form.
28. The "a crawl is already running" error wording.

## As built

Version 0.1.0, after the commit "Crawl: tighten the broker's lifecycle and the saved crawl records". Where the code departs from the sections above; the code overrides this document.

- **Issue catalogue.** 40 entries in `shared/crawl/issues.ts`: 30 live, 10 post; 6 errors, 15 warnings, 19 notices; 10 groups. Each entry also has a `scope` (`internal` or `any`): only `img_missing_alt` and `img_large` can fire on external URLs, and external targets get no response-code issues (the External view's status predicates show them). The label of `render_failed` is "Rendering failed".
- **Where post issues are recorded.** `broken_internal_link`, `broken_external_link` and `link_to_redirect` are recorded on the internal page that has the link (one row per page, the first such target as `detail`), all in the `response` view. `link_to_redirect` covers internal targets only. `redirect_chain` is recorded on chain heads only (a URL nothing else redirects to), so one chain gives one row. `img_missing_alt` is on the image URL. `canonical_broken` flags a canonical whose target was fetched and is not a 200 or not indexable; an unfetched or blocked target is not flagged. The duplicate checks count indexable 2xx HTML pages only.
- **Inlinks** are not maintained while links are written: `analysis.ts` recounts them after the crawl (distinct internal pages with an anchor link, self links out). They read 0 while crawling and in a paused crawl. `outlinks` and `ext_outlinks` are set as each page is stored. The Inlinks and Outlinks tabs list hyperlinks only (type `a`), the same rows those counts use.
- **Indexability reasons** are `ok`, `noindex`, `canonicalised`, `blocked_robots`, `redirect`, `client_error`, `server_error`, `no_response`, `non_html` (not the four codes in call 18).
- **Words in one place.** `shared/crawl/labels.ts` holds the wording and tones of crawl statuses, HTTP status classes, index reasons, resource kinds, fetch errors and link types, shared by the grid, the detail pane and the Crawls screen.
- **Batches** commit every 100 saved URLs or 250 ms (not 200). Each page's writes run in a savepoint; a page whose writes throw is stored as an error row instead.
- **maxUrls** counts internal URLs fetched (or in flight), not URLs queued; once reached, the remaining queued internal URLs are marked skipped and external checks go on. `maxDepth` applies to anchor and canonical links; images, stylesheets, scripts and frames of a crawled page are fetched whatever their depth. A link target that is not wanted is stored as skipped and revived if a later, followable link reaches it.
- **robots.txt** is cached per origin. A 2xx is parsed, a 4xx allows everything; a 5xx, a timeout or a network error is retried, 3 tries 5 s apart (that origin's URLs wait meanwhile), then everything is allowed with one logged warning (call 15 said a 5xx allows all at once). Redirects are followed up to 5 hops; the file is cut at 500 KB and 20,000 rules. Patterns are matched by scanning with `indexOf`, never compiled to a regular expression, so a hostile file cannot stall the crawl. The agent token is always `yellingtoad`, whatever the user agent setting. Sitemap lines are parsed but not used.
- **Hostile input caps.** At most 20,000 links per page (the rest counted and logged); titles and headings clipped to 2000 characters, anchor text to 200, alt to 500; at most 100 titles, descriptions, headings or canonicals per page; hrefs over 4096 characters ignored; stored text cut to 2000 characters with the real length kept; grid and detail text read clipped to 4000 characters in SQL.
- **Crawl files** are opened without `quick_check`. A damaged one (SQLite errors 11 or 26) is left in place; the worker fails with "This crawl's data is damaged" and the reader throws it. A newer one fails the worker and is refused by the reader.
- **Rendered mode.** Rendered HTML is capped at 5,000,000 characters (not 10 MB). The pool is at most two windows, recycled after 50 renders, a crash, a hang or a failed reset to `about:blank`. Each render has a time budget (`renderBudget`) so its answer reaches the worker before the worker gives up (timeout + settle + 10 s); a request that waited too long in the queue is failed without loading. `window.print` is disabled in every document through the DevTools protocol (`Page.addScriptToEvaluateOnNewDocument`), because `disableDialogs` does not stop a print from blocking a hidden page. The DOM is read in an isolated world. Main re-checks each render request from the worker (http or https only, at most 2048 characters) and clamps its times (timeout at most 120 s, settle at most 30 s). The session is cleared when a rendered crawl starts, not between pages.
- **Stop, pause and exit.** Pause gives in-flight requests 5 s (`PAUSE_GRACE_MS`), then aborts and requeues them. Stop aborts and requeues at once and leaves the queue in place. Analysis blocks the worker's thread, so once a stop or pause has been sent, main kills an analysing worker after 5 s (otherwise after 10 minutes) and the crawl is left `interrupted`; this also applies to the analysis a stop itself starts. A worker exit without a final status is `interrupted` when main terminated it (quit, an undrained stop or pause, a killed analysis) and `failed` when it raised an error or died on its own (the design said always `failed`). Quit and window close pause the crawl and terminate it after 6 s.
- **Ready timeout.** 15 s for a new crawl, 60 s for a resume. A start that times out leaves no record and no file.
- **Wording.** "A crawl is already running. Stop it before starting another." (call 28).
- **The `crawls` record.** Through `data:*` the page may only list crawls and rename one (`{name}`); create, remove, restore, reorder and other fields are refused (`crawlDataPolicy.ts`). The data export and import leave the `crawls` collection out entirely, as well as the crawl files.
- **Open URL** uses `isHttpUrl` and `shell.openExternal` in `electron/ipc/crawl.ts`, not `openExternalHttps`.
- **Engine process.** `worker_threads` worked (S1); the `utilityProcess` branch of the port adapter in `worker.ts` is kept but nothing spawns it. The worker heap is capped at 2 GB.
- **Files.** There is no `NewCrawlForm.tsx`: the start form is `renderer/apps/crawler/StartForm.tsx` in the top bar of the workspace, and the Crawls screen's New crawl opens the workspace. Added beyond the list: `CrawlRow.tsx`, `RenameCrawlDialog.tsx`, `useOverview.ts`, `useUrlDetail.ts`, `detailModel.ts`, `crawlRun.ts`, `crawlReconcile.ts`, `crawlDataPolicy.ts`, `pagePipeline.ts`, `robotsCache.ts`, `htmlText.ts`, `urlFacts.ts`, `crawlStoreSql.ts`, `analysisSql.ts`, and a styleguide pattern sheet `entries/patterns/CrawlIssuesPanel.tsx`.
- **Progress readout** shows crawled, queued, errors, issues, URLs per second and elapsed time; `discovered` is in the event but not shown. `crawl:progress` also carries `elapsedMs`, summed over every session of a resumed crawl.
- **Search** covers every text and url column of the view (call 21), not only the address as the comment on `RowsQuery.search` in `shared/crawl/types.ts` says.
- **Not done:** spike S4 as a benchmark; the 200 ms query target is unmeasured, and every page of rows still runs a sorted `OFFSET` query and a `COUNT(*)` on main's thread.
