# Crawl outputs: sitemaps, reports and the Reports reader — design

Status: approved 2026-12-17. Where the code departs, an "As built" section will say so; the code wins.

## Context

Yelling Toad crawls a site and shows the results in a grid; the only way to take results out today is CSV of one view.
The owner wants a crawl to produce finished **outputs**: a **sitemap** (to show a site's structure to people, to
submit to search engines, and to feed other tools) and a **crawl report** (Markdown and PDF), chosen on the start form
in an **Output** row under the Fetch row, plus a **Reports** reader in the app for viewing any output the app makes.
`docs/PRD.md` already lists "XML sitemaps" (generate part) and "Reports" as Later items; this pulls them forward.

## Goals

- An Output row on the start form (Home and the crawler TopBar): **Markdown report**, **PDF report**, **Sitemap**,
  and when Sitemap is ticked, its formats: **XML**, **Markdown** (tree), **CSV**, **JSON** (any combination; default XML + Markdown).
- Ticked outputs are generated automatically when a crawl ends `done` or `stopped`, including queued and scheduled crawls.
- Any finished crawl (`done`/`stopped`) can make outputs on demand later ("Make outputs…" in the crawler and on the Crawls screen).
- A **Reports** sheet (sheet 4) listing every crawl's outputs, with a reader: report view, sitemap tree + table,
  Open / Save as / Show in folder / Delete; the reader is a frame that later output kinds plug into.
- The CLI makes the same outputs (`--output` flags, and the settings.json Output choices), PDF included.

## Non-goals (this version)

- Sitemap **audit** (reading the site's own sitemap.xml and comparing) — stays Later in the PRD.
- Report branding (logo, agency heading, notes), templates, HTML report format.
- Opening arbitrary files from disk in the reader; a general Markdown renderer.
- Outputs for `paused`, `interrupted` or `failed` crawls.

## Anti-goals

- Rendering crawled text as HTML anywhere in the page, or parsing Markdown that contains crawled text in the renderer.
- Freezing the window while a large crawl's outputs are built.
- A sitemap.xml that search engines would reject (non-200, noindex, canonicalised or over-limit files).

## Approaches considered

- **A. Output model + per-format writers + a reader that draws the model (chosen).** One pure builder reads a crawl
  file into a `ReportModel` and a `SitemapModel`; small pure writers emit md/csv/json/xml; PDF is the report as
  escaped HTML printed by a hidden locked-down window. Same code for auto, on demand and the CLI. The reader asks main
  for structured data, never parses files. Trade-off: "general" means general across the app's own output kinds.
- B. Generate inside the crawl worker at the end of analysis — no PDF there (no Electron) and old crawls would need a
  second path. Rejected.
- C. Write files and add a generic Markdown/PDF file reader — new Markdown dependency, sanitising hostile text, PDF
  plugin in the sandboxed page, static tree. Rejected.

## Decided with the owner

- Sitemap serves all three uses: structure for people, XML for search engines, data for tools. XML added as a format.
- Lifecycle: auto at crawl end + on demand for any finished crawl; stored with the crawl in the data folder; a Reports
  sheet lists them.
- Report content: crawl facts (site, date, mode, key settings), totals (URLs, response-code classes, indexable vs not),
  issues by severity with count and up to 5 example URLs each, top 10 problem pages (most issues), and a pointer to the
  sitemap files if made. Same content in `.md` and `.pdf`.
- CLI: all formats, PDF through the render host.

## Design

### Settings and the crawl's snapshot
- New crawl settings in `shared/crawl/crawlSettings.ts`: `outputReportMd`, `outputReportPdf`, `outputSitemap` (booleans,
  off), `outputSitemapFormats` (canonical list of `xml|md|csv|json`, default `"xml, md"`), `outputSitemapAll`
  (include non-indexable pages in md/csv/json; off). Healed like the fetch keys; in Settings > Crawling too.
- `CrawlConfig.outputs: OutputSpec` (`shared/crawl/outputs.ts`: `{ reportMd, reportPdf, sitemap: null | { formats, all } }`),
  snapshotted into `meta.config`; `healSavedConfig` fills "none" for older files. Resume, queued jobs and schedules
  therefore make what the crawl began with.
- `OutputRow.tsx` in `renderer/components/crawl/` beside `FetchTypes.tsx` (same save-as-you-go and `flush()`
  pattern; extract the shared "settings checkbox row" hook only if a third user appears). Sitemap's formats show as a
  compact sub-row when Sitemap is ticked.

```
Fetch   [x] Pages  [ ] PDFs  [ ] Images  [ ] CSS  [ ] JS  [ ] Videos  [ ] Fonts   [Other: zip, docx]
Output  [ ] Markdown report  [ ] PDF report  [x] Sitemap → [x] XML  [x] Markdown  [ ] CSV  [ ] JSON
```

### What a sitemap contains
- **Search-engine set (XML always; others by default):** internal, HTML, status 200, `indexable = 1` (so not
  noindex, not canonicalised elsewhere, not robots-blocked), deduplicated by URL, sorted by URL. `<lastmod>` only when
  the response had a valid `Last-Modified`; no `priority`/`changefreq`. Split at 50,000 URLs or 50 MB into
  `sitemap-1.xml…` plus `sitemap.xml` as a sitemap index (relative `<loc>` is invalid, so the index uses the site's
  origin + `/sitemap-N.xml`, noted in the file as where to upload). XML-escaped.
- **`outputSitemapAll`:** md/csv/json add every internal HTML URL crawled, with status and indexable reason.
- **Markdown:** an indented tree by URL path (`/blog/` → `/blog/post-1`), with page title, and a count per branch;
  path segments that have no page of their own appear as plain folder nodes.
- **CSV/JSON:** one row per page: `url, path, depth (path segments), title, status, indexable, index_reason, inlinks,
  lastModified`. CSV through `csvCore.ts` (formula escaping). JSON: `{ site, generatedAt, crawlId, pages: [...] }`.

### Where outputs live
- `userData/outputs/<crawlId>/` (mode 0700), one folder per crawl; `manifest.json` lists outputs, one entry per kind
  (shape under "Calls made after the builder check"), written atomically; the CLI writes it too, so no store
  collection. Re-generating a kind replaces its entry and files.
- `deleteCrawlFiles` also removes the crawl's outputs folder; Reset removes `outputs/`. Bundles do not include them.

### Building (main and CLI)
- `electron/features/outputs/` (never imports electron except the thin files):
  `outputModel.ts` (DatabaseSync → `ReportModel`, `SitemapModel`; SQL from constants, crawled text clipped),
  `sitemapXml.ts`, `sitemapMd.ts`, `sitemapCsv.ts`, `sitemapJson.ts`, `reportMd.ts`, `reportHtml.ts` (escaped HTML
  for PDF, styled with a print stylesheet bundled as a string, Barlow fonts embedded from local files),
  `outputManifest.ts` (+Core), `outputRunner.ts` (one run: open reader, build, write files atomically, update manifest).
- Runs in a `worker_threads` worker (`outputWorker.js`, a fifth esbuild bundle, under the no-electron guard) so large
  crawls never block main; PDF step returns HTML to main, which prints it.
- **PDF:** a hidden `BrowserWindow` in the render session's lock-down (no JS: `javascript: false`, no network: all
  requests other than `data:` cancelled), `loadURL(data:text/html…)`, `printToPDF({ printBackground: true, A4 })`.
  The CLI asks the render host with a new `print` message in `renderHostProtocol.ts`.
- **Triggers:** `crawlManager`'s end listener queues an output job for a `done`/`stopped` crawl with outputs in its
  config; `outputs:make {crawlId, spec}` for on demand. One output job at a time (FIFO, in memory); a failure is
  logged, recorded in the manifest entry's `errors`, and toasted. A crawl in progress cannot be output.
- Notification: "Crawl finished" is unchanged; a second one says the outputs are ready (see below).

### IPC (`shared/ipc/outputs.ts`, `electron/ipc/outputs.ts`)
`outputs:list` (all crawls' manifests, for the sheet), `outputs:make {crawlId, spec}`, `outputs:remove {crawlId, outputId}`,
`outputs:report {crawlId, outputId}` → `ReportModel`, `outputs:sitemap-rows {crawlId, outputId, offset, limit, search}`,
`outputs:sitemap-tree {crawlId, outputId, path}` → children of one node (lazy; large sites), `outputs:save-as` (main's
save dialog, copies the files), `outputs:show {crawlId, outputId}` (shows in folder), push `outputs:changed`.
No channel takes a path; everything goes by `(crawlId, outputId)`. The viewer's data is read from the crawl file
(the model), so a deleted file does not break the view; an output whose crawl file is gone shows only Save as/Delete.

### The Reports sheet (`renderer/apps/reports/`, sheet 4, `Ctrl/Cmd+4`)
```
┌ Outputs ───────────────┬ example.com — Sitemap (XML, Markdown) · 17 Dec 2026 · 1,204 pages ─ [Save as] [Show] ┐
│ example.com  17 Dec    │ [Tree] [Table]                     Search…                                         │
│   Report (md, pdf)     │ ▾ /            Home                                   1,204                        │
│ ▸ Sitemap (xml, md)    │   ▾ /blog/     Blog                                     312                        │
│ shop.test   12 Dec     │       /blog/hello   Hello world                                                    │
│   Sitemap (csv)        │   ▸ /docs/     (folder)                                 640                        │
└────────────────────────┴────────────────────────────────────────────────────────────────────────────────────┘
```
- Left: outputs grouped by crawl, newest first (`ListPane`/existing common pieces). Right: a reader frame
  (`ReaderFrame`: title, meta line, actions, outline slot) with a view per kind: `ReportView` (sections, severity
  shown with label + count, tokens only) and `SitemapView` (Tree via lazy children; Table via `DataGrid` + `usePagedRows`
  pattern). Crawled text is React text only.
- Empty state points to the Output row and "Make outputs…". Crawler and Crawls screens get "Make outputs…" (a small
  dialog with the same choices) and "View outputs" when some exist. Home gets a Reports tile.
- The frontend-design skill guides the sheet's look within the existing tokens and themes.

### CLI
- Config flags (`commandTable.ts`): `--report-md`, `--report-pdf`, `--sitemap`, `--sitemap-formats xml,md,csv,json`,
  `--sitemap-all`; settings.json values apply as for fetch types. A new command `yelling-toad outputs <crawl> [--make …]
  [--list]` makes or lists outputs for a saved crawl. PDF starts the render host (as rendered crawls do); without
  Electron available PDF fails with a coded error and the other outputs are still made.

## Schedules carry their own outputs (decided by the owner)
- A schedule gets `outputs: OutputSpec` (healed; missing = none), edited in an Output section of `ScheduleDialog`
  (reusing the Output row's model, not its settings writes) and validated in `jobs:save-schedule` (`jobsArgs.ts`,
  `buildScheduleFields`). A job it queues copies `outputs` onto the job record; `startCrawl` takes an optional
  `outputs` override that replaces the settings' spec in the crawl's `CrawlConfig`. Manual jobs keep today's rule
  (settings read at start). SQLite: migration `004_outputs.ts` adds an `outputs` JSON column to `jobs` and
  `schedules` (`TableDef`s updated); JSON store needs only the heal. Imported schedules keep their outputs (still
  switched off). Step 6b in the order below.

## Calls made after the builder check (mine; the owner may override)
- **One origin in sitemap.xml.** The protocol requires every `<loc>` to share the sitemap's host and scheme, and the
  crawler's scope merges www/bare, http/https and (optionally) subdomains. XML holds only URLs on the start URL's
  final origin (after its redirects); other internal origins are listed in md/csv/json and named in the report
  ("N pages on other hosts are not in sitemap.xml"). The reader's tree has one root per origin.
- **One manifest entry per kind**, holding its formats: `{ id, kind, formats[], files[], options: { all }, state:
  "pending" | "ready" | "partial" | "failed", errors[], createdAt, crawlStatus, urlCount }`. Save as / Delete act on
  the entry; a PDF that fails beside a good md gives `partial` with the error listed.
- **The queue does not wait for outputs.** They build in the output worker while the next crawl may run; the PDF print
  window is separate from the render pool. "Crawl finished" is unchanged; a second notification "Report and sitemap
  ready" (click opens the Reports sheet) comes when the entry turns `ready`/`partial`.
- **Interrupted output jobs resume.** An entry is written `pending` before building; at startup any `pending` entry
  whose crawl file exists is rebuilt; Reset removes everything first.
- **CLI vs the app.** `yelling-toad outputs --make` is a write command and is refused with `APP_RUNNING` while the app
  runs, as other writes are; `crawl --sitemap …` writes outputs under the crawl lock it already holds. The Reports
  sheet re-reads manifests when the window gains focus and when `cliLockWatchCore` sees a CLI crawl end.

## Left to the builder
- Exact file split inside `features/outputs/` (under ~300 lines each), the print stylesheet, the tree node shape,
  output ids, the "Make outputs…" dialog layout, Settings > Crawling layout, the error codes' names.

## Implementation order (commit checkpoints, each passing `pnpm typecheck && pnpm test`)
Branch `feat/crawl-outputs` from `origin/staging`.
1. Docs: commit this spec.
2. Shared: `outputs.ts` spec types, settings keys + heal, `CrawlConfig.outputs` + `healSavedConfig`; tests.
3. Outputs core: `outputModel.ts` + sitemap writers (xml split, md tree, csv, json) + report md; tests against the
   fixture-site crawl (`tests/outputs/`).
4. Manifest + runner + output worker bundle + build guard; delete/reset cleanup; tests.
5. PDF: report HTML + print window in main; render host `print` message.
6. Main wiring: end listener trigger, `outputs:*` IPC + validators, notification text.
6b. Jobs: `outputs` on schedules and jobs (collections heal, TableDefs, migration 004, validators, `startCrawl`
   override, ScheduleDialog Output section); tests in `tests/jobs/` and `tests/store/`.
7. Start form Output row + Settings > Crawling; model tests.
8. Reports sheet (registry, icon, ReaderFrame, ReportView, SitemapView), "Make outputs…" in crawler/Crawls, Home tile;
   styleguide sheets for any new common component.
9. CLI flags + `outputs` command + tests.
10. e2e: crawl the fixture site with Sitemap + reports ticked → files exist, Reports sheet shows tree and report.
11. Docs: CLAUDE.md, README.md, README-DEV.md, docs/guides/cli.md, PRD status, CHANGELOG.

Execution follows /core:commit-checkpoints (one commit per step above, descriptive bodies), /core:dry-coding (reuse
`csvCore.ts`, `writeFileAtomic`, `crawlReaderCore.ts`, `pickSaveFile`, the render session lock-down, `FetchTypes`'
save pattern; files under ~300 lines) and /frontend-design for the Output row and Reports sheet.
Subagent teams (per /core:subagent-teams) may run steps 3–5 and 7–9 in parallel waves once step 2 lands.

## Verification
- `pnpm typecheck && pnpm test` (exit status checked) at every commit.
- Unit: XML validity and 50k split, escaping of hostile titles/URLs, tree building, CSV formula escaping, manifest heal.
- `pnpm build:electron && node dist-electron/cli.js crawl <fixture> --data-dir <tmp> --sitemap --sitemap-formats xml,md,csv,json --report-md --report-pdf`; check files.
- `node scripts/capture.mjs --empty --fixture-site --crawl '{{SITE}}/'` with outputs ticked, then `--link yelling-toad://open/reports` screenshot.
- `pnpm test:e2e` including the new outputs spec; `pnpm --dir website check` (shared/crawl changed).

## As built

Where the build departs from this spec, the code wins. These are the departures:

- **Model types.** The types the page reads (`ReportModel`, `SitemapModel`, `SitemapPage`, tree rows, `SitemapOrigin`) live in `shared/crawl/outputModel.ts`, so the renderer imports them without electron. The code that reads a crawl file into them is `electron/features/outputs/outputModel.ts`. The manifest types are in `shared/crawl/outputManifest.ts`.
- **Extra channel.** `outputs:sitemap-origins` returns the tree's roots, one per origin, so the tree can start from them. The spec listed only `outputs:sitemap-tree` and `outputs:sitemap-rows`.
- **Pending entries.** Entries are written `pending` when a build is requested (when the crawl ends, on `outputs:make`, or at a rebuild at startup), not when the worker starts. A queued build therefore shows as pending while it waits.
- **Build file names.** The builder is `buildOutputs.ts` (the spec's `outputRunner.ts` is not a file). The XML index is `sitemap.xml`; the other sitemap files are `sitemap.md`, `sitemap.csv` and `sitemap.json`.
- **CLI event.** `outputs --make` prints one JSON line `{ "event": "outputs", crawlId, dir, entries }`. A list prints `{ crawlId, dir, entries }`.
- **Notification.** The second notification's title is "Outputs ready", with the body "<crawl name>: <kinds>" (for example "Report and sitemap"), not "Report and sitemap ready".
- **Save as.** `outputs:save-as` asks for a folder (main's folder dialog) and copies the output's files into it, asking before it replaces a file. It does not write one file to a path the user picks.
- **Schedule outputs.** A schedule's `outputs` is stored as a JSON text column. The `TableDef` types gained a `"json"` column type (`electron/store/sql/tableDef.ts`), and migration 004 adds `outputs` to `jobs` (null for a manual job) and to `schedules` (never null; existing rows get "make nothing").
- **Output flags are config flags.** The output flags (`--report-md`, `--report-pdf`, `--sitemap`, `--sitemap-formats`, `--sitemap-all`) each name a settings key, so `config` and `crawl` take them with the other settings, and `outputs --make` takes them alone.
