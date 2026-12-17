# Crawl outputs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A crawl makes sitemaps (XML, Markdown tree, CSV, JSON) and a report (Markdown, PDF), chosen on the start form, per schedule or from the CLI, and a Reports sheet shows them.

**Architecture:** One pure builder (`electron/features/outputs/`) reads a finished crawl file into models and writes files through small pure writers; the app runs it in an output worker thread (fifth esbuild bundle), the CLI runs it in-process. PDF is escaped HTML printed by a hidden window in the render session (app) or the render host (CLI). A per-crawl `manifest.json` lists outputs; the Reports sheet reads models and tree nodes from the crawl file over `outputs:*` IPC and draws them as React text.

**Tech Stack:** Electron 45, React 19, TypeScript strict, `node:sqlite`, `worker_threads`, esbuild, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-17-crawl-outputs-design.md`

## Global Constraints

- Gate every commit: `pnpm typecheck && pnpm test`, checking the exit status (never piped through `tail`/`grep`).
- Branch `feat/crawl-outputs` (already created from `origin/staging`); PR targets `staging`; push only when the owner asks.
- Commit subjects: imperative, area prefix (`Shared:`, `Outputs:`, `Main:`, `Jobs:`, `Store:`, `Crawl:`, `Reports:`, `CLI:`, `Tests:`, `Docs:`), body says what and why, ends with the session's attribution lines.
- `electron/features/outputs/*Core.ts`, model and writers never import `electron`; `outputWorker` bundle is under the no-electron guard; `cli/` never imports electron.
- Crawled text: React text only; read clipped from SQL; never in a regex or SQL text; XML-escaped in XML, HTML-escaped in the PDF HTML, Markdown-escaped (`\`, `*`, `_`, `` ` ``, `[`, `]`, `<`, `>`, `#`, `|`, leading `-`/`+`/digits+`.`) and control characters turned into spaces in `.md`; CSV through `csvCell` (formula escaping).
- No IPC channel takes a path; outputs go by `(crawlId, outputId)`.
- Sitemap limits: 50,000 URLs and 50 MB (52,428,800 bytes) per XML file; index file `sitemap.xml` when split, parts `sitemap-1.xml…`.
- Sitemap formats ids `xml | md | csv | json`; default `"xml, md"`. Report formats `md | pdf`.
- Report: up to 5 example URLs per issue, top 10 problem pages.
- Files under ~300 lines; tokens only (no raw colours outside `renderer/theme/`); sentence-case copy; 2 px radii; CSS classes start with the app id (`reports-`).
- New migrations append (`004_outputs.ts`); never edit a shipped one.
- After changing `shared/crawl/`, run `pnpm --dir website check`.

## Review Focus

1. A start URL that redirects to another origin (http→https, bare→www): sitemap.xml must use the final origin and list no page from another origin — test in Task 2.
2. Hostile titles and URLs (`<script>`, `]]>`, `&`, newlines, `|`, `=cmd`) in every format and in the PDF HTML — test in Task 2 and Task 4.
3. A crawl with zero sitemap pages (start URL 404, or everything noindex): writers produce a valid empty `urlset` / an empty tree with a note, never throw — test in Task 2.
4. Deleting a crawl, Reset, or quitting while its outputs build: no orphan folder after delete/reset, a `pending` entry is rebuilt at the next launch — tests in Task 3 and Task 5.
5. An old crawl file (config without `outputs`) and old jobs/schedules (no `outputs` field) still resume, heal and run — tests in Task 1 and Task 6.

---

### Task 1: Output spec, settings keys and the crawl config snapshot

**Files:**
- Create: `shared/crawl/outputs.ts`
- Modify: `shared/crawl/crawlSettings.ts`, `shared/crawl/types.ts` (CrawlConfig), `shared/crawl/protocol.ts` (`isCrawlConfig`, `healSavedConfig`), `tests/engine/engineHelpers.ts` (`TEST_CONFIG.outputs`)
- Test: `tests/crawl/outputs.test.ts`, `tests/crawl/crawlSettings.test.ts`, `tests/crawl/protocol.test.ts`

**Interfaces:**
- Produces (`shared/crawl/outputs.ts`):
  - `SITEMAP_FORMATS = ["xml", "md", "csv", "json"] as const`, `type SitemapFormat`
  - `REPORT_FORMATS = ["md", "pdf"] as const`, `type ReportFormat`
  - `OUTPUT_KINDS = ["report", "sitemap"] as const`, `type OutputKind`
  - `interface OutputSpec { reportMd: boolean; reportPdf: boolean; sitemap: { formats: SitemapFormat[]; all: boolean } | null }`
  - `NO_OUTPUTS: OutputSpec` (all off, `sitemap: null`); `hasOutputs(s: OutputSpec): boolean`
  - `parseSitemapFormats(text: string): SitemapFormat[]` (comma/space separated, known ids only, catalogue order, unique); `cleanSitemapFormats(text: string): string` (canonical `"xml, md"` form)
  - `isOutputSpec(x: unknown): x is OutputSpec`; `healOutputSpec(x: unknown): OutputSpec` (anything invalid → `NO_OUTPUTS`; `sitemap.formats` empty → `sitemap: null`)
  - `outputSpecOf(s: Pick<CrawlSettings, OutputKey>): OutputSpec`
  - `SITEMAP_FORMAT_LABELS: Record<SitemapFormat, string>` = `{ xml: "XML", md: "Markdown", csv: "CSV", json: "JSON" }`
- Produces (`crawlSettings.ts`): keys `outputReportMd`, `outputReportPdf`, `outputSitemap`, `outputSitemapAll` (booleans, default false) and `outputSitemapFormats` (string, default `"xml, md"`, healed with `cleanSitemapFormats`; empty after cleaning keeps `""`); all five in `CRAWL_SETTING_KEYS`; `toCrawlConfig` sets `outputs: outputSpecOf(s)` (sitemap null when `outputSitemap` is off or formats empty).
- Produces: `CrawlConfig.outputs: OutputSpec`; `healSavedConfig` adds `outputs: NO_OUTPUTS` when the key is absent (an old file resumes making nothing) and heals a present one with `healOutputSpec`.

- [ ] **Step 1: Write failing tests**
  - `outputs.test.ts`: `parseSitemapFormats("JSON, xml,xml  csv, pdf")` → `["xml","csv","json"]`; `cleanSitemapFormats("json,md")` → `"md, json"`; `healOutputSpec({reportMd:true, sitemap:{formats:["nope"], all:true}})` → `{reportMd:true, reportPdf:false, sitemap:null}`; `healOutputSpec("x")` equals `NO_OUTPUTS`; `hasOutputs(NO_OUTPUTS)` false.
  - `crawlSettings.test.ts`: defaults include `outputSitemapFormats: "xml, md"` and the four booleans false; `healCrawlSettingsPatch({outputSitemapFormats: "csv,CSV,zip"})` → `"csv"`; `toCrawlConfig({...defaults, outputSitemap: true}).outputs.sitemap` → `{formats:["xml","md"], all:false}`; with `outputSitemap` false → `sitemap: null`.
  - `protocol.test.ts`: `healSavedConfig(configWithout("outputs"))?.outputs` equals `NO_OUTPUTS`; `isCrawlConfig` false when `outputs` is `{}`.
- [ ] **Step 2:** `pnpm vitest run tests/crawl/outputs.test.ts tests/crawl/crawlSettings.test.ts tests/crawl/protocol.test.ts` — FAIL (module missing).
- [ ] **Step 3:** Implement the interfaces above; add `outputs: NO_OUTPUTS` to `TEST_CONFIG` and to any other literal `CrawlConfig` the typecheck names (CLI `config` command output included).
- [ ] **Step 4:** `pnpm typecheck && pnpm test` — PASS; `pnpm --dir website check` — PASS.
- [ ] **Step 5: Commit** `Shared: output spec, output settings and outputs in the crawl config`

### Task 2: Output model, sitemap writers and the Markdown report

**Files:**
- Create: `electron/features/outputs/outputModel.ts` (SQL + read), `outputSql.ts` (constant SQL), `sitemapTree.ts`, `sitemapXml.ts`, `sitemapText.ts` (md, csv, json), `reportMd.ts`, `escape.ts` (xml, md, html escaping; control chars)
- Test: `tests/outputs/outputModel.test.ts`, `tests/outputs/sitemapWriters.test.ts`, `tests/outputs/reportMd.test.ts`, `tests/outputs/outputsCrawl.test.ts` (real fixture-site crawl via `tests/engine/crawlRun.ts`)

**Interfaces:**
- Consumes: `OutputSpec`, `SitemapFormat` (Task 1); `queryOverview(db)` (`crawlQuery.ts`); `csvLine`, `CSV_BOM` (`csvCore.ts`); `ISSUE_LIST`, `SEVERITIES` (`shared/crawl/issues.ts`); `INDEX_REASON_LABEL` (`labels.ts`); `META_KEYS` (`schema.ts`); test DB helpers `emptyCrawlDb`, `addUrl`, `addIssue` (`tests/crawl/queryDb.ts`).
- Produces:
  - `interface SitemapPage { id: number; url: string; origin: string; path: string; depth: number; title: string | null; status: number | null; indexable: boolean; indexReason: string | null; inlinks: number; lastModified: string | null }` (`lastModified` ISO date `YYYY-MM-DD` from a parseable `Last-Modified` header, else null; `depth` = path segment count; `path` = pathname + search)
  - `interface CrawlFacts { crawlId: string; startUrl: string; siteOrigin: string; mode: CrawlMode; status: CrawlStatus; startedAt: number | null; finishedAt: number | null; config: CrawlConfig }`
  - `readCrawlFacts(db: DatabaseSync, crawlId: string): CrawlFacts` — `siteOrigin`: follow `redirect_to` from the start URL's row, at most 10 hops, to the first row with status 200; its origin (else the start URL's origin).
  - `selectSitemapPages(db, facts, o: { all: boolean; xmlOnly: boolean }): Iterable<SitemapPage>` — base set: `internal = 1 AND kind = 'html' AND state = 2`; not `all`: also `status = 200 AND indexable = 1`; `xmlOnly`: also origin equals `facts.siteOrigin` (filtered in JS by `new URL(url).origin`). Ordered by `url`. Titles clipped to 2000 in SQL.
  - `interface TreeNode { segment: string; path: string; title: string | null; url: string | null; count: number; children: TreeNode[] }`; `buildTree(pages: Iterable<SitemapPage>): TreeNode[]` — one root per origin (`segment` = origin, `path` = "/"); folder nodes have `url: null`; `count` = pages at or under the node.
  - `writeSitemapXml(pages: SitemapPage[], origin: string, limits = { maxUrls: 50_000, maxBytes: 52_428_800 }): { name: string; text: string }[]` — one `sitemap.xml` when it fits; else `sitemap-1.xml…` plus index `sitemap.xml` with `<loc>${origin}/sitemap-N.xml</loc>`; `<lastmod>` only when set. Empty input → one valid empty `urlset`.
  - `writeSitemapMd(tree: TreeNode[], facts: CrawlFacts, generatedAt: number): string`; `sitemapCsvLines(pages: Iterable<SitemapPage>): Iterable<string>` (header `url,path,depth,title,status,indexable,index_reason,inlinks,last_modified`, BOM first); `writeSitemapJson(pages, facts, generatedAt): string` → `{ site, generatedAt (ISO), crawlId, pages: [...] }`.
  - `interface ReportModel { facts: CrawlFacts; generatedAt: number; totals: OverviewTotals; statusClasses: { cls: "2xx"|"3xx"|"4xx"|"5xx"|"none"; count: number }[]; indexable: { yes: number; no: number }; issues: { id: IssueId; label: string; severity: Severity; count: number; examples: string[] }[] (severity order, then catalogue order); topPages: { url: string; issueCount: number; errors: number }[] (max 10); otherOriginPages: number; sitemapFiles: string[] }`
  - `readReportModel(db, facts, generatedAt: number, sitemapFiles: string[]): ReportModel`
  - `writeReportMd(m: ReportModel): string`

- [ ] **Step 1: Write failing tests** (in-memory DBs from `queryDb.ts` helpers, plus meta rows):
  - `outputModel.test.ts`: `siteOrigin` is `https://www.example.com` when the start row `http://example.com/` 301s to it; `selectSitemapPages(xmlOnly)` excludes a 404, a `noindex`, a canonicalised page, an `http://example.com/x` page on the other origin, a CSS row; `all: true` includes the 404 with `indexReason`; `lastModified` `"2026-11-02"` from `Last-Modified: Mon, 02 Nov 2026 10:00:00 GMT`, null from `garbage`; report: `examples.length <= 5`, `topPages.length <= 10`, `otherOriginPages` counts the other-origin page.
  - `sitemapWriters.test.ts`: `writeSitemapXml` with `{maxUrls: 2}` and 5 pages → names `["sitemap-1.xml","sitemap-2.xml","sitemap-3.xml","sitemap.xml"]`, index `<loc>` values absolute; `maxBytes` split triggers on a tiny limit; title `"]]><script>&"` and URL with `&` appear escaped (`&amp;`) and never raw; empty pages → `<urlset …></urlset>` with XML declaration and namespace `http://www.sitemaps.org/schemas/sitemap/0.9`; `buildTree` for `/`, `/blog/`, `/blog/a`, `/docs/x/y` gives root count 4 and a folder node `docs` with `url: null`; md escapes `*bold* | [x](y)` and newlines; CSV cell `=HYPERLINK(...)` title starts with `'`.
  - `reportMd.test.ts`: headings `# Crawl report: <host>`, sections `## Summary`, `## Issues`, `## Pages with the most issues`, `## Sitemap` (only when `sitemapFiles` non-empty); severity shown as label + count (`Errors (3)`); hostile title escaped.
  - `outputsCrawl.test.ts`: crawl the fixture site (`crawl(site)` from `tests/engine/crawlRun.ts`), then XML lists `/` and `/about` but not `/noindex`, `/gone`, `/canon-other`, `/r301`, `/private/x`.
- [ ] **Step 2:** `pnpm vitest run tests/outputs` — FAIL.
- [ ] **Step 3:** Implement. SQL only in `outputSql.ts` as constants with `?` parameters; examples via `ROW_NUMBER() OVER (PARTITION BY issue ORDER BY url_id) <= 5`; issue counts from `queryOverview(db).issues`; status classes by `status / 100` over internal done rows.
- [ ] **Step 4:** `pnpm typecheck && pnpm test` — PASS.
- [ ] **Step 5: Commit** `Outputs: read a crawl into sitemap and report models, and write XML, Markdown, CSV and JSON`

### Task 3: Manifest, the build run and the output worker

**Files:**
- Create: `shared/crawl/outputManifest.ts` (types + heal, shared with the page), `electron/features/outputs/manifestStore.ts` (read/write a folder's manifest; atomic), `buildOutputs.ts` (one run, no electron), `outputWorker.ts` (worker entry), `outputProtocol.ts` (messages + guards)
- Modify: `scripts/build-electron.mjs` (entry `outputWorker`, add to `GUARDED` and the app build's guard list), `electron-builder.yml` (`asarUnpack` adds `dist-electron/outputWorker.js*`), `electron/features/crawl/crawlFiles.ts` (`outputsDir()`, `outputsDirOf(crawlId)`; `deleteCrawlFiles` also `rmSync(outputsDirOf(id), {recursive, force})`), `electron/features/crawl/crawlManager.ts` (`resetCrawls` removes `outputs/`), `cli/dataDir.ts` (`outputsDirOf(dataDir, id)`), CLI delete command (removes the folder too)
- Test: `tests/outputs/manifest.test.ts`, `tests/outputs/buildOutputs.test.ts`, `tests/outputs/outputWorker.test.ts` (runs the worker entry through `worker_threads` like `tests/engine/worker.test.ts`)

**Interfaces:**
- Consumes: Task 1 and Task 2 functions; `writeFileAtomic` (`csvWrite.ts`); `openCrawlReader` (`crawlReaderCore.ts`).
- Produces:
  - `OUTPUT_STATES = ["pending","ready","partial","failed"] as const`; `interface OutputEntry { id: string /* "report" | "sitemap": one entry per kind */; kind: OutputKind; formats: string[]; files: string[]; options: { all: boolean }; state: OutputState; errors: string[] /* each <= 300 chars */; createdAt: number; crawlStatus: CrawlStatus; urlCount: number }`; `interface OutputManifest { version: 1; crawlId: string; entries: OutputEntry[] }`; `healManifest(raw: unknown, crawlId: string): OutputManifest` (bad entries dropped; file names must match `^[a-z0-9-]+\.(xml|md|csv|json|pdf)$`).
  - `readManifest(dir: string, crawlId: string): OutputManifest` (missing → empty); `writeManifest(dir, m): Promise<void>`; `upsertEntry(m, e): OutputManifest`; `removeEntry(m, id): OutputManifest` (pure, in `manifestCore` section of the shared file).
  - `buildOutputs(o: { db: DatabaseSync; crawlId: string; spec: OutputSpec; dir: string; now: number }): Promise<{ entries: OutputEntry[]; reportHtml: string | null }>` — writes every non-PDF file (names: `sitemap*.xml`, `sitemap.md`, `sitemap.csv`, `sitemap.json`, `report.md`), removes the kind's old files first, returns `reportHtml` (Task 4's `writeReportHtml`) when `spec.reportPdf`; the report entry's `files` already lists `report.pdf` and its state is `pending` until the PDF is written.
  - Worker messages: main→worker `{ t: "build"; crawlId; dbPath; dir; spec; now }`; worker→main `{ t: "built"; entries; reportHtml }` | `{ t: "error"; message }`; `isBuildMessage`, `isWorkerReply`.
- [ ] **Step 1: Failing tests:** manifest heal drops an entry with file `../x.md` and keeps a good one; `upsertEntry` replaces by id; `buildOutputs` on a sample DB with `{reportMd, sitemap: {formats:["xml","csv"], all:false}}` writes exactly `report.md`, `sitemap.xml`, `sitemap.csv` and returns 2 entries `ready`; running again with `formats:["json"]` leaves no `sitemap.xml`; the worker answers `built` for a real temp crawl file and `error` for a missing one; `deleteCrawlFiles`-equivalent core (`crawlFileSet` stays; test `outputsDirOf` path shape).
- [ ] **Step 2:** run — FAIL. **Step 3:** implement. **Step 4:** `pnpm typecheck && pnpm test && pnpm build:electron` — PASS (guard sees `dist-electron/outputWorker.js`, no electron import).
- [ ] **Step 5: Commit** `Outputs: manifest per crawl, the build run and an output worker bundle`

### Task 4: PDF — report HTML and printing (app and render host)

**Files:**
- Create: `electron/features/outputs/reportHtml.ts` (pure), `electron/features/outputs/printPdf.ts` (electron; app and render host)
- Modify: `electron/features/crawl/renderHostProtocol.ts` (`PrintMessage { t: "print"; id: number; html: string }` parent→host, `PrintedHostMessage { t: "printed"; id: number; pdf: string /* base64 */ } | { t: "printed"; id; error: string }`; parsers cap `html` at 2,000,000 chars and `pdf` at 70,000,000 chars), `electron/renderHost.ts` (handle `print`), `cli/renderClient.ts` (`RenderHost.print(html: string): Promise<Buffer>`)
- Test: `tests/outputs/reportHtml.test.ts`, `tests/crawl/renderHostProtocol.test.ts`

**Interfaces:**
- Produces: `writeReportHtml(m: ReportModel): string` — a full document with `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">`, inline print stylesheet, Barlow/Barlow Condensed embedded as `data:` woff2 read from the bundled font files at build time via esbuild's `loader: { ".woff2": "base64" }` (if the result would pass 1,500,000 chars, omit the fonts); every crawled string HTML-escaped.
- Produces: `printPdf(html: string): Promise<Buffer>` — a hidden `BrowserWindow` in `renderSession()` (so `lockDownRenderContents` and the host's `isRenderContents` check apply), `webPreferences: { javascript: false, sandbox: true, contextIsolation: true, session: renderSession() }`, `loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html))`, `webContents.printToPDF({ printBackground: true, pageSize: "A4" })`, window destroyed in `finally`, 60 s timeout.
- [ ] **Step 1: Failing tests:** `writeReportHtml` with a title `</style><script>alert(1)</script>` contains `&lt;/style&gt;` and no `<script`; contains the CSP meta; size of a 10-issue model < 1,600,000; `parseParentMessage({t:"print", id:1, html:"x"})` ok, html over cap → null; `parseHostMessage` accepts `printed` with `pdf` or `error`.
- [ ] **Step 2:** run — FAIL. **Step 3:** implement. **Step 4:** `pnpm typecheck && pnpm test`; then by hand: `pnpm build:electron` and a scratch Node script using `startRenderHost` + `print` on a tiny model writes a PDF starting with `%PDF-` (record the command in the commit body).
- [ ] **Step 5: Commit** `Outputs: report as escaped HTML and PDF printing in the app and the render host`

### Task 5: Main wiring — output jobs, IPC, notifications, startup resume

**Files:**
- Create: `electron/features/outputs/outputJobs.ts` (electron side: FIFO of one, spawns the worker, prints the PDF, writes the manifest, emits), `outputJobsCore.ts` (pure: `planAfterCrawl`, `mergeBuilt`, `pendingToResume`, `readyNotice`), `shared/ipc/outputs.ts`, `electron/ipc/outputs.ts`, `electron/ipc/outputsArgs.ts`, `electron/features/outputs/outputRead.ts` (tree/rows/report reads for IPC through `openReader`)
- Modify: `shared/ipc/index.ts`, `electron/ipc/index.ts`, `electron/features/crawl/crawlManager.ts` (a second end listener slot or a small listener list so jobs and outputs both hear `CrawlEnd`), `electron/appMain.ts` (start output jobs after the queue; resume pending; destroy on shutdown), `electron/features/files.ts` (`pickFolder(title): Promise<string | null>`)
- Test: `tests/outputs/outputJobsCore.test.ts`, `tests/outputs/outputsIpcArgs.test.ts`, `tests/outputs/outputRead.test.ts`, `tests/ipc.test.ts` (names follow `<part>:<verb-kebab>`)

**Interfaces:**
- Consumes: `setCrawlEndListener` (becomes `addCrawlEndListener(cb): () => void`; `jobQueue.ts` updated), Tasks 2–4.
- Produces IPC (`outputsIpc`):
  - `"outputs:list": invoke<[], OutputManifest[]>()` — every crawl with a manifest, newest `createdAt` first
  - `"outputs:make": invoke<[{ crawlId: string; spec: OutputSpec }], void>()` — refuses a crawl that is running or not `done`/`stopped` ("Only a finished crawl can make outputs.")
  - `"outputs:remove": invoke<[{ crawlId: string; outputId: OutputKind }], void>()`
  - `"outputs:report": invoke<[{ crawlId; outputId }], ReportModel>()`
  - `"outputs:sitemap-tree": invoke<[{ crawlId; outputId; origin: string; path: string }], { nodes: TreeNodeRow[]; more: number }>()` — `TreeNodeRow = Omit<TreeNode, "children"> & { hasChildren: boolean }`; children of one node, max 500, `more` = the rest; computed in SQL over the url range `[origin+path, origin+path+"\uffff")` (uses the `url` UNIQUE index; no LIKE).
  - `"outputs:sitemap-rows": invoke<[{ crawlId; outputId; offset; limit; search }], { rows: SitemapPage[]; total: number }>()` — limit 1..500, search a line ≤ 200 (LIKE with `%_\` escaped, as `viewSql.ts`)
  - `"outputs:save-as": invoke<[{ crawlId; outputId }], { saved: boolean; folder: string | null }>()` — `pickFolder`, copies the entry's files, `confirmReplace` per existing file, rechecks `getWindow()` after awaits
  - `"outputs:show": invoke<[{ crawlId; outputId }], void>()` — `shell.showItemInFolder` on the first file
  - `"outputs:changed": event<{ crawlId: string }>()`
  - validators: `crawlId` `v.recordId`, `outputId` `v.oneOf(OUTPUT_KINDS)`, `spec` `v.custom(isOutputSpec)` (or the nearest `v.*` composition), `origin` `v.string({max: 2048})` that must parse as an http(s) origin, `path` `v.string({max: 4096})` starting with `/`.
- Pure core:
  - `planAfterCrawl(end: CrawlEnd, config: CrawlConfig | null): OutputSpec | null` — non-null only for `done`/`stopped` with `hasOutputs`.
  - `mergeBuilt(m: OutputManifest, built: OutputEntry[], pdf: { ok: true } | { ok: false; error: string } | null): OutputManifest` — PDF failure with a good md → report `partial` with the error; PDF-only failure → `failed`.
  - `pendingToResume(manifests: OutputManifest[], crawlFileExists: (id) => boolean): { crawlId: string; kinds: OutputKind[] }[]`
  - `readyNotice(name: string, entries: OutputEntry[]): { title: string; body: string }` → title `"Outputs ready"`, body e.g. `"example.com: report and sitemap"`.
- Behaviour: an entry is written `pending` before the worker starts; queue of one job at a time; worker killed after 10 minutes (entry `failed`, "Took too long"); on success `notify({...readyNotice, onClick: () => { showWindow(); emit navigation to reports } })` (use the existing deep-link route `yelling-toad://open/reports`); a failure also `log.warn` and the page toasts on `outputs:changed` when an entry is `failed`; shutdown terminates the worker (the entry stays `pending` and resumes next launch); reset waits for/terminates the job before deleting.
- [ ] **Step 1: Failing tests** for the four core functions (each branch above), the validators (bad `outputId`, path without `/`, `origin` `"javascript:x"` refused), `outputRead` tree on a sample DB (root children of `https://example.com/` with counts; a node with 600 children returns 500 and `more: 100`) and rows search escaping.
- [ ] **Step 2:** run — FAIL. **Step 3:** implement. **Step 4:** `pnpm typecheck && pnpm test` — PASS.
- [ ] **Step 5: Commit** `Main: make outputs when a crawl ends or on request, with outputs:* channels`

### Task 6: Schedules and jobs carry their own outputs

**Files:**
- Modify: `shared/collections/jobs.ts`, `shared/collections/schedules.ts` (field `outputs: OutputSpec`, healed with `healOutputSpec`; missing → `NO_OUTPUTS`), `shared/jobs/types.ts` (`ScheduleInput.outputs`), `electron/ipc/jobsArgs.ts`, `electron/features/jobs/scheduleRunnerCore.ts` (`buildScheduleFields` copies `outputs`), `scheduleRunner.ts` and `jobQueue.ts` (`enqueueJob({..., outputs: OutputSpec | null})`; manual jobs pass `null` = read settings at start; schedule jobs pass the schedule's), `crawlManager.ts` (`startCrawl(args: { url; mode; outputs?: OutputSpec | null })` → `config.outputs` overridden when given), `electron/store/sql/tables/jobs.ts` + `schedules.ts` (column `outputs`, type `json` — use the TableDef's existing JSON column type or add `"json"` beside `"text"` if absent), `electron/store/migrations/004_outputs.ts` + `index.ts`, `electron/store/dataTransfer.ts`/`bundle.ts` only if `switchOffSchedules` needs to keep the field, `renderer/apps/jobs/scheduleFormModel.ts` (form state carries `outputs`, default `NO_OUTPUTS`; the dialog's Output section is Task 7's `OutputChoices`, so run Task 7 first)
- Test: `tests/jobs/*` (heal, buildScheduleFields, jobsArgs), `tests/store/` (migration 004 on a v3 DB keeps rows and adds `outputs` = NO_OUTPUTS JSON; round trip on both backends)

**Interfaces:**
- Job field `outputs: OutputSpec | null` (null = manual: use settings); schedule field `outputs: OutputSpec`.
- Migration 004: `ALTER TABLE jobs ADD COLUMN outputs TEXT` (nullable JSON) and `ALTER TABLE schedules ADD COLUMN outputs TEXT NOT NULL DEFAULT '{"reportMd":false,"reportPdf":false,"sitemap":null}'`.
- [ ] **Step 1: Failing tests:** an old schedule record without `outputs` heals to `NO_OUTPUTS`; a schedule job's `outputs` equals its schedule's; `pickStartable` → `startCrawl` receives `outputs`; `jobs:save-schedule` refuses `outputs: {sitemap: {formats: "xml"}}`; migration test as above.
- [ ] **Step 2:** FAIL. **Step 3:** implement, including the Output section in `ScheduleDialog.tsx` with `OutputChoices` (Task 7).
- [ ] **Step 4:** `pnpm typecheck && pnpm test` — PASS.
- [ ] **Step 5: Commit** `Jobs: schedules and their jobs carry their own outputs`

### Task 7: The Output row, Settings > Crawling and the schedule dialog section

**Files:**
- Create: `renderer/components/crawl/OutputRow.tsx` (settings-backed, `flush()` handle like `FetchTypes`), `renderer/components/crawl/OutputChoices.tsx` (controlled: `value: OutputSpec`, `onChange`), `renderer/components/crawl/outputRowModel.ts` (`OUTPUT_BOXES`, `specToSettings`, `settingsToSpec`, `OUTPUT_HINTS`), `renderer/components/crawl/outputRow.css`
- Modify: `StartForm.tsx` (render `OutputRow` under `FetchTypes`, flush both before submit), `renderer/settings/CrawlSection.tsx` (+ `crawlSectionModel.ts`) with the same row, - Test: `tests/components/outputRowModel.test.ts`

**Interfaces:**
- `OutputChoices` renders: label "Output", checkboxes "Markdown report", "PDF report", "Sitemap"; when Sitemap is on, a sub-group "Sitemap formats" with XML, Markdown, CSV, JSON and "Include non-indexable pages" (hint: "Adds every crawled page to the Markdown, CSV and JSON files. sitemap.xml always lists only indexable pages."). Turning off the last format turns Sitemap off. `OutputRow` = `OutputChoices` bound to settings through `useSettings`, saving as you go.
- Use the frontend-design skill for the row's look within existing tokens (aligned with the Fetch row's label column).
- [ ] **Step 1: Failing tests:** `settingsToSpec(specToSettings(spec))` round-trips; unticking the last format yields `sitemap: null`; `OUTPUT_BOXES` labels exactly as above.
- [ ] **Step 2:** FAIL. **Step 3:** implement; the styleguide is not needed (not common components).
- [ ] **Step 4:** `pnpm typecheck && pnpm test`; capture `node scripts/capture.mjs --out /tmp/claude-1000/s/744154987605/scratchpad/home.png --seed` and check the row renders under Fetch on Home.
- [ ] **Step 5: Commit** `Crawl: Output row on the start form, in Settings and in the schedule dialog`

### Task 8: The Reports sheet

**Files:**
- Create: `renderer/apps/reports/index.ts` (`id: "reports"`, name "Reports", icon `"report"`, summary "Reports and sitemaps made from your crawls", commands `reports.make` "Make outputs…"), `ReportsApp.tsx`, `OutputList.tsx`, `ReaderFrame.tsx`, `ReportView.tsx`, `SitemapView.tsx` + `SitemapTree.tsx` + `SitemapTable.tsx`, `MakeOutputsDialog.tsx`, `reportsModel.ts` (grouping, labels, `entryTitle`, `formatsLabel`), `useOutputs.ts` (list + `outputs:changed`), `reports.css`
- Modify: `renderer/apps/registry.ts` (`BASE_APPS: [crawls, crawler, jobs, reports]`), `tests/registry.test.ts`, `renderer/components/common/Icon.tsx` (path `report`), `renderer/shell/home/homeModel.ts` (`HOME_TILES` adds `{ action: "reports", label: "Reports", commandId: "go.reports" }` after Jobs) + its handler, crawler (`TopBar` or `GridToolbar` menu: "Make outputs…", "View outputs") and Crawls (`CrawlRow` actions) entry points opening `MakeOutputsDialog` or navigating to `reports` with `recordId` = crawlId
- Test: `tests/apps/reportsModel.test.ts`, `tests/registry.test.ts`, `tests/apps/homeModel.test.ts`

**Interfaces:**
- Consumes: `outputs:*` (Task 5), `OutputChoices` (Task 7), `DataGrid`, `usePagedRows` pattern, `useShell().confirm` for Delete, `useAttempt` for actions.
- Layout per spec mock: left list grouped by crawl (host, date), entries "Report (Markdown, PDF)" / "Sitemap (XML, Markdown)", state badge for pending/partial/failed with the error text; right `ReaderFrame` (title, meta line "date · N pages", actions Save as, Show in folder, Delete). `SitemapView` tabs Tree | Table (`Tabs`), search on Table; Tree loads children on expand, shows "N more" when `more > 0`. `ReportView` sections from `ReportModel`; severity as label + count with existing tokens. Empty state: "No outputs yet. Tick Report or Sitemap under Output when you start a crawl, or use Make outputs… on a finished crawl."
- Use the frontend-design skill for this sheet within the existing tokens and the six themes.
- [ ] **Step 1: Failing tests:** `reportsModel` groups entries newest crawl first; `formatsLabel(["xml","md"])` → `"XML, Markdown"`; registry order and sheet numbers (reports is 4); home tiles include Reports.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `pnpm typecheck && pnpm test`; `pnpm exec vite build --configLoader runner && pnpm build:electron`; `node scripts/capture.mjs --out /tmp/claude-1000/s/744154987605/scratchpad/reports.png --empty --fixture-site --crawl '{{SITE}}/' --delay 4000` with a seed that ticks Sitemap and Markdown report (extend `capture-seed.mjs` with `--seed-outputs` if needed), then `--link yelling-toad://open/reports`; view both PNGs; check dark and light.
- [ ] **Step 5: Commit** `Reports: a sheet that lists a crawl's outputs and reads reports and sitemaps`

### Task 9: CLI — output flags and the `outputs` command

**Files:**
- Modify: `cli/commandTable.ts` (`CONFIG_FLAGS` adds `report-md` → `outputReportMd: true`, `report-pdf` → `outputReportPdf: true`, `sitemap` → `outputSitemap: true`, `sitemap-formats` string → `outputSitemapFormats`, `sitemap-all` → `outputSitemapAll: true`; new command `outputs` with positional crawl id, flags `--make` (boolean), the five output flags reused for `--make`, `writes: true`), `cli/crawlRunner.ts` (after a `done`/`stopped` crawl with `hasOutputs(config.outputs)`, call `buildOutputs` on the read connection, then PDF via the render host when asked; emit an `outputs` NDJSON event `{ type: "outputs", entries }` and a text line per entry), `cli/crawlRunnerCore.ts` (event shape), `cli/commands/outputs.ts`, `cli/commands/index.ts`, `cli/errors.ts` (three new codes: `OUTPUTS_FAILED` with `WRITE_FAILED`'s exit code; `PDF_UNAVAILABLE`, same exit, hint "Install Electron or set YELLING_TOAD_ELECTRON; the other outputs were made."; `NOT_FINISHED`, exit code of the existing refusal for a crawl in the wrong state, message "Only a finished crawl can make outputs."), `docs/guides/cli.md`
- Test: `tests/cli/outputsCommand.test.ts`, `tests/cli/args.test.ts` (flag mapping), `tests/cli/cliCrawlProcess.test.ts` (one process run with `--sitemap --sitemap-formats xml,json --report-md` asserts the files and the JSON event)

**Interfaces:**
- `outputs <id>` without `--make` lists the manifest (text table via `renderTable`; JSON `{ crawlId, entries }`); with `--make` and no output flags uses settings.json's output keys; refuses a crawl not `done`/`stopped` with `NOT_FINISHED`.
- `resume` refuses the new config flags (as it does the others).
- [ ] **Step 1: Failing tests** as listed. **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `pnpm typecheck && pnpm test && pnpm build:electron`; by hand with a fixture site: `node dist-electron/cli.js crawl <site> --data-dir <tmp> --sitemap --sitemap-formats xml,md,csv,json --report-md --report-pdf` → files exist in `<tmp>/outputs/<id>/`, `report.pdf` starts with `%PDF-`.
- [ ] **Step 5: Commit** `CLI: make sitemaps and reports with crawl flags and the outputs command`

### Task 10: End-to-end test

**Files:**
- Create: `e2e/outputs.spec.ts`
- Modify: `e2e/app.ts` only if a seed helper for output settings is needed

- [ ] **Step 1:** Spec: seed settings with `outputSitemap: true`, `outputSitemapFormats: "xml, md"`, `outputReportMd: true`, `outputReportPdf: true`; crawl the fixture site from Home; wait for "Outputs ready" state in the Reports sheet; assert the folder holds `sitemap.xml`, `sitemap.md`, `report.md`, `report.pdf`; the tree shows `/about`; the report view shows "Issues"; Delete removes the entry and files. Run on both store backends like `persistence`.
- [ ] **Step 2:** `pnpm build && pnpm test:e2e -- e2e/outputs.spec.ts` — PASS; then the whole `pnpm test:e2e`.
- [ ] **Step 3: Commit** `Tests: end-to-end crawl that makes a sitemap and a report`

### Task 11: Documentation

**Files:** `CLAUDE.md` (layout: `electron/features/outputs/`, `renderer/apps/reports/`, fifth bundle, `outputs:*` IPC, stored data row for `outputs/<crawlId>/`, security note for print window, known gaps: PDF never seen by a person, large-site tree), `README.md`, `README-DEV.md`, `docs/guides/cli.md`, `docs/PRD.md` (XML sitemap generate + Reports moved to built), `CHANGELOG.md` (top unreleased section), spec "As built" section for any departure.

- [ ] **Step 1:** Edit the docs. **Step 2:** `pnpm typecheck && pnpm test` (the changelog parser test reads `CHANGELOG.md`). **Step 3: Commit** `Docs: crawl outputs, the Reports sheet and the CLI flags`

## Execution order and parallel waves (/core:subagent-teams)

Order: 1 → 2 → {4, 7 in parallel} → 3 → {5, 9 in parallel} → 6 → 8 → 10 → 11. Task 3 needs Task 4's `writeReportHtml`; Task 6 needs Task 7's `OutputChoices`; Task 8 needs 5 and 7; Task 9 needs 3 and 4. One commit per task.
