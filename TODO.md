# TODO

What is left after the 0.1.1 public beta (phases P0 to P5 of `docs/PRD.md`). Known limits are listed in `CLAUDE.md` ("Known gaps"); the ones worth doing next are here.

## Try by hand (never exercised by a person)

- [x] Crawl a real public site, raw and rendered (0.1.1: books.toscrape.com, 3,203 URLs in the packaged app; quotes.toscrape.com/js rendered through the CLI). By machine, not by a person
- [ ] The same by a person, working through the PRD's "Success criteria for the demo"
- [ ] Export CSV through the real save dialog (the e2e test stubs it), then open the file in a spreadsheet
- [ ] Tray status text while a crawl runs, and the "Crawl finished" notification and its click-through
- [ ] Quit and close the window mid-crawl, then resume from the Crawls screen
- [ ] Keyboard-only use: grid selection and sort, tabs, the Issues panel, the palette, focus order
- [ ] Install the published `.deb` with apt (or the site's one-line installer), then try the launcher entry, the `yelling-toad://` deep links and `yelling-toad-cli`
- [ ] Submit the website's two forms once (release signup and contact) to see the mail arrive
- [ ] Each theme variant on a real screen (Toad first); `pnpm theme:check` covers only the contrast numbers

## Performance and the grid

- [ ] Sorted paging and counts on large crawls: every page of rows runs its `COUNT(*)` and its sorted `OFFSET` query on main's thread, and `crawl:overview` counts every filter of every view. Measure on 250,000 URLs (spike S4 was never run as a bench) and add keyset paging, cached counts or a reader thread as needed
- [ ] Search is a `LIKE '%term%'` scan over the view's text columns; consider FTS5 for large crawls
- [ ] Inlinks are counted only by the end-of-crawl analysis, so they read 0 while a crawl runs and after a pause
- [ ] Column chooser (show, hide, reorder per view, persisted; CSV follows it)
- [ ] Persist the pane sizes (Issues width, detail height) and the column widths
- [ ] Keyboard sort and column resize in `DataGrid` (both are pointer-only now)
- [ ] Render concurrency: the pool is capped at two windows whatever the crawl concurrency; measure more windows
- [ ] Rendered mode re-reads each page twice (raw and rendered); consider skipping the render for pages whose raw HTML has no scripts

## Next phases (from `docs/PRD.md`, in its order)

- [ ] Column chooser and saved filters
- [ ] Crawl configuration profiles: include and exclude patterns, URL rewriting, cookies, authentication, custom headers, proxy, accepting invalid TLS for staging; credentials through `safeStorage`
- [ ] Windows and macOS builds, signing, an opt-in update check
- [ ] List mode, then XML sitemaps (audit and generate)
- [ ] Custom search and extraction, crawl comparison, structured data, near-duplicate content, SERP width checks, hreflang, reports, a headless CLI, visualisations, integrations, accessibility and spelling checks

## Release and housekeeping

- [x] Rebrand `website/` as Yelling Toad's public site (home, download, docs, contact; copy in `website/src/config/`)
- [x] Deploy `website/` with the **Deploy website** workflow (live at https://areimel.github.io/yelling-toad-website-scanner/ since 17 December 2026; run the workflow again after a change to `website/`)
- [x] Publish a release so the site's download links and installer work (`v0.1.1`, 17 December 2026)
- [x] Replace the placeholder icons in `build/` (`scripts/make-icons.mjs` builds them from `shared/brand-assets/`)
- [x] Harden the packaged app: fuses in `electron-builder.yml`, debug switches refused by `electron/switchGuard.ts`
- [x] Release workflow: a `vX.Y.Z` tag drafts a release with the `.deb` and `SHA256SUMS` (`.github/workflows/release.yml`)
- [ ] Run `pnpm dist:win` on Windows and `pnpm dist:mac` on a Mac
- [ ] The SIGTERM segfault did not reproduce in 270 runs of the unpackaged build; try the installed `.deb`, close to tray, and a signal during analysis
- [ ] Open questions for the owner are listed at the end of `docs/PRD.md` (licence, severity names, data export of crawls, and more)

## Found by the 0.1.1 try-out, not fixed

- [ ] A crawl whose start address never answers ends "Done" (CLI exit 0); it should read as failed, or at least say so on the Crawls list
- [ ] Scheme-less addresses always get `https://`; consider `http://` for localhost and private addresses, or a retry over http
- [ ] "Crawled" totals count URLs that were recorded but never fetched (skipped by `maxUrls`, unfetched images)
- [ ] Export CSV through the real save dialog is still untried by a person (in the nested display the button stayed greyed and no dialog showed)
- [ ] CLI rendered crawls need the Chromium sandbox: confirm on an installed `.deb` that they run without `YELLING_TOAD_NO_SANDBOX=1`
- [ ] The CLI leaves an empty `-wal` and a `-shm` beside a finished crawl file
- [ ] CSV: "Crawled" is epoch milliseconds and "Indexable" is 1 or 0; the grid shows a date and words
- [ ] Source maps ship in the package (about 1.3 MB); the `.desktop` file lists its MIME type twice
- [ ] Resuming logs one `crawl:overview: The crawl is still starting` error

## History blemish

The commit "Brand: rename the template to Yelling Toad" (`9882126`) sets the default theme to `toad`, one commit before "Theme: add Toad" (`dc6e060`) adds that theme. In between, `brand.defaultTheme` names a theme that does not exist; at that commit `defaultSettings()` falls back to Blueprint. Fix it only if the branch is rewritten before it is shared.
